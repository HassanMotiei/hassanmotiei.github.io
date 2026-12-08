import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BUCKET, META_NAME, contentTypeFor, dayFolder, deleteDayAudioRemote, describeStorageError, downloadDayAudio, getRemoteAudio, listRemoteCustomTracks, safeStorageName, uploadDayAudio } from '../src/lib/day-audio-cloud-core.ts';

// ---- tiny in-memory fake of supabase.storage
function fakeClient(options = {}) {
  const objects = new Map(); const calls = [];
  const bucket = {
    async upload(path, body, opts) { calls.push(['upload', path, opts?.contentType]); if (options.failUpload === path) return { data: null, error: { message: 'The object exceeded the maximum allowed size', statusCode: '413' } }; objects.set(path, { body, type: opts?.contentType, at: new Date(2026, 10, 10, 0, 0, objects.size).toISOString() }); return { data: { path }, error: null }; },
    async download(path) { calls.push(['download', path]); const o = objects.get(path); return o ? { data: o.body, error: null } : { data: null, error: { message: 'Object not found', statusCode: '404' } }; },
    async list(folder) { calls.push(['list', folder]); const prefix = folder + '/'; return { data: [...objects].filter(([k]) => k.startsWith(prefix)).map(([k, o]) => ({ name: k.slice(prefix.length), id: 'id-' + k, updated_at: o.at, metadata: { size: o.body.size, mimetype: o.type } })), error: null }; },
    async remove(paths) { calls.push(['remove', paths]); paths.forEach((p) => objects.delete(p)); return { data: [], error: null }; },
  };
  return { storage: { from(name) { assert.equal(name, BUCKET); return bucket; } }, objects, calls };
}

// ---- helpers
assert.equal(BUCKET, 'day-audio');
assert.equal(dayFolder('u1', 7), 'u1/day-007');
assert.equal(dayFolder('u1', 432), 'u1/day-432');
assert.equal(safeStorageName('Lesson 1 (final).MP3'), 'Lesson-1-final.mp3');
assert.equal(safeStorageName('درس اول.mp3', 'audio/mpeg'), 'audio.mp3', 'Persian names fall back to audio.<ext>');
assert.equal(safeStorageName('noext', 'audio/mp4'), 'noext.m4a');
assert.equal(safeStorageName('meta.json', 'audio/wav'), 'meta.wav', 'can never collide with meta.json');
assert.equal(safeStorageName('x.verylongext', 'audio/ogg'), 'x.ogg', 'invalid extension is replaced from the MIME type');
assert.equal(contentTypeFor('a.m4a', ''), 'audio/mp4');
assert.equal(contentTypeFor('a.xyz', ''), 'audio/mpeg');
assert.equal(contentTypeFor('a.mp3', 'audio/x-foo'), 'audio/x-foo');
assert.match(describeStorageError({ message: 'Bucket not found', statusCode: '404' }), /باکت day-audio/);
assert.match(describeStorageError({ message: 'new row violates row-level security policy' }), /دسترسی رد شد/);
assert.match(describeStorageError({ message: 'The object exceeded the maximum allowed size' }), /حجم فایل/);

// ---- upload → info → download
const client = fakeClient();
const audio = new Blob([new Uint8Array(4096)], { type: 'audio/mpeg' });
assert.equal(await getRemoteAudio(client, 'u1', 1), null, 'nothing in the cloud yet');
await uploadDayAudio(client, 'u1', 1, audio, 'درس اول.mp3', { mode: 'listening', offset: 0.5, rate: 1.25 });
assert.deepEqual([...client.objects.keys()].sort(), ['u1/day-001/audio.mp3', 'u1/day-001/meta.json']);
assert.equal(client.objects.get('u1/day-001/audio.mp3').type, 'audio/mpeg');
assert.equal(client.objects.get('u1/day-001/meta.json').type, 'application/json');
const remote = await getRemoteAudio(client, 'u1', 1);
assert.equal(remote.originalName, 'درس اول.mp3', 'original (Persian) name is kept in meta.json');
assert.equal(remote.size, 4096);
assert.deepEqual(remote.settings, { mode: 'listening', offset: 0.5, rate: 1.25 });
const down = await downloadDayAudio(client, 'u1', 1);
assert.equal(down.blob.size, 4096); assert.equal(down.name, 'درس اول.mp3'); assert.equal(down.settings.offset, 0.5);
assert.equal(await getRemoteAudio(client, 'u1', 2), null, 'another day is isolated');
assert.equal(await getRemoteAudio(client, 'u2', 1), null, 'another user is isolated');

// ---- replacing the file removes the old audio but keeps meta.json
await uploadDayAudio(client, 'u1', 1, new Blob([new Uint8Array(10)], { type: 'audio/mp4' }), 'new.m4a', {});
assert.deepEqual([...client.objects.keys()].sort(), ['u1/day-001/meta.json', 'u1/day-001/new.m4a']);
assert.ok(client.calls.findIndex((c) => c[0] === 'remove') > client.calls.findLastIndex((c) => c[0] === 'upload'), 'old file is removed only after the new upload succeeded');

// ---- failed upload keeps the previous copy and explains why
const bad = fakeClient({ failUpload: 'u1/day-003/big.mp3' });
await uploadDayAudio(bad, 'u1', 3, audio, 'ok.mp3', {});
await assert.rejects(uploadDayAudio(bad, 'u1', 3, audio, 'big.mp3', {}), /حجم فایل/);
assert.ok(bad.objects.has('u1/day-003/ok.mp3'), 'previous cloud copy survives a failed replacement');

// ---- delete
await deleteDayAudioRemote(client, 'u1', 1);
assert.equal(client.objects.size, 0);

// ---- migration + wiring checks
const sql = await readFile(new URL('../supabase/migrations/20261110000000_day_audio_bucket.sql', import.meta.url), 'utf8');
assert.match(sql, /'day-audio', 'day-audio', false/, 'bucket is private');
for (const op of ['select', 'insert', 'update', 'delete']) assert.match(sql, new RegExp(`for ${op} to authenticated`), `${op} policy exists`);
assert.equal((sql.match(/\(storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/g) ?? []).length, 5, 'every policy is scoped to the owner folder');
assert.ok(!/to anon|to public/.test(sql), 'no anonymous access');
const player = await readFile(new URL('../src/components/day-audio-player.tsx', import.meta.url), 'utf8');
assert.match(player, /useDayAudioCloud\(day, trackId\)/); assert.match(player, /DayAudioCloudPanel/); assert.match(player, /cloud\.auto/);
const store = await readFile(new URL('../src/lib/backup.ts', import.meta.url), 'utf8');
assert.match(store, /sb-\.\*-auth-token/, 'Supabase session stays out of backups');

// ---- per-text audio: every text of a day has its own cloud folder and never touches the others
{
  assert.equal(dayFolder('u1', 7, 'listening'), 'u1/day-007', 'the first text keeps the original folder');
  assert.equal(dayFolder('u1', 7, 'intro30'), 'u1/day-007-intro30');
  assert.equal(dayFolder('u1', 7, 'c-abc123'), 'u1/day-007-c-abc123');
  assert.throws(() => dayFolder('u1', 7, '../other'), /نامعتبر/, 'a track id can never escape the user folder');
  const fake = fakeClient();
  await uploadDayAudio(fake, 'u1', 5, new Blob(['L'], { type: 'audio/mpeg' }), 'listening.mp3', { rate: 1 });
  await uploadDayAudio(fake, 'u1', 5, new Blob(['T30'], { type: 'audio/mpeg' }), 'thirty.mp3', { rate: 1.25 }, 'intro30');
  await uploadDayAudio(fake, 'u1', 5, new Blob(['T60'], { type: 'audio/mpeg' }), 'minute.mp3', {}, 'intro60');
  assert.equal((await getRemoteAudio(fake, 'u1', 5))?.originalName, 'listening.mp3');
  assert.equal((await getRemoteAudio(fake, 'u1', 5, 'intro30'))?.originalName, 'thirty.mp3');
  assert.equal((await getRemoteAudio(fake, 'u1', 5, 'intro120')), null, 'a text without audio reports nothing');
  const down = await downloadDayAudio(fake, 'u1', 5, 'intro60');
  assert.equal(await down.blob.text(), 'T60');
  await deleteDayAudioRemote(fake, 'u1', 5, 'intro30');
  assert.equal(await getRemoteAudio(fake, 'u1', 5, 'intro30'), null);
  assert.equal((await getRemoteAudio(fake, 'u1', 5))?.originalName, 'listening.mp3', 'deleting one text keeps the others');
  assert.equal((await getRemoteAudio(fake, 'u1', 5, 'intro60'))?.originalName, 'minute.mp3');

  // custom texts are rediscovered from the account (title + text travel in meta.json)
  const objects = new Map();
  const put = (path, text) => objects.set(path, { body: new Blob([text]) });
  put('u1/day-005-c-aaa/audio.mp3', 'x'); put('u1/day-005-c-aaa/meta.json', JSON.stringify({ settings: { customTrack: { title: 'My story', text: 'Once upon a time.' } } }));
  put('u1/day-005-c-bbb/audio.mp3', 'x');                                     // no meta -> skipped
  put('u1/day-006-c-ccc/meta.json', JSON.stringify({ settings: { customTrack: { title: 'other day', text: 'no' } } }));
  put('u1/day-005-intro30/audio.mp3', 'x');                                    // built-in text -> skipped
  const root = { storage: { from: () => ({
    async list(folder) { const seen = new Set(); for (const key of objects.keys()) if (key.startsWith(folder + '/')) seen.add(key.slice(folder.length + 1).split('/')[0]); return { data: [...seen].map((name) => ({ name, id: null })), error: null }; },
    async download(path) { const o = objects.get(path); return o ? { data: o.body, error: null } : { data: null, error: { message: 'Object not found', statusCode: '404' } }; },
  }) } };
  const found = await listRemoteCustomTracks(root, 'u1', 5);
  assert.deepEqual(found, [{ id: 'c-aaa', title: 'My story', text: 'Once upon a time.' }]);
}
console.log('day audio cloud tests passed');
