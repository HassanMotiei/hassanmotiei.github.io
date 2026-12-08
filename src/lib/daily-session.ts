/**
 * Pure logic for the "10-minute daily review" (no React / browser APIs / alias imports → unit-testable in Node).
 * A session is a flat list of short tasks: Leitner cards, dictation, sentence builder, cloze and one speaking check.
 */
import { shuffleTokens, type Rng } from "./practice-engine.ts";

export const DAILY_REVIEW_KEY = "englishPassportDailyReview_v1";
export const DAY_MS = 86_400_000;

/** The Leitner fields the session needs (structurally compatible with LeitnerCard). */
export type CardLike = { id: string; word: string; meaning?: string; example?: string; box?: number; due?: number };
export type Rating = "again" | "hard" | "good" | "easy";

/** Same scheduling as the Leitner page: again → box 1 in 10 min, hard → half the box interval, good +1 box, easy +2 boxes. */
export function rateLeitnerCard<T extends CardLike & { lastReview?: number; reviews?: number }>(card: T, rating: Rating, intervals: number[], now = Date.now()): T {
  let box = Number(card.box) || 1;
  let due: number;
  if (rating === "again") { box = 1; due = now + 10 * 60_000; }
  else if (rating === "hard") due = now + Math.max(10 * 60_000, Math.round((intervals[box] || 1) * DAY_MS * 0.5));
  else if (rating === "good") { box = Math.min(6, box + 1); due = now + (intervals[box] || 60) * DAY_MS; }
  else { box = Math.min(6, box + 2); due = now + (intervals[box] || 60) * DAY_MS; }
  return { ...card, box, due, lastReview: now, reviews: (card.reviews || 0) + 1 };
}

export type Task =
  | { kind: "card"; card: CardLike }
  | { kind: "dictation" | "builder" | "cloze" | "speak"; sentence: string };

export const TASK_LABELS: Record<Task["kind"], string> = {
  card: "مرور لایتنر", dictation: "دیکته", builder: "جمله‌ساز", cloze: "جای خالی", speak: "بگو و بسنج",
};

export type PlanOptions = {
  cards: CardLike[]; sentences: string[]; now?: number; rng?: Rng;
  /** max Leitner cards (default 8) — pass less when the daily review limit is nearly used up */
  maxCards?: number; dictation?: number; builder?: number; cloze?: number; speak?: boolean;
};

/** Due cards (oldest due first) + sentence tasks that never repeat a sentence while enough sentences exist. */
export function buildDailyPlan(options: PlanOptions): Task[] {
  const now = options.now ?? Date.now(), rng = options.rng ?? Math.random;
  const due = options.cards.filter((card) => !card.due || card.due <= now).sort((a, b) => (a.due || 0) - (b.due || 0)).slice(0, Math.max(0, options.maxCards ?? 8));
  const want = { dictation: options.dictation ?? 2, builder: options.builder ?? 2, cloze: options.cloze ?? 2, speak: options.speak === false ? 0 : 1 };
  const pool = shuffleTokens(options.sentences, rng);
  const take = (n: number): string[] => {
    const out: string[] = [];
    for (let i = 0; i < n && pool.length; i++) out.push(pool.shift()!);
    return out;
  };
  const refill = () => { if (!pool.length) pool.push(...shuffleTokens(options.sentences, rng)); };
  const sentenceTasks = (kind: "dictation" | "builder" | "cloze" | "speak", n: number): Task[] => {
    const tasks: Task[] = [];
    for (let i = 0; i < n && options.sentences.length; i++) { refill(); const [sentence] = take(1); if (sentence) tasks.push({ kind, sentence }); }
    return tasks;
  };
  const builder = sentenceTasks("builder", want.builder), cloze = sentenceTasks("cloze", want.cloze);
  const practice: Task[] = [];
  for (let i = 0; i < Math.max(builder.length, cloze.length); i++) { if (builder[i]) practice.push(builder[i]!); if (cloze[i]) practice.push(cloze[i]!); }
  return [...due.map((card): Task => ({ kind: "card", card })), ...sentenceTasks("dictation", want.dictation), ...practice, ...sentenceTasks("speak", want.speak)];
}

// ---- history & streak -------------------------------------------------------------------------------------------
export type DailyRecord = { sessions: number; seconds: number; tasks: number; firstTry: number; cards: number };
export type DailyHistory = Record<string, DailyRecord>;
export const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function parseHistory(raw: string | null): DailyHistory {
  try {
    const value = JSON.parse(raw || "{}") as Record<string, Partial<DailyRecord>>;
    const out: DailyHistory = {};
    for (const [key, record] of Object.entries(value)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !record || typeof record !== "object") continue;
      const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : 0);
      out[key] = { sessions: n(record.sessions), seconds: n(record.seconds), tasks: n(record.tasks), firstTry: n(record.firstTry), cards: n(record.cards) };
    }
    return out;
  } catch { return {}; }
}

export function addSession(history: DailyHistory, key: string, delta: Partial<DailyRecord>): DailyHistory {
  const current = history[key] ?? { sessions: 0, seconds: 0, tasks: 0, firstTry: 0, cards: 0 };
  return { ...history, [key]: { sessions: current.sessions + (delta.sessions ?? 1), seconds: current.seconds + (delta.seconds ?? 0), tasks: current.tasks + (delta.tasks ?? 0), firstTry: current.firstTry + (delta.firstTry ?? 0), cards: current.cards + (delta.cards ?? 0) } };
}

/** Consecutive practised days ending today — or ending yesterday when today's session has not been done yet. */
export function currentStreak(history: DailyHistory, today = new Date()): number {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  if (!history[dateKey(day)]?.sessions) day.setDate(day.getDate() - 1);
  let streak = 0;
  while (history[dateKey(day)]?.sessions) { streak += 1; day.setDate(day.getDate() - 1); }
  return streak;
}
