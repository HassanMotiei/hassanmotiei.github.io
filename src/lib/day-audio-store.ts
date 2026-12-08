import type { Cue, TranscriptMode } from "@/lib/day-audio-transcript";

/**
 * Per-day lesson audio, kept in its own IndexedDB database so it never touches the recordings store or the backup format
 * (a multi-megabyte MP3 would bloat backup.json once base64-encoded). One audio file and one small settings record per day.
 */
const DB_NAME = "EnglishPassportDayAudioDB";
const STORE = "items";

export type DayAudioRecord = { blob: Blob; name: string; type: string; size: number; savedAt: number };
export type DayAudioMeta = {
  mode?: TranscriptMode;
  customText?: string;
  /** Seconds the highlight is delayed (+) or advanced (−) relative to the estimated/imported timing. */
  offset?: number;
  autoScroll?: boolean;
  rate?: number;
  sentencePauseMode?: "off" | "sentence" | "custom";
  sentencePauseSeconds?: number;
  repeatAll?: boolean;
  timing?: { name: string; cues: Cue[] } | null;
};

/** The first text ("listening") keeps the original keys, so audio saved before tracks existed is still found. */
const audioKey = (day: number, track = "listening") => track === "listening" ? `audio:${day}` : `audio:${day}:${track}`;
const metaKey = (day: number, track = "listening") => track === "listening" ? `meta:${day}` : `meta:${day}:${track}`;
const tracksKey = (day: number) => `tracks:${day}`;

/** A text the user added to a day (any number of them); the five built-in texts come from the lesson itself. */
export type CustomTrack = { id: string; title: string; text: string };
export type DayTracksState = { custom: CustomTrack[]; active?: string };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("IndexedDB is not available")); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open audio storage"));
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error || request.error || new Error("Audio storage error"));
      tx.onabort = () => reject(tx.error || new Error("Audio storage write was aborted (storage may be full)"));
    });
  } finally { db.close(); }
}

export async function saveDayAudio(day: number, file: Blob, name: string, track = "listening"): Promise<void> {
  const record: DayAudioRecord = { blob: file, name, type: file.type, size: file.size, savedAt: Date.now() };
  await run("readwrite", (store) => store.put(record, audioKey(day, track)));
}

export async function loadDayAudio(day: number, track = "listening"): Promise<DayAudioRecord | null> {
  const value = await run<unknown>("readonly", (store) => store.get(audioKey(day, track)));
  const record = value as Partial<DayAudioRecord> | undefined;
  return record?.blob instanceof Blob ? { blob: record.blob, name: String(record.name || "audio"), type: String(record.type || record.blob.type || ""), size: Number(record.size) || record.blob.size, savedAt: Number(record.savedAt) || 0 } : null;
}

export async function deleteDayAudio(day: number, track = "listening"): Promise<void> {
  await run("readwrite", (store) => store.delete(audioKey(day, track)));
}

export async function loadDayAudioMeta(day: number, track = "listening"): Promise<DayAudioMeta> {
  const value = await run<unknown>("readonly", (store) => store.get(metaKey(day, track)));
  return value && typeof value === "object" ? value as DayAudioMeta : {};
}

export async function saveDayAudioMeta(day: number, patch: DayAudioMeta, track = "listening"): Promise<void> {
  const current = await loadDayAudioMeta(day, track).catch(() => ({} as DayAudioMeta));
  await run("readwrite", (store) => store.put({ ...current, ...patch }, metaKey(day, track)));
}

export async function deleteDayAudioMeta(day: number, track: string): Promise<void> {
  await run("readwrite", (store) => store.delete(metaKey(day, track)));
}

/** Which of the given texts already have an audio file (checks the key only; the multi-megabyte blob is not read). */
export async function dayAudioPresence(day: number, tracks: string[]): Promise<Record<string, boolean>> {
  const entries = await Promise.all(tracks.map(async (track) => {
    try { return [track, (await run<IDBValidKey | undefined>("readonly", (store) => store.getKey(audioKey(day, track)))) !== undefined] as const; }
    catch { return [track, false] as const; }
  }));
  return Object.fromEntries(entries);
}

const cleanTrack = (value: unknown): CustomTrack | null => {
  const item = value && typeof value === "object" ? value as Partial<CustomTrack> : null;
  if (!item || typeof item.id !== "string" || !/^c-[a-z0-9]+$/.test(item.id)) return null;
  return { id: item.id, title: typeof item.title === "string" && item.title.trim() ? item.title.trim().slice(0, 60) : "متن دلخواه", text: typeof item.text === "string" ? item.text : "" };
};

export async function loadDayTracks(day: number): Promise<DayTracksState | null> {
  const value = await run<unknown>("readonly", (store) => store.get(tracksKey(day)));
  if (!value || typeof value !== "object") return null;
  const raw = value as { custom?: unknown; active?: unknown };
  const custom = (Array.isArray(raw.custom) ? raw.custom : []).map(cleanTrack).filter((track): track is CustomTrack => track !== null);
  return { custom, active: typeof raw.active === "string" ? raw.active : undefined };
}

export async function saveDayTracks(day: number, state: DayTracksState): Promise<void> {
  await run("readwrite", (store) => store.put({ custom: state.custom, active: state.active }, tracksKey(day)));
}

/** Best effort: asks the browser not to evict the stored audio under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    return estimate?.quota ? { usage: estimate.usage ?? 0, quota: estimate.quota } : null;
  } catch { return null; }
}
