// Real lessons come in different dialects (day-008 uses copy-button / title / question / answer / textRefs / object assets ...).
// These tests make sure every dialect ends up in the one shape the renderer shows, and that canonical lessons are untouched.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeLesson, parseTurns, textTitle } from '../src/lib/lesson-normalize.ts';

const load = async (name) => JSON.parse(await readFile(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const day1 = await load('day-001'), day8 = await load('day-008');

// canonical lessons are returned unchanged (no key added, nothing renamed)
assert.deepEqual(JSON.parse(JSON.stringify(normalizeLesson(day1))), day1, 'day-001 is already canonical');
const before = JSON.stringify(day8); normalizeLesson(day8); assert.equal(JSON.stringify(day8), before, 'the input is never mutated');

const n = normalizeLesson(day8);
const components = n.interactiveUI.components;
// ---- components: every type is mapped to a functional one
assert.deepEqual([...new Set(components.map((c) => c.type))].sort(), ['audio_player', 'audio_recorder', 'button', 'checkbox_list', 'dynamic_inputs', 'progress_bar', 'resource_list', 'toggle']);
const copyButtons = components.filter((c) => c.type === 'button' && c.action === 'copy_text');
assert.deepEqual(copyButtons.map((c) => c.textRef), ['listeningScript', 'intro30', 'intro60', 'intro120', 'intro30'], '30 s, 1 min and 2 min copy buttons are real buttons');
assert.ok(copyButtons.every((c) => typeof c.label === 'string' && c.label), 'title becomes label');
assert.equal(components.find((c) => c.id === 'copy-intro-60s').label, 'کپی خلاصه یک دقیقه‌ای');
assert.equal(components.find((c) => c.id === 'transcript-toggle').type, 'toggle');

// ---- exercises
const ex = Object.fromEntries(n.exercises.map((e) => [e.id, e]));
assert.deepEqual(ex['d008-reading-01'].copyable, { enabled: true, textRef: 'listeningScript' }, 'copyable: true + textRef');
assert.equal(ex['d008-answer-01'].questions[0].prompt, 'What is the main topic of the conversation?', 'question -> prompt');
assert.equal(ex['d008-mcq-01'].questions[1].expectedAnswer, 'False', 'answer -> expectedAnswer');
assert.deepEqual(ex['d008-mcq-01'].questions[0].options, ['True', 'False']);
assert.equal(ex['d008-translation-01'].questions[0].prompt, 'نام کوچک من آنا است.', 'translation source is shown as the prompt');
assert.equal(ex['d008-translation-01'].questions[0].expectedAnswer, 'My first name is Anna.');
assert.deepEqual(ex['d008-speaking-01'].prompts, [day8.exercises[3].prompt], 'speaking prompt string');
assert.deepEqual(ex['d008-speaking-01'].durationRange, [20, 30]);
const criteria = ex['d008-rating-01'].criteria;
assert.equal(criteria.length, 3); assert.ok(criteria.every((c) => c.label && c.min === 0 && c.max === 5), 'string criteria + scale');
assert.equal(new Set(criteria.map((c) => c.id)).size, 3, 'criterion ids are unique'); assert.deepEqual(criteria.map((c) => c.id), normalizeLesson(day8).exercises[5].criteria.map((c) => c.id), 'and stable between renders');
const timed = ex['d008-timed-01'];
assert.deepEqual(timed.texts.map((t) => t.textRef), ['intro30', 'intro60', 'intro120'], 'textRefs become the 30 s / 1 min / 2 min texts');
assert.deepEqual(timed.texts.map((t) => t.title), ['متن ۳۰ ثانیه‌ای', 'متن ۱ دقیقه‌ای', 'متن ۲ دقیقه‌ای']);
assert.equal(timed.copyable.enabled, true);
for (const t of timed.texts) assert.ok(n.copyTexts[t.textRef], `${t.textRef} exists in copyTexts`);

// ---- top level
assert.deepEqual(n.phase.focus, ['شنیدار فعال']); assert.deepEqual(n.language, { primary: 'en' });
assert.equal(n.assets.length, 1); assert.equal(n.assets[0].type, 'audio'); assert.equal(n.assets[0].source.uri, ''); assert.match(n.assets[0].description, /هنوز به برنامه متصل نشده/);
assert.equal(n.resources.links.length, 5); assert.equal(n.resources.books.length, 2);
assert.ok(n.resources.links.every((l) => l.label && l.url.startsWith('https://')));
assert.deepEqual(normalizeLesson(normalizeLesson(day8)), n, 'normalising twice changes nothing');

// ---- transcript turns (toggle) and titles
const turns = parseTurns(day8.copyTexts.listeningScript);
assert.equal(turns.length, 10); assert.deepEqual([...new Set(turns.map((t) => t.speaker))], ['Receptionist', 'Anna']);
assert.equal(turns[0].text, "Good morning. What's your name, please?"); assert.equal(turns[9].text, "You're welcome.");
assert.deepEqual(parseTurns('No speakers here.'), []);
assert.equal(textTitle('copyTexts.intro120'), 'متن ۲ دقیقه‌ای'); assert.equal(textTitle('custom'), 'custom');

// ---- the renderer really uses it
const source = await readFile(new URL('../src/components/structured-day-lesson.tsx', import.meta.url), 'utf8');
assert.match(source, /return normalizeLesson\(value\)/); assert.match(source, /copyTexts\.\$\{ref\}/, 'refs resolve with or without the copyTexts. prefix');
assert.match(source, /replace\(\/\^#\+\\s\*\/, ""\)/, 'anchorHeading may include the leading # marks');
assert.match(source, /listeningTurns/, 'the transcript toggle shows the conversation');
console.log('lesson normalize tests passed');
