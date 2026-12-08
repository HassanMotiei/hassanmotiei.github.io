import assert from 'node:assert/strict';
import { addSession, buildDailyPlan, currentStreak, dateKey, parseHistory, rateLeitnerCard, DAY_MS } from '../src/lib/daily-session.ts';
import { seededRng } from '../src/lib/practice-engine.ts';

const intervals = [0, 1, 3, 7, 14, 30, 60];
const now = 1_700_000_000_000;

// --- Leitner rating mirrors the Leitner page
const card = { id: 'a', word: 'engineer', box: 2, reviews: 3 };
let r = rateLeitnerCard(card, 'again', intervals, now); assert.equal(r.box, 1); assert.equal(r.due, now + 10 * 60_000); assert.equal(r.reviews, 4); assert.equal(r.lastReview, now);
r = rateLeitnerCard(card, 'hard', intervals, now); assert.equal(r.box, 2); assert.equal(r.due, now + Math.round(3 * DAY_MS * 0.5));
r = rateLeitnerCard(card, 'good', intervals, now); assert.equal(r.box, 3); assert.equal(r.due, now + 7 * DAY_MS);
r = rateLeitnerCard(card, 'easy', intervals, now); assert.equal(r.box, 4); assert.equal(r.due, now + 14 * DAY_MS);
assert.equal(rateLeitnerCard({ id: 'b', word: 'x', box: 6 }, 'easy', intervals, now).box, 6, 'box is capped at 6');
assert.equal(rateLeitnerCard({ id: 'c', word: 'x' }, 'good', intervals, now).box, 2, 'missing box counts as box 1');
assert.equal(rateLeitnerCard({ id: 'd', word: 'x', box: 1 }, 'hard', [0, 0.001], now).due, now + 10 * 60_000, 'hard is never shorter than 10 minutes');

// --- plan
const cards = [
  { id: '1', word: 'late', due: now - 5 * DAY_MS }, { id: '2', word: 'new' }, { id: '3', word: 'future', due: now + DAY_MS },
  { id: '4', word: 'recent', due: now - 1000 }, ...Array.from({ length: 12 }, (_, i) => ({ id: `x${i}`, word: `w${i}`, due: now - 2 * DAY_MS + i })),
];
const sentences = ['I work as a civil engineer.', 'I live in Berlin.', 'I enjoy learning new skills.', 'I want to improve my English.', 'In the future, I want to work abroad.', 'I like spending time with my family.', 'I am interested in BIM.'];
const plan = buildDailyPlan({ cards, sentences, now, rng: seededRng(5) });
const kinds = plan.map((t) => t.kind);
assert.equal(kinds.filter((k) => k === 'card').length, 8, 'at most 8 cards');
assert.deepEqual(kinds.slice(8), ['dictation', 'dictation', 'builder', 'cloze', 'builder', 'cloze', 'speak'], 'order: cards → dictation → builder/cloze alternating → speak');
const cardIds = plan.filter((t) => t.kind === 'card').map((t) => t.card.id);
assert.ok(!cardIds.includes('3'), 'future cards are not due');
assert.deepEqual(cardIds.slice(0, 2), ['2', '1'], 'never-reviewed cards first (like the Leitner page), then the oldest due');
const used = plan.filter((t) => t.kind !== 'card').map((t) => t.sentence);
assert.equal(new Set(used).size, used.length, 'no sentence repeats while enough sentences exist');
assert.ok(used.every((s) => sentences.includes(s)));
// few sentences → still fills the plan (sentences may repeat), no sentences → only cards
assert.equal(buildDailyPlan({ cards: [], sentences: ['One two three.'], now }).length, 7);
assert.deepEqual(buildDailyPlan({ cards: cards.slice(0, 2), sentences: [], now }).map((t) => t.kind), ['card', 'card']);
assert.equal(buildDailyPlan({ cards, sentences, now, maxCards: 3, speak: false }).filter((t) => t.kind === 'speak').length, 0);
assert.equal(buildDailyPlan({ cards, sentences, now, maxCards: 0 }).filter((t) => t.kind === 'card').length, 0);

// --- history + streak
const d = (y, m, day) => new Date(y, m - 1, day, 15);
assert.equal(dateKey(d(2026, 3, 5)), '2026-03-05');
let h = {};
h = addSession(h, '2026-11-10', { seconds: 300, tasks: 5, firstTry: 3, cards: 2 });
h = addSession(h, '2026-11-10', { seconds: 100, tasks: 2 });
assert.deepEqual(h['2026-11-10'], { sessions: 2, seconds: 400, tasks: 7, firstTry: 3, cards: 2 });
h = addSession(addSession(h, '2026-11-11', {}), '2026-11-12', {});
assert.equal(currentStreak(h, d(2026, 11, 12)), 3, 'three days in a row ending today');
assert.equal(currentStreak(h, d(2026, 11, 13)), 3, 'today not done yet → streak ending yesterday still counts');
assert.equal(currentStreak(h, d(2026, 11, 14)), 0, 'a missed day breaks the streak');
assert.equal(currentStreak({}, d(2026, 11, 12)), 0);
assert.equal(currentStreak(addSession({}, '2026-12-31', {}), d(2027, 1, 1)), 1, 'works across a year boundary');
assert.deepEqual(parseHistory('not json'), {});
assert.deepEqual(parseHistory(JSON.stringify({ '2026-01-01': { sessions: 1, seconds: -5, tasks: 'x' }, bad: { sessions: 3 } })), { '2026-01-01': { sessions: 1, seconds: 0, tasks: 0, firstTry: 0, cards: 0 } });
console.log('daily session tests passed');
