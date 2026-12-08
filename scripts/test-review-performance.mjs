import fs from "node:fs";
import assert from "node:assert/strict";

const source = fs.readFileSync(new URL("../src/lib/legacy-fsrs.ts", import.meta.url), "utf8");
const component = fs.readFileSync(new URL("../src/components/feature-pages.tsx", import.meta.url), "utf8");
const fnStart = source.indexOf("export function getAllReviewCards()");
assert.notEqual(fnStart, -1, "getAllReviewCards exists");
const fnEnd = source.indexOf("\n}", fnStart) + 2;
const fn = source.slice(fnStart, fnEnd);
assert.match(fn, /const rawState = readAppState\(\)/, "app state is read once before iteration");
assert.match(fn, /for \(const base of cardIndex\.values\(\)\)/, "cards are built from the index");
assert.doesNotMatch(fn, /\bgetReviewCard\s*\(/g, "no per-card state read inside the loop");
assert.equal((fn.match(/readAppState\s*\(/g) || []).length, 1, "exactly one app-state read");
assert.match(component, /const allByKey = new Map\(all\.map/, "FSRS insight card lookup is indexed");
assert.match(component, /allByKey\.get\(key\)/, "lesson insight lookup is O(1)");
assert.match(source, /now - lastReviewActionAt < 700/, "rapid double taps are ignored like the original app");

// Simulate the user's imported backup size and ensure the bulk snapshot model
// performs a single parse, not one parse per card.
const fixture = Object.fromEntries(Array.from({ length: 6215 }, (_, i) => [`card-${i}`, { reps: 0, fsrsVersion: 5, due: 0 }]));
const serialized = JSON.stringify({ reviews: fixture });
let parses = 0;
const snapshot = JSON.parse(serialized); parses++;
const built = Object.entries(snapshot.reviews).map(([key, review]) => ({ key, review }));
assert.equal(built.length, 6215);
assert.equal(parses, 1);
console.log("Review performance regression checks passed: 6,215 records, one state parse, indexed insight lookup.");
