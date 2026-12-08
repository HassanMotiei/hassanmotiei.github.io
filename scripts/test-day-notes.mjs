import assert from "node:assert/strict";
import { normalizeDayNotes, planDayId, removePlanDayNote, upsertPlanDayNote } from "../src/lib/plan-notes.ts";

const iso = (day) => `2026-11-${String(day).padStart(2, "0")}T10:00:00.000Z`;
const makeNote = (noteId, day, title, content, updatedAt = iso(5)) => ({
  noteId,
  dayId: planDayId(day),
  day,
  title,
  content,
  createdAt: iso(5),
  updatedAt,
});

// Legacy single-note fields migrate once and preserve content, timestamps, and day association.
const migrated = normalizeDayNotes([], { "1": "Legacy Listening notes" }, { "2": "Legacy Speaking notes" }, iso(5), 720);
assert.equal(migrated.length, 2);
assert.equal(migrated[0].noteId, "legacy-day-note-1");
assert.equal(migrated[0].dayId, planDayId(1));
assert.equal(migrated[0].content, "Legacy Listening notes");
assert.equal(migrated[1].dayId, planDayId(2));
assert.equal(migrated[1].content, "Legacy Speaking notes");
const divergentLegacy = normalizeDayNotes([], { "4": "Legacy field A" }, { "4": "Legacy field B" }, iso(5), 720);
assert.equal(divergentLegacy.length, 2);
assert.deepEqual(divergentLegacy.map((note) => note.content).sort(), ["Legacy field A", "Legacy field B"]);
assert.equal(divergentLegacy.find((note) => note.legacySource === "notes").content, "Legacy field A");
assert.equal(divergentLegacy.find((note) => note.legacySource === "journal").content, "Legacy field B");

// A modern note must not hide an un-migrated legacy field on the same day.
const mixedState = normalizeDayNotes(
  [makeNote("modern-day-1", 1, "New note", "Modern content")],
  { "1": "Older note not yet migrated" },
  {},
  iso(5),
  720,
);
assert.equal(mixedState.length, 2);
assert.ok(mixedState.some((note) => note.noteId === "modern-day-1"));
assert.ok(mixedState.some((note) => note.noteId === "legacy-day-note-1" && note.content === "Older note not yet migrated"));
const mixedRefresh = normalizeDayNotes(mixedState, { "1": "Older note not yet migrated" }, {}, iso(5), 720);
assert.deepEqual(mixedRefresh, mixedState);

// Creating three notes for day 1 and two for day 2 uses independent identifiers.
let notes = [];
notes = upsertPlanDayNote(notes, makeNote("d1-a", 1, "Listening", "First note"));
notes = upsertPlanDayNote(notes, makeNote("d1-b", 1, "Speaking", "Second note"));
notes = upsertPlanDayNote(notes, makeNote("d1-c", 1, "Vocabulary", "Third note"));
notes = upsertPlanDayNote(notes, makeNote("d2-a", 2, "Grammar", "Fourth note"));
notes = upsertPlanDayNote(notes, makeNote("d2-b", 2, "Review", "Fifth note"));
assert.equal(notes.filter((note) => note.dayId === planDayId(1)).length, 3);
assert.equal(notes.filter((note) => note.dayId === planDayId(2)).length, 2);

// Editing one note replaces only that ID; all sibling and other-day records are unchanged.
const beforeEdit = notes.filter((note) => note.noteId !== "d1-a");
notes = upsertPlanDayNote(notes, makeNote("d1-a", 1, "Listening — revised", "Edited text", iso(6)));
assert.equal(notes.find((note) => note.noteId === "d1-a").content, "Edited text");
assert.deepEqual(notes.filter((note) => note.noteId !== "d1-a"), beforeEdit);

// Deleting one note removes only that ID.
const beforeDelete = notes.filter((note) => note.noteId !== "d1-b");
notes = removePlanDayNote(notes, "d1-b");
assert.deepEqual(notes, beforeDelete);

// Refresh/state normalization keeps IDs and day relationships and does not re-migrate duplicates.
const planState = {
  version: 4,
  updatedAt: iso(6),
  notes: {},
  journal: {},
  dayNotes: notes,
};
const refreshed = normalizeDayNotes(JSON.parse(JSON.stringify(planState.dayNotes)), planState.notes, planState.journal, planState.updatedAt, 720);
assert.equal(refreshed.length, notes.length);
assert.deepEqual(refreshed.map((note) => note.noteId).sort(), notes.map((note) => note.noteId).sort());
assert.equal(new Set(refreshed.map((note) => note.noteId)).size, refreshed.length);
assert.ok(refreshed.every((note) => note.dayId === planDayId(note.day)));

// Simulate the full-backup localStorage snapshot round trip and importing it twice.
const planKey = "englishPassportProgress.v1";
const backup = { format: "English Passport Complete Workspace Backup", schemaVersion: 3, storageSnapshot: { [planKey]: JSON.stringify(planState) } };
const restoredSnapshot = JSON.parse(JSON.stringify(backup)).storageSnapshot;
const restoredPlan = JSON.parse(restoredSnapshot[planKey]);
const restoredNotes = normalizeDayNotes(restoredPlan.dayNotes, restoredPlan.notes, restoredPlan.journal, restoredPlan.updatedAt, 720);
const restoredAgain = normalizeDayNotes(restoredNotes, restoredPlan.notes, restoredPlan.journal, restoredPlan.updatedAt, 720);
assert.deepEqual(restoredAgain, restoredNotes);
assert.equal(restoredAgain.length, notes.length);

// Old full backups without dayNotes still restore through legacy-field migration.
const oldBackupPlan = { version: 3, notes: { "7": "Old backup note" }, journal: {}, updatedAt: iso(7) };
const oldBackupMigrated = normalizeDayNotes(undefined, oldBackupPlan.notes, oldBackupPlan.journal, oldBackupPlan.updatedAt, 720);
assert.equal(oldBackupMigrated.length, 1);
assert.equal(oldBackupMigrated[0].dayId, planDayId(7));
assert.equal(oldBackupMigrated[0].content, "Old backup note");

// Duplicate note IDs in malformed/merged imports are collapsed deterministically.
const duplicateImport = normalizeDayNotes([
  makeNote("same-id", 3, "first", "first"),
  makeNote("same-id", 4, "duplicate", "duplicate"),
], {}, {}, iso(5), 720);
assert.equal(duplicateImport.length, 1);
assert.equal(duplicateImport[0].dayId, planDayId(3));

console.log("PASS | legacy single-note migration and preservation of differing old fields");
console.log("PASS | legacy backup notes merge safely with existing modern notes");
console.log("PASS | multiple independent notes across days");
console.log("PASS | update isolation");
console.log("PASS | delete isolation");
console.log("PASS | refresh normalization and ID stability");
console.log("PASS | full-backup snapshot round trip and repeated import idempotency");
console.log("PASS | old backup compatibility");
console.log("PASS | duplicate-ID defensive normalization");
console.log("9/9 day-note data tests passed.");
