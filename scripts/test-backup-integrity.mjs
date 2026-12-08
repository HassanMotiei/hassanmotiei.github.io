import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = require("typescript");

class MemoryStorage {
  values = new Map(); failKey = null;
  get length() { return this.values.size; }
  key(index) { return [...this.values.keys()][index] ?? null; }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { if (key === this.failKey) throw new Error("QuotaExceededError"); this.values.set(String(key), String(value)); }
  removeItem(key) { this.values.delete(String(key)); }
  clear() { this.values.clear(); }
}
const source = fs.readFileSync(new URL("../src/lib/backup.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function load(audio) {
  const mod = { exports: {} };
  const stubs = { "@/lib/plan-store": { TOTAL_DAYS: 720 }, "@/lib/course-store": { STORE_KEY: "englishPassportModernState" }, "@/lib/audio-storage": audio };
  new Function("require", "module", "exports", compiled)((id) => { if (id in stubs) return stubs[id]; throw new Error(`unexpected ${id}`); }, mod, mod.exports);
  return mod.exports;
}
const calls = { replace: 0 };
const recordingsDb = { speaking: { data: Buffer.from("abc").toString("base64"), type: "audio/webm", size: 3, savedAt: 1 } };
const audio = { exportRecordings: async () => recordingsDb, replaceRecordings: async () => { calls.replace += 1; return { restored: 1, skipped: 0 }; } };
const api = load(audio);
const { buildBackupPayload, restoreBackupText, SECRET_RE } = api;

// 1. Secret matching: credentials excluded, ordinary user keys (even containing "auth") kept.
for (const key of ["epSyncCfg", "sb-abc-auth-token", "supabase.auth.token", "github_token"]) assert.ok(SECRET_RE.test(key), `${key} is a credential`);
for (const key of ["englishPassport_custom_xauthy_1", "englishPassportModernState", "englishPassportProgress.v1", "authorNotes"]) assert.ok(!SECRET_RE.test(key), `${key} is user data`);

// 2. Backup contains everything but credentials, records recordings + integrity block.
globalThis.localStorage = new MemoryStorage();
const planBase = { version: 4, completed: [1], metrics: {}, tasks: {}, notes: {}, journal: {}, dayNotes: [{ noteId: "n1", dayId: "d1", day: 1, title: "t", content: "c" }] };
const seed = { "englishPassportProgress.v1": JSON.stringify(planBase), "englishPassportModernState": JSON.stringify({ completedLessons: [], legacyImported: true }), "englishPassport_custom_xauthy_1": JSON.stringify({ version: 1, nodes: [] }), "englishPassportSpeakingStudio_v1": JSON.stringify({ attempts: [{ id: "a", recordingKey: "speaking" }, { id: "b", recordingKey: "gone" }] }) };
for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
localStorage.setItem("epSyncCfg", "{\"token\":\"secret\"}"); localStorage.setItem("sb-abc-auth-token", "jwt");
const payload = await buildBackupPayload();
assert.equal(payload.schemaVersion, 4);
assert.ok(!("epSyncCfg" in payload.storageSnapshot) && !("sb-abc-auth-token" in payload.storageSnapshot), "credentials never exported");
assert.ok("englishPassport_custom_xauthy_1" in payload.storageSnapshot, "user key containing 'auth' is exported");
assert.deepEqual(payload.integrity.recordingKeys, ["speaking"]);
assert.deepEqual(payload.metadata.missingRecordingKeys, ["gone"], "references to recordings that are not stored are reported");
assert.equal(payload.metadata.recordingsError, null);
assert.match(payload.integrity.storageSnapshot, /^sha256:[0-9a-f]{64}$/);

// 3. Round trip + idempotency, credentials survive a restore.
const text = JSON.stringify(payload);
localStorage.clear(); localStorage.setItem("epSyncCfg", "{\"token\":\"keep\"}"); localStorage.setItem("sb-abc-auth-token", "jwt2"); localStorage.setItem("stale", "x");
assert.equal(await restoreBackupText(text, () => true), "restored");
for (const [k, v] of Object.entries(seed)) {
  // The course store is re-stamped on restore (migration flags) by design; everything else is byte-for-byte.
  if (k === "englishPassportModernState") assert.deepEqual({ ...JSON.parse(localStorage.getItem(k)), legacyIndexedDbImported: undefined }, { ...JSON.parse(v), legacyIndexedDbImported: undefined });
  else assert.equal(localStorage.getItem(k), v, `${k} restored byte-for-byte`);
}
assert.equal(localStorage.getItem("stale"), null, "full restore replaces local data");
assert.equal(localStorage.getItem("epSyncCfg"), "{\"token\":\"keep\"}"); assert.equal(localStorage.getItem("sb-abc-auth-token"), "jwt2");
const afterFirst = JSON.stringify([...localStorage.values]);
assert.equal(await restoreBackupText(text, () => true), "restored");
assert.equal(JSON.stringify([...localStorage.values]), afterFirst, "restoring twice yields identical state (idempotent)");
assert.equal(calls.replace, 2, "recordings replaced when the backup carries them");

// 4. Old backup without a recordings section must not touch local recordings.
calls.replace = 0;
const old = JSON.parse(text); delete old.recordings; delete old.integrity;
assert.equal(await restoreBackupText(JSON.stringify(old), () => true), "restored");
assert.equal(calls.replace, 0, "backups without recordings leave local audio untouched");

// 5. A write failure halfway (quota) rolls back to the exact previous state.
const before = [...localStorage.values];
const quota = JSON.parse(text); quota.storageSnapshot["zzz-last-key"] = "x"; delete quota.integrity;
localStorage.failKey = "zzz-last-key";
assert.equal(await restoreBackupText(JSON.stringify(quota), () => true), "invalid");
localStorage.failKey = null;
assert.deepEqual([...localStorage.values], before, "failed restore leaves the previous data intact");

// 6. Integrity mismatch asks before replacing, and cancel changes nothing.
const tampered = JSON.parse(text); tampered.storageSnapshot["englishPassportProgress.v1"] = JSON.stringify({ ...planBase, completed: [1, 2, 3] });
let asked = 0;
assert.equal(await restoreBackupText(JSON.stringify(tampered), (m) => { asked += 1; return !/checksum/.test(m) ? true : false; }), "cancelled");
assert.ok(asked >= 1);
assert.deepEqual([...localStorage.values], before);

// 7. Recording export failure is reported, never silent.
const broken = load({ exportRecordings: async () => { throw new Error("IndexedDB is not available"); }, replaceRecordings: async () => ({ restored: 0, skipped: 0 }) });
const brokenPayload = await broken.buildBackupPayload();
assert.equal(brokenPayload.metadata.recordingsError, "IndexedDB is not available");
assert.equal(broken.lastBackupReport.recordingsError, "IndexedDB is not available");
console.log("PASS: backup integrity — credentials, round trip, idempotency, rollback, checksum, recordings (7 groups)");
