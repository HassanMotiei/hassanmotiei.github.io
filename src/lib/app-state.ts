import { useSyncExternalStore } from "react";

/**
 * Shared access to the classic app's `englishPassportAppState` record
 * (seen / progress / reviews / recall / favorites / activity / settings).
 * Every write notifies subscribers so React views stay in sync.
 */
export const APP_STATE_KEY = "englishPassportAppState";
export const APP_STATE_VERSION = 6;

type Json = Record<string, unknown>;
export type AppSettings = {
  reviewDailyLimit: number; newCardsDailyLimit: number; learningSteps: string; theme: string; palette: string; contrast: boolean; compact: boolean; motion: boolean;
  recallMode: boolean; fsrsEnabled: boolean; desiredRetention: number; maxInterval: number; [key: string]: unknown;
};
export type ProgressRecord = { attempts: number; correct: number; incorrect: number; lastSeenAt: number | null; lastAnswerAt: number | null; firstSeenAt?: number };
export type RecallRecord = { attempts: number; remembered: number; needsReview: number; lastAt: number | null };
export type ActivityDayRecord = { actions: number; views: number; reviews: number; quizAttempts: number; quizCorrect: number; recallAttempts: number; recallRemembered: number; newCards: number };
export type FullAppState = {
  version: number; seen: Record<string, boolean>; progress: Record<string, ProgressRecord>; reviews: Record<string, Json>;
  recall: Record<string, RecallRecord>; favorites: Record<string, boolean>; activity: { days: Record<string, ActivityDayRecord> }; settings: AppSettings;
  [key: string]: unknown;
};

export const defaultSettings = (): AppSettings => ({
  reviewDailyLimit: 20, newCardsDailyLimit: 10, learningSteps: "1m 10m", theme: "system", palette: "violet", contrast: false, compact: false, motion: true, recallMode: false,
  fsrsEnabled: true, desiredRetention: 0.9, maxInterval: 36500,
});
export const defaultAppState = (): FullAppState => ({
  version: APP_STATE_VERSION, seen: {}, progress: {}, reviews: {}, recall: {}, favorites: {}, activity: { days: {} }, settings: defaultSettings(),
});

const isObj = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version += 1; listeners.forEach((listener) => listener()); };

export function readRawAppState(): Json | null {
  try { const value = JSON.parse(localStorage.getItem(APP_STATE_KEY) || "null"); return isObj(value) ? value : null; } catch { return null; }
}
export function writeRawAppState(state: Json) {
  try { localStorage.setItem(APP_STATE_KEY, JSON.stringify(state)); } catch (error) { console.warn("App state could not be saved", error); }
  emit();
}
export function subscribeAppState(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => { if (!event.key || event.key === APP_STATE_KEY) emit(); };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}
export const getAppStateVersion = () => version;
/** Re-render hook: returns the current normalized state each time the stored record changes. */
export function useAppState(): FullAppState {
  // The server and the first browser render use defaults so the page matches; saved data loads right after.
  const v = useSyncExternalStore(subscribeAppState, getAppStateVersion, () => -1);
  return v === -1 ? defaultAppState() : loadAppState();
}

export function loadAppState(): FullAppState {
  const raw = readRawAppState();
  const base = defaultAppState();
  if (!raw) return base;
  const pick = <T,>(name: string, fallback: T): T => (isObj(raw[name]) ? (raw[name] as T) : fallback);
  const activity = isObj(raw["activity"]) ? (raw["activity"] as Json) : {};
  return {
    ...raw,
    version: Number(raw["version"]) || APP_STATE_VERSION,
    seen: pick<Record<string, boolean>>("seen", {}),
    progress: pick<Record<string, ProgressRecord>>("progress", {}),
    reviews: pick<Record<string, Json>>("reviews", {}),
    recall: pick<Record<string, RecallRecord>>("recall", {}),
    favorites: pick<Record<string, boolean>>("favorites", {}),
    activity: { days: isObj(activity["days"]) ? (activity["days"] as Record<string, ActivityDayRecord>) : {} },
    settings: { ...base.settings, ...pick<Json>("settings", {}) } as AppSettings,
  };
}
export function mutateAppState(mutator: (state: FullAppState) => void) {
  const state = loadAppState();
  mutator(state);
  writeRawAppState(state);
}

export const localDayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function recordActivity(state: FullAppState, kind: keyof ActivityDayRecord | "", amount = 1) {
  const day = localDayKey();
  const current: ActivityDayRecord = state.activity.days[day] || { actions: 0, views: 0, reviews: 0, quizAttempts: 0, quizCorrect: 0, recallAttempts: 0, recallRemembered: 0, newCards: 0 };
  current.actions += amount;
  if (kind && kind in current) current[kind] += amount;
  state.activity.days[day] = current;
}

export function recordSeen(key: string) {
  mutateAppState((state) => {
    const wasNew = !state.seen[key];
    state.seen[key] = true;
    const progress = state.progress[key] || { attempts: 0, correct: 0, incorrect: 0, lastSeenAt: null, lastAnswerAt: null };
    progress.lastSeenAt = Date.now();
    if (wasNew && !progress.firstSeenAt) { progress.firstSeenAt = Date.now(); recordActivity(state, "newCards"); }
    state.progress[key] = progress;
    recordActivity(state, "views");
  });
}
export function recordQuizAnswer(key: string, correct: boolean) {
  mutateAppState((state) => {
    const progress = state.progress[key] || { attempts: 0, correct: 0, incorrect: 0, lastSeenAt: null, lastAnswerAt: null };
    progress.attempts += 1;
    if (correct) progress.correct += 1; else progress.incorrect += 1;
    progress.lastAnswerAt = Date.now();
    state.progress[key] = progress;
    recordActivity(state, "quizAttempts");
    if (correct) recordActivity(state, "quizCorrect");
  });
}
export const getRecall = (state: FullAppState, key: string): RecallRecord => ({ ...(state.recall[key] ?? { attempts: 0, remembered: 0, needsReview: 0, lastAt: null }) });
export const recallAccuracy = (state: FullAppState, key: string) => { const r = getRecall(state, key); return r.attempts ? Math.round((r.remembered / r.attempts) * 100) : null; };
export function recordRecall(key: string, remembered: boolean) {
  mutateAppState((state) => {
    const record = getRecall(state, key);
    record.attempts += 1;
    if (remembered) record.remembered += 1; else record.needsReview += 1;
    record.lastAt = Date.now();
    state.recall[key] = record;
    recordActivity(state, "recallAttempts");
    if (remembered) recordActivity(state, "recallRemembered");
  });
}
export const isFavorite = (state: FullAppState, key: string) => !!state.favorites[key];
export function toggleFavorite(key: string) {
  mutateAppState((state) => { if (state.favorites[key]) delete state.favorites[key]; else state.favorites[key] = true; });
}
export function setSetting<K extends keyof AppSettings>(name: K, value: AppSettings[K]) {
  mutateAppState((state) => { state.settings[name] = value; });
}

export function getStoredReviewOf(state: FullAppState, key: string) {
  const raw = state.reviews[key] || {};
  return { reps: 0, interval: 0, ease: 2.5, due: 0, lapses: 0, lastRating: null as string | null, lastSeenAt: null as number | null, ...(raw as Json) } as { reps: number; interval: number; ease: number; due: number; lapses: number; lastRating: string | null; lastSeenAt: number | null };
}
export function masteryLabel(review: { reps?: number; interval?: number } | null | undefined) {
  if (!review || !review.reps) return "جدید";
  if (review.reps >= 3 && (review.interval || 0) >= 7) return "مسلط";
  return "در حال یادگیری";
}
export function formatDueTime(timestamp: number | null | undefined) {
  if (!timestamp) return "آماده مرور";
  const delta = Math.max(0, timestamp - Date.now());
  if (delta < 60_000) return "کمتر از ۱ دقیقه";
  if (delta < 3_600_000) return `${Math.max(1, Math.round(delta / 60_000))} دقیقه دیگر`;
  if (delta < 86_400_000) return `${Math.max(1, Math.round(delta / 3_600_000))} ساعت دیگر`;
  const days = Math.max(1, Math.round(delta / 86_400_000));
  return days === 1 ? "فردا" : `${days} روز دیگر`;
}
export function reviewStateKind(state: FullAppState, key: string): "new" | "learning" | "learning-due" | "review-due" | "review" {
  const review = getStoredReviewOf(state, key);
  const now = Date.now();
  if (!state.seen[key] && !review.reps) return "new";
  if (review.reps === 0 && review.due && review.due > now) return "learning";
  if (review.reps === 0 && review.due && review.due <= now) return "learning-due";
  if (review.due && review.due <= now) return "review-due";
  if (review.due) return "review";
  return "new";
}
export function isDifficult(state: FullAppState, key: string) {
  const p = state.progress[key] || ({} as Partial<ProgressRecord>);
  const r = getStoredReviewOf(state, key); const rc = getRecall(state, key);
  const attempts = p.attempts || 0, incorrect = p.incorrect || 0, correct = p.correct || 0;
  const recallFailed = Math.max(0, (rc.attempts || 0) - (rc.remembered || 0));
  return incorrect >= 2 || (attempts >= 2 && incorrect > correct) || (r.lapses || 0) >= 2 || recallFailed >= 2;
}
export function dailyReviewUsed(state: FullAppState) { return state.activity.days[localDayKey()]?.reviews || 0; }
