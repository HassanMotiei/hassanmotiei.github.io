import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sessions from '../src/data/sessions.json' with { type: 'json' };

const featurePages = await readFile(new URL('../src/components/feature-pages.tsx', import.meta.url), 'utf8');
const dashboard = await readFile(new URL('../src/routes/index.tsx', import.meta.url), 'utf8');
const studyMode = await readFile(new URL('../src/components/study-mode.tsx', import.meta.url), 'utf8');
const reversePage = featurePages.slice(featurePages.indexOf('export function ReverseTranslationPage()'), featurePages.indexOf('function DictionaryReviewPanel'));

assert.equal(sessions.length, 46);
assert.deepEqual(sessions.map((session) => session.id), Array.from({ length: 46 }, (_, index) => index + 1), 'internal IDs remain stable and sequential');
assert.equal(new Set(sessions.map((session) => session.legacyId)).size, 46, 'legacy display numbers must be unique');
assert.ok(sessions.every((session, index, list) => index === 0 || session.legacyId > list[index - 1].legacyId), 'legacy display order must remain increasing');
assert.equal(sessions.find((session) => session.id === 11)?.legacyId, 12, 'first skipped legacy number maps to lesson 12');
assert.equal(sessions.find((session) => session.id === 46)?.legacyId, 50, 'last internal lesson maps to original lesson 50');
assert.match(featurePages, /جلسه \{lesson\.legacyId\}/, 'sessions cards display original lesson numbering');
assert.match(featurePages, /title=\{`جلسه \$\{lesson\.legacyId\}:/, 'lesson heading displays original lesson numbering');
assert.match(dashboard, /جلسه \{current\?\.legacyId\}/, 'dashboard displays original lesson numbering');
assert.match(dashboard, /جلسه \{l\.legacyId\} — \{l\.topic\}/, 'dashboard selector displays original lesson numbering');
assert.match(reversePage, /sessionNumber: lesson\.legacyId/, 'reverse translation remains based on original lesson numbering');
assert.match(studyMode, /String\(entry\.legacyId\) === source\.sid/, 'lesson switcher active state compares legacy numbering');
assert.match(studyMode, /params=\{\{ sessionId: String\(entry\.id\) \}\}/, 'routes continue to use stable internal IDs');

console.log('PASS: 46 lessons keep stable internal IDs while all visible session numbers follow legacy/reverse-translation numbering (12 assertions)');
