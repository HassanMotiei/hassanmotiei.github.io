import assert from 'node:assert/strict';
import { compareDictation, splitDictationChunks, tokenizeDictation } from '../src/lib/dictation.ts';
import { loadDictationHistory, removeDictationAttempt, saveDictationHistory, upsertDictationAttempt } from '../src/lib/dictation-store.ts';

const exact = compareDictation('Hello, my name is Daniel.', 'hello my name is Daniel');
assert.equal(exact.accuracy, 100, 'capitalization and punctuation should not affect dictation accuracy');
assert.equal(exact.correct, 5);

const aligned = compareDictation('I work as a civil engineer.', 'I work a civil engineer today');
assert.equal(aligned.missing, 1);
assert.equal(aligned.extra, 1);
assert.equal(aligned.substitutions, 0);
assert.equal(aligned.accuracy, 67);

const substituted = compareDictation('I live in Berlin.', 'I live in London.');
assert.equal(substituted.substitutions, 1);
assert.equal(substituted.accuracy, 75);

assert.deepEqual(splitDictationChunks('First sentence.\nSecond sentence.'), ['First sentence.', 'Second sentence.']);
assert.deepEqual(splitDictationChunks('Hello there. How are you?'), ['Hello there.', 'How are you?']);
assert.deepEqual(tokenizeDictation("I'm learning English!"), ["i'm", 'learning', 'english']);

class MemoryStorage {
  #values = new Map();
  getItem(key) { return this.#values.has(key) ? this.#values.get(key) : null; }
  setItem(key, value) { this.#values.set(key, String(value)); }
}
const storage = new MemoryStorage();
const sample = {
  id: 'a1', title: 'Test', sourceText: 'Hello world.', answerText: 'Hello world',
  accuracy: 100, correct: 2, missing: 0, extra: 0, substitutions: 0, createdAt: '2026-11-06T09:00:00.000Z',
};
let history = upsertDictationAttempt([], sample);
saveDictationHistory(history, storage);
history = loadDictationHistory(storage);
assert.equal(history.length, 1);
assert.equal(history[0].id, 'a1');
history = upsertDictationAttempt(history, { ...sample, title: 'Updated' });
assert.equal(history.length, 1, 'upsert must not create duplicate IDs');
assert.equal(history[0].title, 'Updated');
history = removeDictationAttempt(history, 'a1');
saveDictationHistory(history, storage);
assert.equal(loadDictationHistory(storage).length, 0);

console.log('PASS: dictation tokenization, word alignment, scoring, chunking and history persistence (11 assertions)');
