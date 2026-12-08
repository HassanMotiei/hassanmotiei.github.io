import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = require("typescript");
import { normalizeDayNotes, planDayId } from "../src/lib/plan-notes.ts";

class MemoryStorage {
  values = new Map();
  get length() { return this.values.size; }
  key(index) { return [...this.values.keys()][index] ?? null; }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(String(key), String(value)); }
  removeItem(key) { this.values.delete(String(key)); }
  clear() { this.values.clear(); }
}

globalThis.localStorage = new MemoryStorage();
const backupSource = fs.readFileSync(new URL("../src/lib/backup.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(backupSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const moduleObject = { exports: {} };
const stubs = {
  "@/lib/plan-store": { TOTAL_DAYS: 720 },
  "@/lib/course-store": { STORE_KEY: "englishPassportModernState" },
  "@/lib/audio-storage": { exportRecordings: async () => ({}), replaceRecordings: async () => ({ restored: 0, skipped: 0 }) },
};
const localRequire = (id) => {
  if (Object.hasOwn(stubs, id)) return stubs[id];
  throw new Error(`Unexpected dependency in backup test: ${id}`);
};
new Function("require", "module", "exports", compiled)(localRequire, moduleObject, moduleObject.exports);
const { restoreBackupText, FORMAT } = moduleObject.exports;

const planKey = "englishPassportProgress.v1";
const legacyState = {
  version: 3,
  completed: [1, 2],
  metrics: {},
  tasks: { "1": { "0": true } },
  notes: { "1": "Old note on day 1" },
  journal: { "1": "Old note on day 1" },
  dayEdits: {},
  tools: {},
  updatedAt: "2026-11-05T10:00:00.000Z",
};
const modernState = {
  ...legacyState,
  version: 4,
  dayContent: { "1": "# Full lesson\n\nStored independently", "2": "Second day lesson" },
  dayNotes: [
    { noteId: "d1-1", dayId: planDayId(1), day: 1, title: "Listening", content: "First", createdAt: "2026-11-05T10:00:00.000Z", updatedAt: "2026-11-05T10:00:00.000Z" },
    { noteId: "d1-2", dayId: planDayId(1), day: 1, title: "Speaking", content: "Second", createdAt: "2026-11-05T10:01:00.000Z", updatedAt: "2026-11-05T10:01:00.000Z" },
    { noteId: "d2-1", dayId: planDayId(2), day: 2, title: "Vocabulary", content: "Third", createdAt: "2026-11-05T10:02:00.000Z", updatedAt: "2026-11-05T10:02:00.000Z" },
  ],
};
const backup = {
  format: FORMAT,
  schemaVersion: 3,
  exportedAt: "2026-11-05T10:03:00.000Z",
  storageSnapshot: {
    [planKey]: JSON.stringify(modernState),
    "englishPassportModernState": JSON.stringify({ completedLessons: [], legacyImported: true }),
    "theme": "dark",
  },
  courseState: { completedLessons: [], legacyImported: true },
  recordings: {},
};
const backupText = JSON.stringify(backup);

// Full backup restore into an empty install must include dayNotes and the regular app state.
assert.equal(await restoreBackupText(backupText, () => true), "restored");
let restored = JSON.parse(localStorage.getItem(planKey));
let restoredNotes = normalizeDayNotes(restored.dayNotes, restored.notes, restored.journal, restored.updatedAt, 720);
assert.equal(restoredNotes.length, 4); // three modern notes plus one not-yet-migrated legacy note
assert.equal(restoredNotes.filter((note) => note.dayId === planDayId(1)).length, 3);
assert.equal(restoredNotes.filter((note) => note.dayId === planDayId(2)).length, 1);
assert.equal(restored.dayContent["1"], "# Full lesson\n\nStored independently");
assert.equal(restored.dayContent["2"], "Second day lesson");
assert.equal(localStorage.getItem("theme"), "dark");

// Re-importing the same full backup replaces the snapshot cleanly and cannot append duplicates.
assert.equal(await restoreBackupText(backupText, () => true), "restored");
restored = JSON.parse(localStorage.getItem(planKey));
restoredNotes = normalizeDayNotes(restored.dayNotes, restored.notes, restored.journal, restored.updatedAt, 720);
assert.equal(restoredNotes.length, 4);
assert.equal(new Set(restoredNotes.map((note) => note.noteId)).size, 4);

// Existing full backups with the old one-note shape remain restorable and migrate at read time.
const oldBackup = {
  format: FORMAT,
  schemaVersion: 3,
  storageSnapshot: { [planKey]: JSON.stringify(legacyState), "unrelated-setting": "kept-in-snapshot" },
  courseState: { completedLessons: [], legacyImported: true },
};
assert.equal(await restoreBackupText(JSON.stringify(oldBackup), () => true), "restored");
restored = JSON.parse(localStorage.getItem(planKey));
restoredNotes = normalizeDayNotes(restored.dayNotes, restored.notes, restored.journal, restored.updatedAt, 720);
assert.equal(restoredNotes.length, 1);
assert.equal(restoredNotes[0].content, "Old note on day 1");
assert.equal(restoredNotes[0].dayId, planDayId(1));
assert.equal(localStorage.getItem("unrelated-setting"), "kept-in-snapshot");

// A legacy roadmap-only import merges old notes without dropping modern day notes
// already stored in the active installation.
localStorage.setItem(planKey, JSON.stringify(modernState));
const standaloneLegacy = { app: "English Passport PWA", exportVersion: 1, state: legacyState };
assert.equal(await restoreBackupText(JSON.stringify(standaloneLegacy), () => true), "restored");
restored = JSON.parse(localStorage.getItem(planKey));
restoredNotes = normalizeDayNotes(restored.dayNotes, restored.notes, restored.journal, restored.updatedAt, 720);
assert.ok(restoredNotes.some((note) => note.noteId === "d1-1" && note.content === "First"));
assert.ok(restoredNotes.some((note) => note.noteId === "d1-2" && note.content === "Second"));
assert.ok(restoredNotes.some((note) => note.noteId === "legacy-day-note-1" && note.content === "Old note on day 1"));
assert.equal(restoredNotes.filter((note) => note.noteId === "legacy-day-note-1").length, 1);

console.log("PASS | restore full backup into blank install includes all multi-day notes");
console.log("PASS | repeated full-backup import does not create duplicates");
console.log("PASS | legacy full backup restores and migrates previous day notes");
console.log("PASS | standalone legacy roadmap import preserves and merges existing multi-notes");
console.log("4/4 backup integration tests passed.");
