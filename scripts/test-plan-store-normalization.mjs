import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = require("typescript");
import * as planNotes from "../src/lib/plan-notes.ts";

const source = fs.readFileSync(new URL("../src/lib/plan-store.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const moduleObject = { exports: {} };
const reactStub = {
  useCallback: (callback) => callback,
  useEffect: () => {},
  useRef: (current) => ({ current }),
  useState: (initial) => [typeof initial === "function" ? initial() : initial, () => {}],
};
const localRequire = (id) => {
  if (id === "react") return reactStub;
  if (id === "@/lib/plan-notes") return planNotes;
  throw new Error(`Unexpected dependency in plan-store test: ${id}`);
};
new Function("require", "module", "exports", compiled)(localRequire, moduleObject, moduleObject.exports);
const { normalizePlan, freshPlan, PLAN_KEY } = moduleObject.exports;

const originalLegacy = {
  version: 3,
  completed: [1, 2, 3],
  metrics: { "1": { listening: 75 } },
  tasks: { "1": ["0", "o"] },
  notes: { "1": "Old note A", "2": "Old note B" },
  journal: { "1": "Old note A", "2": "Different old note B" },
  dayEdits: { "1": { title: "Edited day" } },
  dayContent: { "1": "# Full day content\n\nLesson body", "2": "Independent day" },
  tools: { links: [{ id: "link-1", day: 1, url: "https://example.com" }] },
  updatedAt: "2026-11-05T10:00:00.000Z",
};
const migrated = normalizePlan(originalLegacy);
assert.equal(migrated.version, 4);
assert.equal(migrated.completed.length, 3);
assert.equal(migrated.tasks["1"]["0"], true);
assert.equal(migrated.tasks["1"].output, true);
assert.equal(migrated.dayNotes.length, 3); // day 1 mirrors collapse; day 2 keeps both different texts
assert.ok(migrated.dayNotes.some((note) => note.day === 1 && note.content === "Old note A" && note.legacySource === "both"));
assert.equal(migrated.dayNotes.filter((note) => note.day === 2).length, 2);
assert.deepEqual(migrated.dayEdits, originalLegacy.dayEdits);
assert.deepEqual(migrated.dayContent, originalLegacy.dayContent);
assert.deepEqual(migrated.tools, originalLegacy.tools);

const afterMigrationSave = normalizePlan(JSON.parse(JSON.stringify(migrated)));
assert.equal(afterMigrationSave.dayNotes.length, migrated.dayNotes.length);
assert.equal(new Set(afterMigrationSave.dayNotes.map((note) => note.noteId)).size, afterMigrationSave.dayNotes.length);

const empty = freshPlan();
assert.equal(empty.version, 4);
assert.deepEqual(empty.dayNotes, []);
assert.deepEqual(empty.dayContent, {});
assert.equal(PLAN_KEY, "englishPassportProgress.v1");

console.log("PASS | v3 to v4 roadmap-state migration");
console.log("PASS | old note/journal content preserved and duplicate mirror collapsed");
console.log("PASS | existing progress, task, day-edit and resource data retained");
console.log("PASS | migration is idempotent after persistence/refresh");
console.log("4/4 plan-store integration tests passed.");
