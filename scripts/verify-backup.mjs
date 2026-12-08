// Usage: node scripts/verify-backup.mjs path/to/backup.json [--write-unified out.json]
// Checks a "English Passport Complete Workspace Backup" file for completeness and referential integrity,
// and can write a normalized (schemaVersion 4, checksummed) copy. Exit code 1 if there are errors.
import fs from "node:fs";
import crypto from "node:crypto";

const [file, flag, out] = process.argv.slice(2);
if (!file) { console.error("usage: node scripts/verify-backup.mjs backup.json [--write-unified out.json]"); process.exit(2); }
const FORMAT = "English Passport Complete Workspace Backup";
const SECRET_RE = /^epSyncCfg$|^sb-.*-auth-token|(?:^|[_.:-])(?:token|password|secret|credential)s?(?:$|[_.:-])|supabase\.auth/i;
const errors = [], warnings = [], info = [];
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const parse = (key) => { try { return JSON.parse(data.storageSnapshot[key]); } catch { return undefined; } };

if (data.format !== FORMAT) errors.push(`format is not "${FORMAT}"`);
const ss = data.storageSnapshot;
if (!ss || typeof ss !== "object") { errors.push("storageSnapshot missing"); report(); }

// 1. Every value is a string; JSON-looking values must parse; no credentials leaked.
for (const [key, value] of Object.entries(ss)) {
  if (typeof value !== "string") errors.push(`${key}: value is not a string`);
  else if (/^[\[{]/.test(value)) { try { JSON.parse(value); } catch { errors.push(`${key}: invalid JSON`); } }
  if (SECRET_RE.test(key)) errors.push(`${key}: credential-like key must not be in a backup`);
}
// 2. Course store: canonical copy must match the embedded courseState.
const course = parse("englishPassportModernState");
if (!course) errors.push("englishPassportModernState missing or invalid");
else {
  if (data.courseState && JSON.stringify(data.courseState) !== JSON.stringify(course)) errors.push("courseState differs from englishPassportModernState");
  for (const k of ["notes", "grammar", "activity"]) if (course[k] === undefined) warnings.push(`courseState.${k} missing`);
}
// 3. Workspace sections ↔ custom note libraries ↔ dashboard cards.
const sections = parse("englishPassportWorkspaceSections") || [];
for (const section of sections) {
  if (!section.key) { errors.push(`section ${section.id}: no storage key`); continue; }
  if (!(section.key in ss)) errors.push(`section "${section.title}" points to ${section.key}, which is not in the backup`);
  else { const lib = parse(section.key); if (!lib || !Array.isArray(lib.nodes)) errors.push(`${section.key}: not a {version,nodes} library`); }
}
const sectionKeys = new Set(sections.map((s) => s.key));
for (const key of Object.keys(ss)) if (/^englishPassport_custom_/.test(key) && !sectionKeys.has(key)) warnings.push(`${key}: library with no workspace section (orphan; kept)`);
const notesLibrary = ss["englishPassportNotesLibrary_v1"]; if (notesLibrary && !(notesLibrary in ss)) warnings.push(`selected notes library ${notesLibrary} is not stored`);
// 4. Leitner items ↔ folders.
const folders = new Set((parse("englishPassportLeitnerFolders_v1") || []).map((f) => f.id));
const items = parse("englishPassportLeitnerBox_v1") || [];
for (const item of items) if (item.folderId && !folders.has(item.folderId)) errors.push(`Leitner "${item.word}" → unknown folder ${item.folderId}`);
if (new Set(items.map((i) => i.id)).size !== items.length) errors.push("Leitner: duplicate item ids");
// 5. Roadmap day notes: unique ids, valid days.
const plan = parse("englishPassportProgress.v1");
if (plan) {
  const ids = (plan.dayNotes || []).map((n) => n.noteId);
  if (new Set(ids).size !== ids.length) errors.push("roadmap dayNotes: duplicate noteId");
  for (const n of plan.dayNotes || []) if (!(Number.isInteger(n.day) && n.day >= 1 && n.day <= 720)) errors.push(`dayNote ${n.noteId}: invalid day ${n.day}`);
  const completed = plan.completed || []; for (let i = 0; i < completed.length; i++) if (completed[i] !== i + 1) { errors.push("roadmap.completed is not a sequential 1..n list"); break; }
} else warnings.push("roadmap progress key absent");
// 6. Recordings: referenced keys exist, sizes match.
const refs = new Set(); const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) k === "recordingKey" && typeof x === "string" ? refs.add(x) : walk(x); };
for (const v of Object.values(ss)) if (/^[\[{]/.test(v) && v.includes("recordingKey")) try { walk(JSON.parse(v)); } catch {}
const recordings = data.recordings || {};
for (const key of refs) if (!(key in recordings)) errors.push(`recording "${key}" is referenced but not in the backup`);
for (const [key, rec] of Object.entries(recordings)) { if (typeof rec?.data !== "string") errors.push(`recording ${key}: no data`); else if (Buffer.from(rec.data, "base64").length !== rec.size) errors.push(`recording ${key}: size mismatch`); }
// 7. Integrity block (if present).
const canonical = JSON.stringify(Object.keys(ss).sort().map((k) => [k, ss[k]]));
const sha = "sha256:" + crypto.createHash("sha256").update(canonical).digest("hex");
if (data.integrity?.storageSnapshot) { if (data.integrity.storageSnapshot.startsWith("sha256:") && data.integrity.storageSnapshot !== sha) errors.push("integrity.storageSnapshot checksum does not match"); else info.push("checksum OK"); } else warnings.push("no integrity block (older schema)");
info.push(`${Object.keys(ss).length} storage entries, ${Object.keys(recordings).length} recordings, ${items.length} Leitner cards, ${sections.length} custom sections, ${(plan?.dayNotes || []).length} day notes`);

if (flag === "--write-unified" && out) {
  const unified = {
    format: FORMAT, schemaVersion: 4, exportedAt: data.exportedAt, storageSnapshot: Object.fromEntries(Object.keys(ss).sort().map((k) => [k, ss[k]])),
    courseState: course ?? data.courseState ?? null, recordings,
    integrity: { algorithm: "sha256", storageSnapshot: sha, storageEntries: Object.keys(ss).length, recordingKeys: Object.keys(recordings).sort() },
    metadata: { app: "English Passport", storageEntries: Object.keys(ss).length, recordings: Object.keys(recordings).length, recordingsError: null, missingRecordingKeys: [...refs].filter((k) => !(k in recordings)) },
  };
  if (errors.length) { console.error("Refusing to write unified file: fix errors first."); report(1); }
  fs.writeFileSync(out, JSON.stringify(unified, null, 2)); info.push(`wrote ${out}`);
}
report();
function report(force) {
  for (const m of info) console.log("INFO   ", m); for (const m of warnings) console.log("WARN   ", m); for (const m of errors) console.log("ERROR  ", m);
  console.log(errors.length ? `FAILED: ${errors.length} error(s)` : "OK: backup is complete and consistent"); process.exit(force ?? (errors.length ? 1 : 0));
}
