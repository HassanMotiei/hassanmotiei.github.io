import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DEFAULT_SETTINGS, GENERATION_DEFAULTS, PAUSE_DEFAULTS, PLAYER_DEFAULTS, PLAYER_RATES, SHADOWING_SETTINGS_KEY,
  applyLegacyMeta, generationSummary, initialRate, loadSettings, normalizeSettings, roundRate, saveSettings,
} from '../src/lib/shadowing-settings.ts';
import { crossedPhraseBoundary, pauseAfterCue, pauseAfterEnd, pauseAtPhrase, pauseBeforeStart, phraseBoundaries, sentenceStartAt, withParagraphFlags } from '../src/lib/shadowing-pauses.ts';
import { estimateCues, splitSentences } from '../src/lib/day-audio-transcript.ts';

const memoryStorage = (initial = {}) => { const data = new Map(Object.entries(initial)); return { data, getItem: (k) => data.has(k) ? data.get(k) : null, setItem: (k, v) => { data.set(k, String(v)); } }; };

// ---- defaults are exactly the specified reference values
assert.deepEqual(GENERATION_DEFAULTS, { language: 'en-US', baseSpeed: 0.95, slowSpeed: 0.85, naturalSpeed: 1, challengeSpeed: 1.05, pitch: 0, volume: 100, format: 'mp3', sampleRate: 44100 });
assert.deepEqual(PAUSE_DEFAULTS, { phrase: 0.5, sentence: 1.5, paragraph: 3, beforeStart: 1, afterEnd: 2 });
assert.equal(PLAYER_DEFAULTS.defaultRate, 0.95);
assert.equal(PLAYER_DEFAULTS.rateStep, 0.05);
for (const key of ['keepRate', 'restartSentence', 'repeatSentence', 'showCurrentTime', 'showTotalTime', 'showProgressBar']) assert.equal(PLAYER_DEFAULTS[key], true, key);
assert.equal(PLAYER_DEFAULTS.autoPauseMode, 'off', 'auto pause is configurable and starts off (the earlier behaviour)');
for (const rate of [0.75, 0.85, 0.95, 1, 1.05, 1.1, 1.25]) assert.ok(PLAYER_RATES.includes(rate), `${rate}x is selectable`);
assert.ok(PLAYER_RATES.includes(1.5), 'the earlier 1.5x option is kept');

// ---- no stored data / broken data -> defaults, no error
assert.deepEqual(loadSettings(memoryStorage()), DEFAULT_SETTINGS);
assert.deepEqual(loadSettings(null), DEFAULT_SETTINGS);
assert.deepEqual(loadSettings(memoryStorage({ [SHADOWING_SETTINGS_KEY]: '{not json' })), DEFAULT_SETTINGS);
assert.deepEqual(loadSettings({ getItem() { throw new Error('blocked'); } }), DEFAULT_SETTINGS);
assert.equal(saveSettings(DEFAULT_SETTINGS, { setItem() { throw new Error('quota'); } }), false, 'a failing storage never throws');
assert.equal(saveSettings(DEFAULT_SETTINGS, null), false);

// ---- save/load round trip touches only its own key and survives reload
const storage = memoryStorage({ epDayAudioCloudAuto: '0', somethingElse: 'keep' });
const changed = normalizeSettings({ ...DEFAULT_SETTINGS, pauses: { ...PAUSE_DEFAULTS, sentence: 2.5, paragraph: 4 }, player: { ...PLAYER_DEFAULTS, lastRate: 1.1, autoPauseMode: 'configured', repeatSentence: false } });
assert.equal(saveSettings(changed, storage), true);
assert.deepEqual([...storage.data.keys()].sort(), ['epDayAudioCloudAuto', 'somethingElse', SHADOWING_SETTINGS_KEY].sort(), 'only the shadowing key is written');
assert.equal(storage.data.get('epDayAudioCloudAuto'), '0');
const reloaded = loadSettings(storage);
assert.equal(reloaded.pauses.sentence, 2.5); assert.equal(reloaded.pauses.paragraph, 4); assert.equal(reloaded.player.lastRate, 1.1);
assert.equal(reloaded.player.autoPauseMode, 'configured'); assert.equal(reloaded.player.repeatSentence, false);
assert.equal(reloaded.pauses.phrase, 0.5, 'untouched values keep their defaults');

// ---- partial / future / invalid stored objects
const partial = normalizeSettings({ version: 99, pauses: { sentence: 2 }, player: { keepRate: false }, extra: 'ignored' });
assert.equal(partial.pauses.sentence, 2); assert.equal(partial.pauses.paragraph, 3); assert.equal(partial.player.keepRate, false); assert.equal(partial.player.showProgressBar, true);
assert.equal('extra' in partial, false);
const wild = normalizeSettings({ pauses: { phrase: -5, sentence: 9999, paragraph: 'abc', beforeStart: '1.25', afterEnd: null }, player: { defaultRate: 9, lastRate: 0, rateStep: 5, autoPauseMode: 'nope', keepRate: 'yes' }, generation: { sampleRate: 12345, format: 'ogg', volume: 400, pitch: 99, language: '' } });
assert.equal(wild.pauses.phrase, 0); assert.equal(wild.pauses.sentence, 60); assert.equal(wild.pauses.paragraph, 3); assert.equal(wild.pauses.beforeStart, 1.3); assert.equal(wild.pauses.afterEnd, 2);
assert.equal(wild.player.defaultRate, 2); assert.equal(wild.player.lastRate, 0.5); assert.equal(wild.player.rateStep, 0.25); assert.equal(wild.player.autoPauseMode, 'off'); assert.equal(wild.player.keepRate, true);
assert.equal(wild.generation.sampleRate, 44100); assert.equal(wild.generation.format, 'mp3'); assert.equal(wild.generation.volume, 100); assert.equal(wild.generation.pitch, 12); assert.equal(wild.generation.language, 'en-US');
assert.equal(roundRate(0.953), 0.95); assert.equal(roundRate(0.1), 0.5); assert.equal(roundRate(7), 2);

// ---- remembered speed
assert.equal(initialRate(DEFAULT_SETTINGS), 0.95, 'default speed is 0.95x');
assert.equal(initialRate(normalizeSettings({ player: { lastRate: 1.25 } })), 1.25, 'keep my speed: last speed is restored');
assert.equal(initialRate(normalizeSettings({ player: { lastRate: 1.25, keepRate: false, defaultRate: 0.95 } })), 0.95, 'keep off: default speed');

// ---- one-time carry-over of the earlier per-text settings
const seeded = applyLegacyMeta(DEFAULT_SETTINGS, { rate: 1.25, sentencePauseMode: 'custom', sentencePauseSeconds: 4 });
assert.equal(seeded.player.lastRate, 1.25); assert.equal(seeded.player.autoPauseMode, 'configured'); assert.equal(seeded.pauses.sentence, 4); assert.equal(seeded.legacySeeded, true);
assert.equal(applyLegacyMeta(seeded, { rate: 0.75, sentencePauseMode: 'off' }), seeded, 'runs once and never overwrites later choices');
assert.equal(applyLegacyMeta(DEFAULT_SETTINGS, { sentencePauseMode: 'sentence' }).player.autoPauseMode, 'sentence');
assert.equal(applyLegacyMeta(DEFAULT_SETTINGS, { rate: 99 }).player.lastRate, 0.95, 'invalid legacy speed is ignored');
assert.equal(DEFAULT_SETTINGS.legacySeeded, false, 'the defaults object is never mutated');

// ---- TTSMaker reference summary (copy button)
const summary = generationSummary(GENERATION_DEFAULTS);
assert.match(summary, /English \(US\)/); assert.match(summary, /Format: MP3/); assert.match(summary, /44\.1 kHz/); assert.match(summary, /Volume: 100%/); assert.match(summary, /1\.00x \(natural\)/);

// ---- pause arithmetic
const cue = (start, end, text = 'Hello there.', paragraphEnd = false) => ({ start, end, text, paragraphEnd });
const P = PAUSE_DEFAULTS;
assert.equal(pauseAfterCue({ mode: 'off', pauses: P, cue: cue(0, 2), next: cue(2, 4), paragraphEnd: false, rate: 1 }), 0);
assert.equal(pauseAfterCue({ mode: 'sentence', pauses: P, cue: cue(0, 2), next: cue(2, 4), paragraphEnd: false, rate: 1 }), 2, 'sentence-length mode keeps the earlier behaviour');
assert.equal(pauseAfterCue({ mode: 'sentence', pauses: P, cue: cue(0, 2), next: cue(2, 4), paragraphEnd: false, rate: 0.5 }), 4, '...scaled by the playback rate');
assert.equal(pauseAfterCue({ mode: 'configured', pauses: P, cue: cue(0, 2), next: cue(2, 4), paragraphEnd: false, rate: 1 }), 1.5, 'between sentences');
assert.equal(pauseAfterCue({ mode: 'configured', pauses: P, cue: cue(0, 2), next: cue(2, 4), paragraphEnd: true, rate: 1 }), 3, 'between paragraphs');
assert.equal(pauseAfterCue({ mode: 'configured', pauses: P, cue: cue(0, 2), next: cue(2.5, 4), paragraphEnd: false, rate: 1 }), 1, 'a 0.5 s gap that is already in the audio is not paused twice');
assert.equal(pauseAfterCue({ mode: 'configured', pauses: P, cue: cue(0, 2), next: cue(5, 6), paragraphEnd: false, rate: 1 }), 0, 'a long gap in the audio already covers the pause');
assert.equal(pauseAfterCue({ mode: 'configured', pauses: { ...P, sentence: 0 }, cue: cue(0, 2), next: cue(2, 4), paragraphEnd: false, rate: 1 }), 0, 'zero is a valid "no pause"');
assert.equal(pauseBeforeStart({ mode: 'configured', pauses: P, first: cue(0, 2), rate: 1 }), 1);
assert.equal(pauseBeforeStart({ mode: 'configured', pauses: P, first: cue(0.4, 2), rate: 1 }), 0.6, 'leading silence counts');
assert.equal(pauseBeforeStart({ mode: 'sentence', pauses: P, first: cue(0, 2), rate: 1 }), 0, 'only the configured pauses add a start pause');
assert.equal(pauseBeforeStart({ mode: 'off', pauses: P, first: cue(0, 2), rate: 1 }), 0);
assert.equal(pauseAfterEnd({ mode: 'configured', pauses: P, last: cue(8, 10), duration: 10, rate: 1 }), 2);
assert.equal(pauseAfterEnd({ mode: 'configured', pauses: P, last: cue(8, 10), duration: 10.5, rate: 1 }), 1.5, 'trailing silence counts');
assert.equal(pauseAfterEnd({ mode: 'off', pauses: P, last: cue(8, 10), duration: 10, rate: 1 }), 0);
assert.equal(pauseAtPhrase('configured', P), 0.5); assert.equal(pauseAtPhrase('sentence', P), 0); assert.equal(pauseAtPhrase('off', P), 0);

// ---- phrases inside a sentence
const long = cue(10, 20, 'Hello, my name is Hassan, and I live in Berlin.');
const bounds = phraseBoundaries(long);
assert.equal(bounds.length, 2, 'two commas -> two phrase boundaries');
assert.ok(bounds[0] > 10 && bounds[0] < bounds[1] && bounds[1] < 20, 'boundaries are inside the sentence and ordered');
assert.deepEqual(phraseBoundaries(cue(0, 3, 'No commas here.')), []);
assert.deepEqual(phraseBoundaries(cue(0, 3, 'The number is 1,000 exactly.')), [], 'a comma inside a number is not a phrase end');
assert.deepEqual(phraseBoundaries(cue(0, 0, 'a, b')), [], 'untimed cues have no boundaries');
assert.equal(crossedPhraseBoundary(bounds, bounds[0] + 0.1), 0);
assert.equal(crossedPhraseBoundary(bounds, bounds[1] - 0.02), 1);
assert.equal(crossedPhraseBoundary(bounds, 10.01), -1);
assert.equal(crossedPhraseBoundary(bounds, bounds[0] + 2), -1, 'a moment later it no longer triggers');

// ---- paragraph flags + restart sentence
const items = splitSentences(['One. Two.', 'Three.']);
const cues = estimateCues(items, 12);
assert.deepEqual(cues.map((c) => c.paragraphEnd), [false, true, true], 'estimated cues know where paragraphs end');
const srt = [{ start: 0, end: 2, text: 'One.' }, { start: 2, end: 4, text: 'Two.' }, { start: 5, end: 7, text: 'Three.' }];
assert.deepEqual(withParagraphFlags(srt, items).map((c) => c.paragraphEnd), [false, true, true], 'imported timing gets the same flags');
assert.equal(withParagraphFlags(srt, items.slice(0, 2)), srt, 'mismatching lists are left alone');
assert.equal(sentenceStartAt(srt, 3), 2); assert.equal(sentenceStartAt(srt, 4.5), 2, 'in a gap: the sentence that just ended');
assert.equal(sentenceStartAt(srt, 5.2), 5); assert.equal(sentenceStartAt(srt, 0.1), 0);
assert.equal(sentenceStartAt([{ start: 0, end: 0, text: 'x' }], 3), null, 'no timing yet');

// ---- the player wires these in without reloading audio or dropping features
const player = await readFile(new URL('../src/components/day-audio-player.tsx', import.meta.url), 'utf8');
const panel = await readFile(new URL('../src/components/shadowing-settings.tsx', import.meta.url), 'utf8');
assert.match(player, /audio\.defaultPlaybackRate = rate; audio\.playbackRate = rate;[\s\S]{0,200}\[rate, url\]/, 'speed is applied through playbackRate');
assert.match(player, /src=\{url \?\? undefined\}/, 'the audio source depends on the file only, never on the speed');
assert.match(player, /const changeRate = [\s\S]*lastRate: next/, 'chosen speed is remembered');
assert.match(player, /useEffect\(\(\) => \{ if \(sh\.ready\) setRate\(initialRate\(sh\.ref\.current\)\); \}/, 'saved or default speed is applied when the player opens');
assert.match(player, /pauseAfterCue\(/); assert.match(player, /pauseBeforeStart\(/); assert.match(player, /pauseAfterEnd\(/); assert.match(player, /phraseBoundaries\(cue\)/);
assert.match(player, /restartSentence\b[\s\S]*sentenceStartAt/, 'restart sentence uses the sentence timing');
assert.match(player, /settings\.player\.repeatSentence/); assert.match(player, /settings\.player\.restartSentence/);
assert.match(player, /settings\.player\.showCurrentTime/); assert.match(player, /settings\.player\.showTotalTime/); assert.match(player, /settings\.player\.showProgressBar/);
assert.match(player, /در حال بارگذاری فایل صوتی/, 'loading state is shown');
assert.match(player, /ShadowingSettingsPanel/); assert.match(player, /sentencePauseMode/, 'the older per-text pause choice still works');
assert.match(panel, /خودکار روی سایت اعمال نمی‌کند/, 'the panel states that TTSMaker is not applied automatically');
assert.match(panel, /ShadowingSettingsPanel[\s\S]*تولید صوت \(TTSMaker\)[\s\S]*مکث‌های Shadowing[\s\S]*رفتار پلیر/, 'three separate groups');
assert.doesNotMatch(panel, /fetch\(|ttsmaker\.(com|cn)\/api/i, 'no fake TTSMaker integration');
console.log('shadowing settings tests passed');
