/**
 * Supabase Storage layer for the day audio player. Pure logic written against a tiny client interface
 * (no alias imports) so it can be unit-tested in Node with a fake client; day-audio-cloud.ts wires the real client.
 *
 * Bucket "day-audio" (private). One folder per user and day:  <user-id>/day-001/<audio file> and <user-id>/day-001/meta.json
 */
export const BUCKET = "day-audio";
export const META_NAME = "meta.json";

type StorageError = { message?: string; statusCode?: string | number; status?: number } | null;
export type StorageFile = { name: string; id: string | null; updated_at?: string | null; metadata?: { size?: number; mimetype?: string } | null };
export type CloudBucket = {
  upload(path: string, body: Blob, options?: { upsert?: boolean; contentType?: string; cacheControl?: string }): Promise<{ data: unknown; error: StorageError }>;
  download(path: string): Promise<{ data: Blob | null; error: StorageError }>;
  list(path: string, options?: { limit?: number }): Promise<{ data: StorageFile[] | null; error: StorageError }>;
  remove(paths: string[]): Promise<{ data: unknown; error: StorageError }>;
};
export type CloudClient = { storage: { from(bucket: string): CloudBucket } };
export type RemoteAudio = { storageName: string; originalName: string; size: number; updatedAt: string; settings: Record<string, unknown> | null };

/** The first text ("listening") keeps the original folder; every other text gets a sibling folder `day-001-<track>`. */
export const dayFolder = (userId: string, day: number, track = "listening") => {
  if (track !== "listening" && !/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(track)) throw new Error("شناسه متن نامعتبر است.");
  return `${userId}/day-${String(day).padStart(3, "0")}${track === "listening" ? "" : `-${track}`}`;
};

const EXT_BY_TYPE: Record<string, string> = { "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/m4a": "m4a", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/ogg": "ogg", "audio/aac": "aac", "audio/flac": "flac", "audio/webm": "webm" };
const TYPE_BY_EXT: Record<string, string> = { mp3: "audio/mpeg", m4a: "audio/mp4", mp4: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", aac: "audio/aac", flac: "audio/flac", webm: "audio/webm" };

/** Storage keys must be plain ASCII; Persian/odd file names become "audio.<ext>" (the real name lives in meta.json). */
export function safeStorageName(name: string, type = ""): string {
  const dot = name.lastIndexOf(".");
  const rawExt = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  const ext = /^[a-z0-9]{1,5}$/.test(rawExt) && rawExt !== "json" ? rawExt : EXT_BY_TYPE[type.toLowerCase()] ?? "mp3";
  const base = (dot > 0 ? name.slice(0, dot) : name).normalize("NFKD").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "audio";
  return `${base}.${ext}`;
}

/** Always an audio/* type (the bucket only accepts audio/* and application/json), even when the browser gives no type. */
export function contentTypeFor(storageName: string, type = ""): string {
  if (type.toLowerCase().startsWith("audio/")) return type;
  return TYPE_BY_EXT[storageName.split(".").pop()?.toLowerCase() ?? ""] ?? "audio/mpeg";
}

export function describeStorageError(error: NonNullable<StorageError>): string {
  const message = String(error.message ?? "");
  const status = String(error.statusCode ?? error.status ?? "");
  if (/bucket not found/i.test(message) || status === "404" && /bucket/i.test(message)) return "باکت day-audio ساخته نشده؛ فایل SQL مایگریشن را در Supabase اجرا کن.";
  if (/row-level security|violates|unauthorized|not allowed/i.test(message) || status === "403" || status === "401") return "دسترسی رد شد؛ وارد حساب شو یا سیاست‌های باکت را بررسی کن.";
  if (/exceeded|too large|maximum allowed size|payload/i.test(message) || status === "413") return "حجم فایل از حد مجاز باکت بیشتر است (پیش‌فرض ۳۰ مگابایت).";
  if (/mime/i.test(message)) return "نوع این فایل در باکت مجاز نیست؛ فایل صوتی (mp3، m4a، wav …) انتخاب کن.";
  if (/failed to fetch|network/i.test(message)) return "اتصال اینترنت برقرار نیست.";
  return message || "خطای ناشناخته ذخیره‌سازی ابری.";
}
const fail = (error: NonNullable<StorageError>) => new Error(describeStorageError(error));

async function readMeta(bucket: CloudBucket, folder: string): Promise<{ originalName: string; settings: Record<string, unknown> | null }> {
  try {
    const { data, error } = await bucket.download(`${folder}/${META_NAME}`);
    if (error || !data) return { originalName: "", settings: null };
    const parsed = JSON.parse(await data.text()) as { originalName?: unknown; settings?: unknown };
    const settings = parsed.settings && typeof parsed.settings === "object" && !Array.isArray(parsed.settings) ? parsed.settings as Record<string, unknown> : null;
    return { originalName: typeof parsed.originalName === "string" ? parsed.originalName : "", settings };
  } catch { return { originalName: "", settings: null }; }
}

const audioFiles = (files: StorageFile[] | null) => (files ?? []).filter((file) => file.id && file.name !== META_NAME);

export async function getRemoteAudio(client: CloudClient, userId: string, day: number, track = "listening"): Promise<RemoteAudio | null> {
  const bucket = client.storage.from(BUCKET), folder = dayFolder(userId, day, track);
  const { data, error } = await bucket.list(folder, { limit: 50 });
  if (error) throw fail(error);
  const file = audioFiles(data).sort((a, b) => String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")))[0];
  if (!file) return null;
  const meta = await readMeta(bucket, folder);
  return { storageName: file.name, originalName: meta.originalName || file.name, size: Number(file.metadata?.size) || 0, updatedAt: String(file.updated_at ?? ""), settings: meta.settings };
}

/** Uploads the audio first, then meta.json, then removes older audio files of that day (so a failed upload never loses the previous copy). */
export async function uploadDayAudio(client: CloudClient, userId: string, day: number, blob: Blob, originalName: string, settings: object, track = "listening"): Promise<void> {
  const bucket = client.storage.from(BUCKET), folder = dayFolder(userId, day, track);
  const storageName = safeStorageName(originalName, blob.type);
  const audio = await bucket.upload(`${folder}/${storageName}`, blob, { upsert: true, contentType: contentTypeFor(storageName, blob.type), cacheControl: "3600" });
  if (audio.error) throw fail(audio.error);
  const meta = new Blob([JSON.stringify({ version: 1, originalName, savedAt: Date.now(), settings })], { type: "application/json" });
  const metaResult = await bucket.upload(`${folder}/${META_NAME}`, meta, { upsert: true, contentType: "application/json", cacheControl: "60" });
  if (metaResult.error) throw fail(metaResult.error);
  const { data } = await bucket.list(folder, { limit: 50 });
  const stale = audioFiles(data).filter((file) => file.name !== storageName).map((file) => `${folder}/${file.name}`);
  if (stale.length) await bucket.remove(stale);
}

export async function downloadDayAudio(client: CloudClient, userId: string, day: number, track = "listening"): Promise<{ blob: Blob; name: string; settings: Record<string, unknown> | null } | null> {
  const remote = await getRemoteAudio(client, userId, day, track);
  if (!remote) return null;
  const { data, error } = await client.storage.from(BUCKET).download(`${dayFolder(userId, day, track)}/${remote.storageName}`);
  if (error) throw fail(error);
  if (!data) return null;
  return { blob: data, name: remote.originalName, settings: remote.settings };
}

export async function deleteDayAudioRemote(client: CloudClient, userId: string, day: number, track = "listening"): Promise<void> {
  const bucket = client.storage.from(BUCKET), folder = dayFolder(userId, day, track);
  const { data, error } = await bucket.list(folder, { limit: 50 });
  if (error) throw fail(error);
  const paths = (data ?? []).filter((file) => file.id).map((file) => `${folder}/${file.name}`);
  if (paths.length) { const removed = await bucket.remove(paths); if (removed.error) throw fail(removed.error); }
}

/** Custom texts this account saved for a day (their text lives in each folder's meta.json), so a new device can recreate them. */
export async function listRemoteCustomTracks(client: CloudClient, userId: string, day: number): Promise<Array<{ id: string; title: string; text: string }>> {
  const bucket = client.storage.from(BUCKET);
  const prefix = `day-${String(day).padStart(3, "0")}-`;
  const { data, error } = await bucket.list(userId, { limit: 1000 });
  if (error) throw fail(error);
  const ids = (data ?? []).map((entry) => entry.name).filter((name) => name.startsWith(prefix) && /^c-[a-z0-9]+$/.test(name.slice(prefix.length))).map((name) => name.slice(prefix.length));
  const found: Array<{ id: string; title: string; text: string }> = [];
  for (const id of ids) {
    const settings = (await readMeta(bucket, dayFolder(userId, day, id))).settings;
    const custom = settings && typeof settings.customTrack === "object" && settings.customTrack ? settings.customTrack as { title?: unknown; text?: unknown } : null;
    if (custom && typeof custom.text === "string") found.push({ id, title: typeof custom.title === "string" && custom.title.trim() ? custom.title.trim().slice(0, 60) : "متن دلخواه", text: custom.text });
  }
  return found;
}
