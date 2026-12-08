export const DICTATION_HISTORY_KEY = "englishPassportDictationHistory_v1";

export type DictationAttempt = {
  id: string;
  title: string;
  sourceText: string;
  answerText: string;
  accuracy: number;
  correct: number;
  missing: number;
  extra: number;
  substitutions: number;
  createdAt: string;
};

type StorageLike = Pick<Storage, "getItem" | "setItem">;
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function loadDictationHistory(storage?: StorageLike): DictationAttempt[] {
  try {
    const target = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
    if (!target) return [];
    const raw = target.getItem(DICTATION_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is DictationAttempt => {
      if (!isRecord(value)) return false;
      return typeof value["id"] === "string" && typeof value["title"] === "string" &&
        typeof value["sourceText"] === "string" && typeof value["answerText"] === "string" &&
        typeof value["createdAt"] === "string";
    }).map((value) => ({
      id: value.id,
      title: value.title,
      sourceText: value.sourceText,
      answerText: value.answerText,
      accuracy: Math.max(0, Math.min(100, Number(value.accuracy) || 0)),
      correct: Math.max(0, Number(value.correct) || 0),
      missing: Math.max(0, Number(value.missing) || 0),
      extra: Math.max(0, Number(value.extra) || 0),
      substitutions: Math.max(0, Number(value.substitutions) || 0),
      createdAt: value.createdAt,
    })).slice(0, 100);
  } catch {
    return [];
  }
}

export function saveDictationHistory(entries: DictationAttempt[], storage: StorageLike = localStorage): void {
  storage.setItem(DICTATION_HISTORY_KEY, JSON.stringify(entries.slice(0, 100)));
}

export function upsertDictationAttempt(entries: DictationAttempt[], attempt: DictationAttempt): DictationAttempt[] {
  return [attempt, ...entries.filter((entry) => entry.id !== attempt.id)]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 100);
}

export function removeDictationAttempt(entries: DictationAttempt[], id: string): DictationAttempt[] {
  return entries.filter((entry) => entry.id !== id);
}
