import assert from 'node:assert/strict';
import { checkBlank, editDistance, isSentenceRebuilt, makeCloze, normalizeWord, seededRng, sentenceTokens, shuffleTokens, usableSentences } from '../src/lib/practice-engine.ts';

assert.equal(normalizeWord('Berlin.'), 'berlin');
assert.equal(normalizeWord("“I’m”"), "i'm");
assert.deepEqual(sentenceTokens('  I work  as a civil engineer. '), ['I', 'work', 'as', 'a', 'civil', 'engineer.']);

// shuffle never returns the original order and keeps all words
const words = sentenceTokens('I am 34 years old, and I live in Berlin.');
for (let seed = 1; seed <= 50; seed++) {
  const shuffled = shuffleTokens(words, seededRng(seed));
  assert.deepEqual([...shuffled].sort(), [...words].sort());
  assert.notDeepEqual(shuffled, words, `seed ${seed} returned the original order`);
}
assert.deepEqual(shuffleTokens(['a']), ['a']);
assert.notDeepEqual(shuffleTokens(['x', 'y'], () => 0.99), ['x', 'y'], 'two-word sentence is still reordered');
assert.deepEqual(shuffleTokens(['same', 'same']), ['same', 'same'], 'identical tokens cannot be reordered');

// rebuilding ignores case/punctuation but not order
assert.ok(isSentenceRebuilt(['i', 'work', 'as', 'a', 'civil', 'engineer'], sentenceTokens('I work as a civil engineer.')));
assert.ok(!isSentenceRebuilt(['work', 'I', 'as', 'a', 'civil', 'engineer'], sentenceTokens('I work as a civil engineer.')));
assert.ok(!isSentenceRebuilt(['I', 'work'], sentenceTokens('I work as a civil engineer.')));

// cloze: hides content words only, keeps punctuation visible, 1 gap for short / 2 for long sentences
const stop = new Set(['i', 'am', 'a', 'the', 'in', 'and', 'as']);
for (let seed = 1; seed <= 40; seed++) {
  const c = makeCloze('I work as a civil engineer.', seededRng(seed));
  assert.equal(c.answers.length, 1);
  assert.ok(!stop.has(normalizeWord(c.answers[0])), `hid a stop word: ${c.answers[0]}`);
  const sentence = c.parts.map((p) => (p.blank ? `${p.before}____${p.after}` : p.text)).join(' ');
  assert.ok(sentence.includes('____'));
}
const long = makeCloze('In the future, I want to work on international projects and become a better engineer.', seededRng(7));
assert.equal(long.answers.length, 2);
const last = makeCloze('Hello Berlin.', () => 0.99);
assert.deepEqual(last.parts.at(-1), { text: 'Berlin.', blank: true, answer: 'Berlin', before: '', after: '.' });
assert.equal(makeCloze('Hi'), null);
assert.ok(makeCloze('I am at it.') !== null, 'sentences with only short words still get a gap');

// checking a blank
assert.equal(checkBlank('Berlin', 'Berlin'), 'correct');
assert.equal(checkBlank(' berlin. ', 'Berlin'), 'correct');
assert.equal(checkBlank('enginer', 'engineer'), 'close');
assert.equal(checkBlank('cat', 'car'), 'wrong', 'one typo in a short word is wrong');
assert.equal(checkBlank('', 'x'), 'wrong');
assert.equal(editDistance('kitten', 'sitting'), 3);

// usable sentences
assert.deepEqual(usableSentences(['Meet Daniel', 'Hello!', 'I live in Berlin.', 'i live in berlin.', 'من در برلین زندگی می‌کنم و کار می‌کنم', 'x '.repeat(30)]), ['I live in Berlin.']);
assert.deepEqual(usableSentences(['My name is + Name', 'I live in ...', 'is not → isn\'t', 'Free time | Example here', 'I enjoy learning new skills.']), ['I enjoy learning new skills.']);
console.log('practice engine tests passed');
