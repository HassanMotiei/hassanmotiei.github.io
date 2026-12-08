import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/components/day-voice-recorder.tsx', import.meta.url), 'utf8');
assert.match(source, /recordingStartedAtRef/);
assert.match(source, /Date\.now\(\) - startedAt/);
assert.match(source, /window\.setInterval\(updateElapsed, 250\)/);
assert.match(source, /window\.clearInterval\(interval\)/);
assert.match(source, /role="timer"/);
assert.match(source, /formatDuration\(recordingSeconds\)/);
assert.match(source, /recordingStartedAtRef\.current = null/);
assert.match(source, /await saveVoiceRecording\(record\)/, 'recording remains saved in the existing store');
console.log('day voice recorder timer tests passed');
