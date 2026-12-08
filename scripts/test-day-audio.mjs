import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BUILTIN_TRACKS, buildTrackItems, builtinTrackText, isBuiltinTrack, isCustomTrackId, newCustomTrackId, buildTranscriptItems, cuesToSrt, defaultMode, estimateCues, findCueIndex, formatClock, lessonTexts, markdownToSpeechLines, parseTimingFile, splitSentences, wordIndexAt } from '../src/lib/day-audio-transcript.ts';

const source = await readFile(process.env.DAY_JSON || new URL('./fixtures/day-001.json', import.meta.url), 'utf8');

// --- lesson text extraction
const { markdown, listeningScript } = lessonTexts(source);
assert.ok(markdown.includes('Listening Script'), 'markdown comes from content.markdown');
assert.ok(listeningScript.startsWith('Meet Daniel'), 'Listening script comes from copyTexts');
assert.equal(defaultMode(source), 'listening');
assert.equal(defaultMode('# Plain note\n\nHello there.'), 'english', 'plain markdown without a Listening script defaults to english lines');
assert.ok(lessonTexts('## Listening Script — X\n\nHi. Bye.\n\n## Next\n\nZ').listeningScript === 'Hi. Bye.', 'script is extracted from Markdown headings');

// --- sentence building
const listening = buildTranscriptItems(source, 'listening');
assert.equal(listening.usedMode, 'listening');
assert.equal(listening.items[0].text, 'Meet Daniel');
assert.equal(listening.items[1].text, 'Hello!');
assert.ok(listening.items.some((i) => i.text === 'I am 34 years old, and I live in Berlin.'));
assert.equal(listening.items.length, 12, 'Daniel script has 12 sentence units (headline + 11 sentences)');
const english = buildTranscriptItems(source, 'english');
assert.ok(english.items.every((i) => !/[\u0600-\u06FF]/.test(i.text)), 'english mode drops every Persian line');
assert.ok(english.items.length > listening.items.length);
const full = buildTranscriptItems(source, 'full');
assert.ok(full.items.some((i) => /[\u0600-\u06FF]/.test(i.text)), 'full mode keeps Persian');
const custom = buildTranscriptItems(source, 'custom', 'One two. Three 3.5 four!\n\nFive');
assert.deepEqual(custom.items.map((i) => i.text), ['One two.', 'Three 3.5 four!', 'Five']);
assert.deepEqual(custom.items.map((i) => i.paragraphEnd), [false, true, true]);
assert.equal(buildTranscriptItems('# x\nHello world.', 'listening').usedMode, 'english', 'falls back when no script');

// --- markdown cleaning / tables
assert.deepEqual(markdownToSpeechLines('| English | فارسی |\n|---|---|\n| Free time | اوقات فراغت |', true), ['Free time']);
assert.deepEqual(markdownToSpeechLines('- [ ] **Bold** item\n1. Numbered *one*\n> Quote', false), ['Bold item', 'Numbered one', 'Quote']);
assert.deepEqual(splitSentences(['My name is ...']).length, 1, '"..." alone does not create an empty sentence');

// --- timing estimation + lookup
const cues = estimateCues(listening.items, 90);
assert.equal(cues.length, listening.items.length);
assert.equal(cues[0].start, 0);
assert.ok(Math.abs(cues.at(-1).end - 90) < 1e-6, 'estimated cues span the whole audio');
assert.ok(cues.every((c, i) => i === 0 || Math.abs(c.start - cues[i - 1].end) < 1e-9), 'estimated cues are contiguous');
assert.equal(findCueIndex(cues, 0), 0);
assert.equal(findCueIndex(cues, 89.9), cues.length - 1);
assert.equal(findCueIndex(estimateCues(listening.items, 0), 5), -1, 'no timing before the duration is known');
assert.equal(findCueIndex([{ start: 1, end: 2, text: 'a' }, { start: 10, end: 11, text: 'b' }], 5), -1, 'long gap → no active cue');
assert.equal(findCueIndex([{ start: 1, end: 2, text: 'a' }], 0.5), -1);
const w = wordIndexAt({ start: 0, end: 10, text: 'aa bb cc dd' }, 0);
assert.equal(w, 0);
assert.equal(wordIndexAt({ start: 0, end: 10, text: 'aa bb cc dd' }, 9.9), 3);

// --- timing files
const srt = '1\n00:00:00,000 --> 00:00:02,500\nHello <i>world</i>.\n\n2\n00:00:03,000 --> 00:00:05,250\nSecond line\ncontinued\n';
const parsed = parseTimingFile(srt, 'a.srt');
assert.deepEqual(parsed, [{ start: 0, end: 2.5, text: 'Hello world.' }, { start: 3, end: 5.25, text: 'Second line continued' }]);
const vtt = 'WEBVTT\n\nNOTE x\n\n00:01.000 --> 00:02.500 align:start\nShort form\n\n1:00:00.000 --> 1:00:01.000\nHours';
const v = parseTimingFile(vtt, 'a.vtt');
assert.deepEqual(v.map((c) => [c.start, c.end, c.text]), [[1, 2.5, 'Short form'], [3600, 3601, 'Hours']]);
assert.deepEqual(parseTimingFile('{"cues":[{"start":0,"end":1.5,"text":"A"},{"startMs":2000,"endMs":3000,"sentence":"B"}]}', 'x.json').map((c) => c.text), ['A', 'B']);
assert.throws(() => parseTimingFile('nothing here', 'x.srt'), /هیچ جمله معتبری/);
assert.equal(parseTimingFile(cuesToSrt(parsed), 'round.srt').length, 2, 'SRT export re-imports');
assert.equal(cuesToSrt([{ start: 3661.5, end: 3662, text: 'T' }]), '1\n01:01:01,500 --> 01:01:02,000\nT\n');
assert.equal(formatClock(75.9), '1:15');
assert.equal(formatClock(3725), '1:02:05');
assert.equal(formatClock(NaN), '0:00');

// --- wiring checks
const player = await readFile(new URL('../src/components/day-audio-player.tsx', import.meta.url), 'utf8');
const planPages = await readFile(new URL('../src/components/plan-pages.tsx', import.meta.url), 'utf8');
const viewer = await readFile(new URL('../src/components/content-viewer.tsx', import.meta.url), 'utf8');
const quickAdd = await readFile(new URL('../src/components/quick-add.tsx', import.meta.url), 'utf8');
const recorder = await readFile(new URL('../src/components/day-voice-recorder.tsx', import.meta.url), 'utf8');
assert.match(planPages, /<DayAudioPlayer day=\{day\} lessonSource=\{state\.dayContent\[key\] \?\? dayMarkdown\} controlsVisible=\{viewer === "day"\} \/>/, 'day page keeps player and recorder mounted outside the content viewer');
assert.doesNotMatch(planPages, /floating=\{\(draft\) => <DayAudioPlayer/, 'player must not be trapped inside the content viewer');
assert.match(planPages, /englishPassportDayViewer/, 'Android/browser back closes the day viewer before leaving the day route');
assert.match(player, /englishPassportDayPlayer/, 'Android/browser back closes the player before leaving the day route');
assert.match(player, /data-day-content-tools/, 'audio tools are rendered only in the full day viewer');
assert.match(player, /<Headphones className=\"size-5\" \/>/, 'the original player icon remains in the expanded menu');
assert.match(player, /<DayVoiceRecorder day=\{day\} onRecordingChange=\{setRecActive\} \/>/, 'the recorder stays mounted (never unmounted by menu collapse) and reports recording state');
assert.match(player, /<Headset className="size-6"/, 'combined audio launcher uses the headset-with-mic glyph');
assert.doesNotMatch(player, /Mic className="absolute/, 'main launcher has no microphone overlay');
assert.match(player, /aria-label="مینی‌پلیر"/, 'collapsed mini-player (play/pause, ±10s, reopen, close) exists');
assert.match(player, /skip\(-10\)[\s\S]*skip\(10\)/, 'mini-player seeks 10 seconds back and forward');
assert.match(player, /<Plus className="size-6" \/>/, 'day viewer uses the existing plus quick-add icon');
assert.match(player, /english-passport:quick-add/, 'day viewer opens the shared quick-add flow');
assert.match(player, /const showDock = controlsVisible && !open && !quickOpen;/, 'day dock is hidden while the audio player is open');
assert.match(player, /dir="rtl" \{\.\.\.\(showDock \? \{ "data-day-content-tools": "" \} : \{\}\)\}/, 'RTL dock places audio combo on the right and Leitner quick-add on the left');
assert.match(quickAdd, /english-passport:quick-add/, 'root quick-add listens for day viewer requests');
assert.match(recorder, /calc\(var\(--bottom-nav-h\) \+ \.75rem\)/, 'recorder panel is a bottom sheet above the bottom navigation');
assert.match(player, /bottom: "calc\(var\(--bottom-nav-h\) \+ \.75rem\)"/, 'player buttons sit above the fixed bottom navigation');
assert.doesNotMatch(player, /4\.75rem/, 'no hard-coded bottom-nav height left in the player');
assert.match(viewer, /floating\(draft\)/);
assert.match(player, /loadDayAudio\(day\)/, 'saved audio is auto-loaded per day');
assert.match(player, /saveDayAudio\(day,/, 'picked audio is saved per day');
assert.doesNotMatch(player, /max-h-full/, 'transcript must not use a percentage max-height inside an auto-height wrapper (it made the list unscrollable)');
assert.match(player, /data-transcript-scroll[\s\S]{0,260}overflow-y-auto[\s\S]{0,200}maxHeight/, 'the scrolling element carries its own height limit');
assert.match(player, /holdUntil/, 'manual scrolling pauses auto-follow');
assert.match(player, /window\.addEventListener\("pointerup", endDrag/, 'seek-bar drag commits even when released outside the slider');
assert.match(player, /id="day-audio-drawer"[\s\S]{0,400}fixed inset-x-3 z-\[85\]/, 'player is a floating sheet like the recorder, not a full-screen overlay');
assert.doesNotMatch(player, /fixed inset-0 z-\[75\]/, 'no full-screen scrim over the lesson');
assert.match(player, /h-\[min\(70dvh,36rem\)\]/, 'player sheet is shorter than the viewport');
assert.match(player, /ref=\{escapeScrollLock\}/, 'player sheet escapes the modal dialog scroll lock so the transcript scrolls by hand');
assert.match(recorder, /ref=\{escapeScrollLock\}/, 'recorder list also scrolls inside the modal viewer');
assert.match(player, /english-passport:quick-add-state/, 'dock steps aside while the Leitner quick-add dialog is open');
assert.match(quickAdd, /onOpenAutoFocus[\s\S]{0,200}data-leitner-word/, 'quick-add focuses the first English input like the Leitner page form');
assert.match(quickAdd, /onLeitnerPage \? null/, 'global quick-add FAB is hidden on the Leitner page');

// ---- five built-in texts + custom texts, each with its own audio
assert.deepEqual(BUILTIN_TRACKS.map((t) => t.id), ['listening', 'fullIntro', 'intro30', 'intro60', 'intro120']);
assert.ok(isBuiltinTrack('intro60') && !isBuiltinTrack('c-abc'));
assert.ok(isCustomTrackId(newCustomTrackId()), 'generated custom ids are valid storage/folder names');
assert.notEqual(newCustomTrackId(), newCustomTrackId());
const trackTexts = Object.fromEntries(BUILTIN_TRACKS.map((t) => [t.id, builtinTrackText(source, t.id)]));
for (const [id, text] of Object.entries(trackTexts)) assert.ok(text.trim().length > 20, `${id} has text in the day-001 fixture`);
assert.match(trackTexts.listening, /Daniel/, 'Listening Script comes from copyTexts');
assert.match(trackTexts.fullIntro, /My name is Hassan[\s\S]*international construction projects/, 'full introduction is read from its Markdown section');
assert.match(trackTexts.intro30, /^Hello! My name is Hassan/);
assert.ok(new Set(Object.values(trackTexts)).size === 5, 'the five texts are all different');
assert.ok(trackTexts.intro30.length < trackTexts.intro60.length && trackTexts.intro60.length < trackTexts.intro120.length, '30 s < 1 min < 2 min');
for (const track of BUILTIN_TRACKS) assert.ok(buildTrackItems(source, track.id).items.length > 1, `${track.id} splits into sentences`);
assert.equal(buildTrackItems(source, 'c-xyz', 'First line. Second line!').items.length, 2, 'a custom text is split the same way');
assert.equal(buildTrackItems(source, 'c-xyz', '').items.length, 0, 'an empty custom text has no sentences');
// plain Markdown lessons: sections are found by heading; a day without Listening script falls back to English lines
const plain = '# Day\n\n## Notes\n\nHello there. How are you?\n\n### نمونه معرفی کامل\n\nI am Sara. I live in Berlin.\n\n#### تمرین ۳۰ ثانیه‌ای\n\nShort one.\n';
assert.match(builtinTrackText(plain, 'fullIntro'), /Sara/);
assert.match(builtinTrackText(plain, 'intro30'), /Short one/);
assert.equal(builtinTrackText(plain, 'intro60'), '', 'missing texts are empty (the player hides that chip)');
assert.equal(buildTrackItems(plain, 'listening').fellBack, true);
assert.ok(buildTrackItems(plain, 'listening').items.length >= 2);

// player + store wiring
const playerSrc = await readFile(new URL('../src/components/day-audio-player.tsx', import.meta.url), 'utf8');
const storeSrc = await readFile(new URL('../src/lib/day-audio-store.ts', import.meta.url), 'utf8');
assert.match(storeSrc, /track === "listening" \? `audio:\$\{day\}` : `audio:\$\{day\}:\$\{track\}`/, 'the first text keeps the legacy storage key; others get their own');
assert.match(storeSrc, /track === "listening" \? `meta:\$\{day\}` : `meta:\$\{day\}:\$\{track\}`/, 'settings are per text too');
assert.match(storeSrc, /getKey\(audioKey/, 'presence dots only look up keys, they never read the audio blobs');
assert.match(playerSrc, /role="tablist" aria-label="متن‌های درس"/, 'text chips above the transcript');
assert.match(playerSrc, /addCustomTrack[\s\S]*متن جدید/, 'any number of custom texts can be added');
assert.match(playerSrc, /loadDayAudio\(day, trackId\)/, 'audio is loaded for the chosen text');
assert.match(playerSrc, /saveDayAudio\(day, selected, selected\.name, trackId\)/, 'picked audio is saved under the chosen text');
assert.doesNotMatch(playerSrc, /MODE_LABELS|buildTranscriptItems|defaultMode/, 'the old single-text source selector is gone');
console.log('day audio tests passed');
