import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { normalizeDayNotes, planDayId, upsertPlanDayNote, removePlanDayNote } from "../src/lib/plan-notes.ts";
const require = createRequire(import.meta.url);
const ts = require("typescript");

class MemoryStorage {
  values = new Map();
  failWrites = false;
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) {
    if (this.failWrites) throw new Error("QuotaExceededError");
    this.values.set(String(key), String(value));
  }
}
const storage = new MemoryStorage();
globalThis.localStorage = storage;

const source = fs.readFileSync(new URL("../src/lib/plan-store.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const hooks = [];
const effects = [];
let cursor = 0;
const reactStub = {
  useState(initial) {
    const index = cursor++;
    if (!(index in hooks)) hooks[index] = typeof initial === "function" ? initial() : initial;
    return [hooks[index], (value) => { hooks[index] = typeof value === "function" ? value(hooks[index]) : value; }];
  },
  useRef(initial) {
    const index = cursor++;
    if (!(index in hooks)) hooks[index] = { current: initial };
    return hooks[index];
  },
  useCallback(callback) { cursor += 0; return callback; },
  useEffect(effect) { effects.push(effect); },
};
const moduleObject = { exports: {} };
const localRequire = (id) => {
  if (id === "react") return reactStub;
  if (id === "@/lib/plan-notes") return { normalizeDayNotes, planDayId };
  throw new Error(`Unexpected dependency in persistence test: ${id}`);
};
new Function("require", "module", "exports", compiled)(localRequire, moduleObject, moduleObject.exports);
const { usePlan, PLAN_KEY, freshPlan } = moduleObject.exports;

// Start from a genuine v3 record and let the hook load/migrate it.
const oldState = {
  ...freshPlan(), version: 3, completed: [1], notes: { "1": "Legacy user note" },
  journal: {}, dayNotes: undefined,
  updatedAt: "2026-11-05T10:00:00.000Z",
};
storage.setItem(PLAN_KEY, JSON.stringify(oldState));
cursor = 0;
const api = usePlan();
for (const effect of effects) effect();

// Three independent notes are persisted through the exact production hook.
const timestamp = "2026-11-05T10:10:00.000Z";
let persisted = JSON.parse(storage.getItem(PLAN_KEY));
let notes = normalizeDayNotes(persisted.dayNotes, persisted.notes, persisted.journal, persisted.updatedAt, 720);
assert.equal(notes.filter((note) => note.dayId === planDayId(1)).length, 1);
for (const [id, title, content] of [["note-a", "Listening", "Note A"], ["note-b", "Speaking", "Note B"], ["note-c", "Vocabulary", "Note C"]]) {
  notes = upsertPlanDayNote(notes, { noteId: id, dayId: planDayId(1), day: 1, title, content, createdAt: timestamp, updatedAt: timestamp });
}
assert.equal(api.update((state) => ({ ...state, dayNotes: notes })), true);
persisted = JSON.parse(storage.getItem(PLAN_KEY));
assert.equal(persisted.version, 4);
assert.equal(persisted.dayNotes.filter((note) => note.dayId === planDayId(1)).length, 4);
assert.equal(api.update((state) => ({ ...state, dayContent: { ...state.dayContent, "1": "# Day one\n\nFull lesson", "2": "Day two" } })), true);
persisted = JSON.parse(storage.getItem(PLAN_KEY));
assert.equal(persisted.dayContent["1"], "# Day one\n\nFull lesson");
assert.equal(persisted.dayContent["2"], "Day two");

// Editing and deleting through a persisted update affect only their target IDs.
notes = upsertPlanDayNote(persisted.dayNotes, { ...persisted.dayNotes.find((note) => note.noteId === "note-b"), title: "Speaking revised", content: "Revised", updatedAt: "2026-11-05T10:20:00.000Z" });
assert.equal(api.update((state) => ({ ...state, dayNotes: notes })), true);
persisted = JSON.parse(storage.getItem(PLAN_KEY));
assert.equal(persisted.dayNotes.find((note) => note.noteId === "note-b").content, "Revised");
assert.equal(persisted.dayNotes.find((note) => note.noteId === "note-a").content, "Note A");
assert.equal(persisted.dayContent["1"], "# Day one\n\nFull lesson", "editing notes never overwrites full-day content");
assert.equal(persisted.dayContent["2"], "Day two", "full-day content remains isolated by day");
notes = removePlanDayNote(persisted.dayNotes, "note-a");
assert.equal(api.update((state) => ({ ...state, dayNotes: notes })), true);
persisted = JSON.parse(storage.getItem(PLAN_KEY));
assert.equal(persisted.dayNotes.some((note) => note.noteId === "note-a"), false);
assert.equal(persisted.dayNotes.some((note) => note.noteId === "note-c"), true);

// A failed write is surfaced and does not replace the last known-good persisted value.
const beforeFailure = storage.getItem(PLAN_KEY);
storage.failWrites = true;
assert.equal(api.update((state) => ({ ...state, completed: [1, 2] })), false);
assert.equal(storage.getItem(PLAN_KEY), beforeFailure);
assert.match(hooks[3], /ذخیره اطلاعات نقشه راه ناموفق بود/);

console.log("PASS | production usePlan hook loads and migrates persisted legacy data");
console.log("PASS | create/edit/delete persist independent day notes through localStorage");
console.log("PASS | failed localStorage writes preserve last good state and expose an error");
console.log("3/3 plan-store persistence tests passed.");
