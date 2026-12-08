// Guards against silently dropped lesson data: every field that the lesson JSON schema uses in the sample day must either have a
// dedicated UI in structured-day-lesson.tsx or fall through to the generic "show everything" panels.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (rel) => readFile(new URL(rel, import.meta.url), 'utf8');
const source = await read('../src/components/structured-day-lesson.tsx');
const player = await read('../src/components/day-audio-player.tsx');
const recorder = await read('../src/components/day-voice-recorder.tsx');
const fixture = JSON.parse(await read('./fixtures/day-001.json'));

const setOf = (name) => { const m = source.match(new RegExp(`const ${name} = new Set\\(\\[([^\\]]*)\\]\\)`)); assert.ok(m, `${name} exists`); return new Set([...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1])); };
const KNOWN_ROOT = setOf('KNOWN_ROOT'), KNOWN_EXERCISE = setOf('KNOWN_EXERCISE'), HANDLED_COMPONENTS = setOf('HANDLED_COMPONENTS');

// ---- every field of the sample lesson is accounted for
for (const key of Object.keys(fixture)) assert.ok(KNOWN_ROOT.has(key), `root field "${key}" has a UI`);
for (const exercise of fixture.exercises) for (const key of Object.keys(exercise)) assert.ok(KNOWN_EXERCISE.has(key), `exercise field "${key}" (${exercise.type}) has a UI`);
const QUESTION_UI = ['id', 'prompt', 'question', 'source', 'text', 'options', 'expectedAnswer', 'answer', 'inputType'];
for (const exercise of fixture.exercises) for (const question of exercise.questions ?? []) for (const key of Object.keys(question)) assert.ok(QUESTION_UI.includes(key), `question field "${key}" has a UI`);
for (const component of fixture.interactiveUI.components) {
  const handled = HANDLED_COMPONENTS.has(component.type) || (component.type === 'button' && ['copy_text', 'copy_lesson_summary'].includes(component.action));
  assert.ok(handled, `component "${component.type}${component.action ? ':' + component.action : ''}" is functional, not just listed`);
}
for (const type of new Set(fixture.exercises.map((e) => e.type))) assert.ok(['reading', 'short_answer', 'multiple_choice', 'speaking', 'translation', 'rating'].includes(type));

// ---- the features that used to be ignored now render
assert.match(source, /exercise\.conversation/, 'speaking conversation');
assert.match(source, /exercise\.criteria[\s\S]*saveRating/, 'rating criteria are tappable and saved to userData.selfAssessment');
assert.match(source, /selfAssessment: \{ \.\.\.object\(data\.selfAssessment\)/, 'self assessment persists in the lesson JSON');
assert.match(source, /question\.options[\s\S]*role="radiogroup"/, 'multiple-choice options');
assert.match(source, /exercise\.durationTargetsSeconds/); assert.match(source, /exercise\.repetitions/); assert.match(source, /exercise\.topics/);
assert.match(source, /action === "copy_lesson_summary"[\s\S]*summaryText/, 'copy-lesson-summary button');
assert.match(source, /toggleComponent[\s\S]*transcriptVisible/, 'transcript toggle controls the conversation');
assert.match(source, /openDayTool\("player"\)[\s\S]*openDayTool\("recorder"\)/, 'audio player / recorder components open the real tools');
assert.match(player, /tool === "player"[\s\S]{0,200}tool === "recorder"[\s\S]{0,300}english-passport:open-day-tool/, 'the dock answers the lesson buttons');
assert.match(recorder, /tool === "recorder"\) \{ setOpen\(true\)[\s\S]{0,200}english-passport:open-day-tool/, 'the recorder opens its panel');

// ---- anything new / unknown is still shown (never dropped)
assert.match(source, /function GenericValue/); assert.match(source, /extraRoot\.map/, 'unknown top-level fields');
assert.match(source, /extras\.length[\s\S]*GenericValue value=\{Object\.fromEntries\(extras\)\}/, 'unknown exercise fields');
assert.match(source, /otherComponents[\s\S]*GenericValue value=\{Object\.fromEntries\(Object\.entries\(component\)/, 'unknown component types and their properties');
assert.match(source, /Object\.keys\(selfAssessment\)\.length/, 'saved self assessment is listed with the saved data');

// ---- the same guarantees for every other dialect in the fixtures (raw AND normalised shapes)
const { normalizeLesson } = await import('../src/lib/lesson-normalize.ts');
for (const name of ['day-001', 'day-008']) {
  const raw = JSON.parse(await read(`./fixtures/${name}.json`)), normal = normalizeLesson(raw);
  for (const lesson of [raw, normal]) {
    for (const key of Object.keys(lesson)) assert.ok(KNOWN_ROOT.has(key), `${name}: root field "${key}" has a UI`);
    for (const exercise of lesson.exercises) {
      for (const key of Object.keys(exercise)) assert.ok(KNOWN_EXERCISE.has(key), `${name}: exercise field "${key}" (${exercise.type}) has a UI`);
      for (const question of exercise.questions ?? []) for (const key of Object.keys(question)) assert.ok(QUESTION_UI.includes(key), `${name}: question field "${key}" has a UI`);
    }
  }
  for (const component of normal.interactiveUI.components) {
    const handled = HANDLED_COMPONENTS.has(component.type) || (component.type === 'button' && ['copy_text', 'copy_lesson_summary'].includes(component.action));
    assert.ok(handled, `${name}: component "${component.type}" (${component.id}) is functional, not just listed`);
  }
}
console.log('lesson coverage tests passed');
