export const SPEAKING_STUDIO_STORAGE_KEY = "englishPassportSpeakingStudio_v1";

export type SpeakingStudioAttempt = {
  id: string;
  title: string;
  text: string;
  recordedText: string;
  stageLabel: string;
  clarity: number;
  rhythm: number;
  ease: number;
  reflection: string;
  createdAt: string;
  recordingKey?: string;
};

type StorageLike = Pick<Storage, "getItem" | "setItem">;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function loadSpeakingStudioAttempts(storage?: StorageLike): SpeakingStudioAttempt[] {
  try {
    const target = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
    if (!target) return [];
    const raw = target.getItem(SPEAKING_STUDIO_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is SpeakingStudioAttempt => {
      if (!isRecord(item)) return false;
      return typeof item["id"] === "string" && typeof item["title"] === "string" &&
        typeof item["text"] === "string" && typeof item["recordedText"] === "string" &&
        typeof item["stageLabel"] === "string" && typeof item["createdAt"] === "string";
    }).map((item) => ({
      ...item,
      clarity: Math.max(1, Math.min(5, Number(item.clarity) || 3)),
      rhythm: Math.max(1, Math.min(5, Number(item.rhythm) || 3)),
      ease: Math.max(1, Math.min(5, Number(item.ease) || 3)),
      reflection: typeof item.reflection === "string" ? item.reflection : "",
      ...(typeof item.recordingKey === "string" ? { recordingKey: item.recordingKey } : {}),
    }));
  } catch {
    return [];
  }
}

export function saveSpeakingStudioAttempts(entries: SpeakingStudioAttempt[], storage: StorageLike = localStorage): void {
  storage.setItem(SPEAKING_STUDIO_STORAGE_KEY, JSON.stringify(entries));
}

export function upsertSpeakingStudioAttempt(
  entries: SpeakingStudioAttempt[],
  entry: SpeakingStudioAttempt,
): SpeakingStudioAttempt[] {
  const withoutCurrent = entries.filter((item) => item.id !== entry.id);
  return [entry, ...withoutCurrent].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function removeSpeakingStudioAttempt(entries: SpeakingStudioAttempt[], id: string): SpeakingStudioAttempt[] {
  return entries.filter((item) => item.id !== id);
}

export function buildSpeakingStages(sentence: string, chunkDraft: string): string[] {
  const source = chunkDraft.split(/[\n|]+/).map((part) => part.trim()).filter(Boolean);
  const chunks = source.length ? source : [sentence.trim()].filter(Boolean);
  return chunks.map((_, index) => chunks.slice(0, index + 1).join(" "));
}
