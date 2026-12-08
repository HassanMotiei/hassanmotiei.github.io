import assert from 'node:assert/strict';
import {
  SPEAKING_STUDIO_STORAGE_KEY,
  buildSpeakingStages,
  loadSpeakingStudioAttempts,
  removeSpeakingStudioAttempt,
  saveSpeakingStudioAttempts,
  upsertSpeakingStudioAttempt,
} from '../src/lib/speaking-studio-store.ts';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => data.set(key, String(value)),
  };
}

const storage = memoryStorage();
assert.deepEqual(loadSpeakingStudioAttempts(storage), []);
// Server rendering has no localStorage; the page must still render safely before hydration.
assert.deepEqual(loadSpeakingStudioAttempts(), []);

const base = {
  id: 'attempt-1', title: 'Speaking', text: 'I work as an engineer.',
  recordedText: 'I work', stageLabel: 'مرحله ۱ از ۲', clarity: 3,
  rhythm: 4, ease: 2, reflection: 'slow down', createdAt: '2026-11-05T10:00:00.000Z',
};
let entries = upsertSpeakingStudioAttempt([], base);
saveSpeakingStudioAttempts(entries, storage);
assert.equal(storage.getItem(SPEAKING_STUDIO_STORAGE_KEY) !== null, true);
assert.deepEqual(loadSpeakingStudioAttempts(storage), [base]);

const second = { ...base, id: 'attempt-2', title: 'Second', createdAt: '2026-11-05T11:00:00.000Z' };
entries = upsertSpeakingStudioAttempt(entries, second);
assert.equal(entries.length, 2);
assert.equal(entries[0].id, 'attempt-2');
assert.equal(entries.find((entry) => entry.id === 'attempt-1').title, 'Speaking');

const edited = { ...base, title: 'Speaking edited', clarity: 5 };
entries = upsertSpeakingStudioAttempt(entries, edited);
assert.equal(entries.length, 2);
assert.equal(entries.find((entry) => entry.id === 'attempt-1').clarity, 5);
assert.equal(entries.find((entry) => entry.id === 'attempt-2').title, 'Second');

entries = removeSpeakingStudioAttempt(entries, 'attempt-1');
assert.equal(entries.length, 1);
assert.equal(entries[0].id, 'attempt-2');

assert.deepEqual(buildSpeakingStages('I work as an engineer.', 'I work as an engineer.'), ['I work as an engineer.']);
assert.deepEqual(buildSpeakingStages('I work as an engineer.', 'I work as an engineer,\nand I prepare reports,\nfor construction projects.'), [
  'I work as an engineer,',
  'I work as an engineer, and I prepare reports,',
  'I work as an engineer, and I prepare reports, for construction projects.',
]);
assert.deepEqual(loadSpeakingStudioAttempts(memoryStorage({ [SPEAKING_STUDIO_STORAGE_KEY]: '{bad json' })), []);

console.log('PASS: 9 speaking-studio store checks');
