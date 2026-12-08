import { dictionaryEntries, finalReview, lessons } from "@/lib/course-data";
import { readRawAppState, writeRawAppState } from "@/lib/app-state";

const DAY_MS = 86_400_000;
const WEIGHTS = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621] as const;
const FACTOR = 19 / 81;

type LegacyReview = {
  reps?: number; interval?: number; ease?: number; due?: number; lapses?: number;
  lastRating?: string | null; lastSeenAt?: number | null; fsrsVersion?: number;
  stability?: number; difficulty?: number; lastReviewAt?: number | null;
  reviewLog?: Array<{ t: number; g: number; dt?: number; step?: number }>;
  learning?: boolean; learningStep?: number; state?: string;
};
type LegacyAppState = {
  reviews?: Record<string, LegacyReview>;
  activity?: { days?: Record<string, { actions?: number; reviews?: number; quizAttempts?: number; [key: string]: unknown }> };
  settings?: { desiredRetention?: number; maxInterval?: number; learningSteps?: string; reviewDailyLimit?: number; fsrsEnabled?: boolean; [key: string]: unknown };
  [key: string]: unknown;
};
export type LegacyReviewCard = { key: string; sourceKey?: string; en: string; fa: string; reply?: string; note?: string; review: LegacyReview };
export type LegacySchedule = { again: string; hard: string; good: string; easy: string };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const obj = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const hash = (value: string) => {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};

function buildCardIndex() {
  const result = new Map<string, Omit<LegacyReviewCard, "review">>();
  const addSections = (sid: string, sections: Array<{ name: string; items: Array<{ en: string; fa: string; reply?: string; note?: string }> }>) => {
    const occurrences: Record<string, number> = {};
    sections.forEach((section) => section.items.forEach((item, index) => {
      const digest = hash(String(item.en || "").trim().toLowerCase().replace(/\s+/g, " "));
      const occurrence = occurrences[digest] = (occurrences[digest] || 0) + 1;
      const key = `${sid}::c${digest}${occurrence > 1 ? `~${occurrence}` : ""}`;
      result.set(key, { key, en: item.en, fa: item.fa, ...(item.reply ? { reply: item.reply } : {}), ...(item.note ? { note: item.note } : {}) });
      // The pre-stable-key identity is accepted as a compatibility alias.
      result.set(`${sid}::${section.name}::${index}`, { key, en: item.en, fa: item.fa, ...(item.reply ? { reply: item.reply } : {}), ...(item.note ? { note: item.note } : {}) });
    }));
  };
  lessons.forEach((lesson) => addSections(String(lesson.legacyId), lesson.sections));
  addSections("final", finalReview.sections);
  dictionaryEntries.forEach((entry) => {
    const key = `dict::${entry.word}`;
    const note = [entry.pron ? `Pronunciation: ${entry.pron}` : "", entry.syn ? `Synonyms: ${entry.syn}` : "", entry.ant ? `Antonyms: ${entry.ant}` : "", entry.example].filter(Boolean).join("\n");
    const card = { key, en: entry.word, fa: entry.meaning, ...(note ? { note } : {}) };
    result.set(key, card);
    result.set(`dict::${entry.word.toLowerCase()}`, card);
  });
  return result;
}
const cardIndex = buildCardIndex();

function readAppState(): LegacyAppState {
  const value = readRawAppState();
  return obj(value) ? value as LegacyAppState : { reviews: {}, activity: { days: {} }, settings: {} };
}
function writeAppState(state: LegacyAppState) {
  writeRawAppState(state);
}
function retention(state: LegacyAppState) { return clamp(Number(state.settings?.desiredRetention) || 0.9, 0.7, 0.97); }
function maxInterval(state: LegacyAppState) { return clamp(Number(state.settings?.maxInterval) || 36500, 30, 36500); }
function interval(stability: number, state: LegacyAppState) {
  const value = (Math.max(0.1, stability) / FACTOR) * (Math.pow(retention(state), -2) - 1);
  return clamp(value, 1, maxInterval(state));
}
function retrievability(elapsed: number, stability: number) { return stability > 0 ? Math.pow(1 + FACTOR * Math.max(0, elapsed) / stability, -0.5) : 0; }
function initial(grade: number) {
  return { stability: Math.max(0.1, WEIGHTS[grade - 1] || 1), difficulty: clamp(WEIGHTS[4] - Math.exp(WEIGHTS[5] * (grade - 1)) + 1, 1, 10) };
}
function nextDifficulty(difficulty: number, grade: number) {
  const adjusted = difficulty + (-WEIGHTS[6] * (grade - 3)) * ((10 - difficulty) / 9);
  return clamp(WEIGHTS[7] * (initial(4).difficulty) + (1 - WEIGHTS[7]) * adjusted, 1, 10);
}
function recallStability(difficulty: number, stability: number, retrievabilityValue: number, grade: number) {
  const hard = grade === 2 ? WEIGHTS[15] : 1;
  const easy = grade === 4 ? WEIGHTS[16] : 1;
  return stability * (1 + Math.exp(WEIGHTS[8]) * (11 - difficulty) * Math.pow(Math.max(stability, 0.1), -WEIGHTS[9]) * (Math.exp(WEIGHTS[10] * (1 - retrievabilityValue)) - 1) * hard * easy);
}
function forgetStability(difficulty: number, stability: number, retrievabilityValue: number) {
  return Math.min(stability, WEIGHTS[11] * Math.pow(difficulty, -WEIGHTS[12]) * (Math.pow(stability + 1, WEIGHTS[13]) - 1) * Math.exp(WEIGHTS[14] * (1 - retrievabilityValue)));
}
function shortStability(stability: number, grade: number) {
  let next = stability * Math.exp(WEIGHTS[17] * (grade - 3 + WEIGHTS[18]));
  if (grade >= 3) next = Math.max(next, stability);
  return next;
}
function ensureReview(raw: LegacyReview, now: number): LegacyReview {
  const review = { ...raw };
  if (Number(review.fsrsVersion) === 5 && Number(review.stability) > 0 && Number(review.difficulty) > 0) return review;
  const oldInterval = Math.max(0, Number(review.interval) || 0);
  review.stability = oldInterval > 0 ? oldInterval : 0.1;
  review.difficulty = clamp(10 - ((clamp(Number(review.ease) || 2.5, 1.3, 3) - 1.3) / (3 - 1.3)) * 9, 1, 10);
  review.lastReviewAt = review.lastReviewAt || review.lastSeenAt || ((review.due && oldInterval) ? review.due - oldInterval * DAY_MS : now);
  review.fsrsVersion = 5;
  review.reviewLog = Array.isArray(review.reviewLog) ? review.reviewLog : [];
  return review;
}
function parseSteps(raw: string | undefined) {
  const result: number[] = [];
  String(raw || "1m 10m").trim().split(/[\s,]+/).forEach((token) => {
    const match = token.match(/^(\d+(?:\.\d+)?)(s|m|h|d)?$/i);
    if (!match) return;
    const value = Number(match[1]); const unit = (match[2] || "m").toLowerCase();
    result.push(Math.max(0.5, unit === "s" ? value / 60 : unit === "h" ? value * 60 : unit === "d" ? value * 1440 : value));
  });
  return result.length ? result.slice(0, 6) : [1, 10];
}
function dueLabel(due: number, now: number) {
  const minutes = Math.max(1, Math.round((due - now) / 60_000));
  if (minutes < 60) return `${minutes} دقیقه`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} ساعت`;
  const days = Math.max(1, Math.round(minutes / 1440));
  return `${days} روز`;
}

export function getLegacyDueCards(): LegacyReviewCard[] {
  const state = readAppState(); const reviews = obj(state.reviews) ? state.reviews as Record<string, LegacyReview> : {};
  const now = Date.now();
  const cards: LegacyReviewCard[] = [];
  const limit = clamp(Number(state.settings?.reviewDailyLimit) || 20, 5, 50);
  for (const [storedKey, rawReview] of Object.entries(reviews)) {
    const card = cardIndex.get(storedKey);
    if (!card || !rawReview || typeof rawReview !== "object") continue;
    const due = Number(rawReview.due) || 0;
    const learning = rawReview.learning === true || rawReview.state === "learning" || rawReview.state === "relearning";
    const isNew = rawReview.state === "new";
    if (due > now || (!learning && !isNew && Number(rawReview.reps) <= 0)) continue;
    cards.push({ ...card, key: card.key, sourceKey: storedKey, review: rawReview });
  }
  cards.sort((a, b) => (Number(a.review.due) || 0) - (Number(b.review.due) || 0));
  const unique: LegacyReviewCard[] = []; const seen = new Set<string>();
  for (const card of cards) { if (seen.has(card.key)) continue; seen.add(card.key); unique.push(card); }
  return unique.slice(0, limit);
}

export function getLegacyReviewStats() {
  const state = readAppState(); const reviews = obj(state.reviews) ? Object.values(state.reviews as Record<string, LegacyReview>) : [];
  // Preserve the original index.html definition: every FSRS-5 record counts
  // as an FSRS card, even if it is still new and has no review log yet.
  const active = reviews.filter((review) => Number(review.fsrsVersion) === 5 || Number(review.reps) > 0).length;
  const reviewCount = reviews.reduce((sum, review) => sum + (Array.isArray(review.reviewLog) ? review.reviewLog.length : 0), 0);
  return { active, reviewCount, retention: Math.round(retention(state) * 100), fsrsEnabled: state.settings?.fsrsEnabled !== false, learningSteps: String(state.settings?.learningSteps || "1m 10m"), dailyLimit: clamp(Number(state.settings?.reviewDailyLimit) || 20, 5, 50) };
}

/** Read-only integrity summary for review data after backup restore. */
export function getLegacyReviewDiagnostics() {
  const state = readAppState();
  const reviews = obj(state.reviews) ? state.reviews as Record<string, LegacyReview> : {};
  let mapped = 0, unmatched = 0, malformed = 0, due = 0, learning = 0, newCards = 0;
  const canonical = new Set<string>();
  const now = Date.now();
  for (const [key, raw] of Object.entries(reviews)) {
    const card = cardIndex.get(key);
    if (!card) { unmatched++; continue; }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) { malformed++; continue; }
    mapped++; canonical.add(card.key);
    if (Number(raw.due) > 0 && Number(raw.due) <= now) due++;
    if (raw.learning === true || raw.state === "learning" || raw.state === "relearning") learning++;
    if (raw.state === "new" || (!Number(raw.reps) && !Number(raw.due) && !raw.learning)) newCards++;
  }
  return { total: Object.keys(reviews).length, mapped, uniqueCards: canonical.size, unmatched, malformed, due, learning, newCards };
}

export function getLegacySchedule(card: LegacyReviewCard): LegacySchedule {
  const state = readAppState(); const now = Date.now(); const raw = card.review;
  const review = ensureReview(raw, now);
  const learning = raw.learning === true || raw.state === "learning" || raw.state === "relearning" || raw.state === "new" || (Number(raw.reps) === 0 && !(Number(raw.stability) > 0 && raw.lastReviewAt));
  if (learning) {
    const steps = parseSteps(state.settings?.learningSteps);
    const index = clamp(Number(raw.learningStep) || 0, 0, steps.length - 1);
    const next = steps[Math.min(index + 1, steps.length - 1)]!;
    const easyDays = interval(initial(4).stability, state);
    return { again: dueLabel(now + steps[0]! * 60_000, now), hard: dueLabel(now + ((steps[index]! + next) / 2) * 60_000, now), good: index < steps.length - 1 ? dueLabel(now + next * 60_000, now) : dueLabel(now + easyDays * DAY_MS, now), easy: dueLabel(now + easyDays * DAY_MS, now) };
  }
  if (!review.stability || Number(review.reps) === 0) return { again: "۱ دقیقه", hard: "۶ دقیقه", good: "۱۰ دقیقه", easy: dueLabel(now + interval(initial(4).stability, state) * DAY_MS, now) };
  const elapsed = review.lastReviewAt ? Math.max(0, (now - review.lastReviewAt) / DAY_MS) : Math.max(0, Number(review.interval) || 1);
  const retrievabilityValue = retrievability(elapsed, Number(review.stability));
  const schedule = (grade: number, multiplier = 1) => {
    const stability = elapsed < 1 ? shortStability(Number(review.stability), grade) : recallStability(Number(review.difficulty), Number(review.stability), retrievabilityValue, grade);
    return dueLabel(now + interval(Math.max(0.1, stability), state) * multiplier * DAY_MS, now);
  };
  return { again: "۱۰ دقیقه", hard: schedule(2), good: schedule(3), easy: schedule(4) };
}

let lastReviewActionKey = "";
let lastReviewActionAt = 0;
export function rateLegacyCard(card: LegacyReviewCard, rating: "again" | "hard" | "good" | "easy") {
  const now = Date.now();
  const actionKey = `${card.key}|${rating}`;
  // Match the original index.html guard against accidental double taps.
  if (lastReviewActionKey === actionKey && now - lastReviewActionAt < 700) return;
  lastReviewActionKey = actionKey; lastReviewActionAt = now;
  const state = readAppState();
  state.reviews = state.reviews || {};
  state.settings = state.settings || {};
  const grade = { again: 1, hard: 2, good: 3, easy: 4 }[rating];
  const reviews = state.reviews as Record<string, LegacyReview>;
  const raw = reviews[card.key] || card.review;
  const review = ensureReview(raw, now);
  const previousReviewAt = review.lastReviewAt;
  const isNewCard = !raw.lastReviewAt && !(Number(raw.reps) > 0) && !(Number(raw.stability) > 0);
  const learning = raw.learning === true || raw.state === "learning" || raw.state === "relearning" || raw.state === "new" || (Number(raw.reps) === 0 && !(Number(raw.stability) > 0 && raw.lastReviewAt));
  if (learning) {
    const steps = parseSteps(state.settings.learningSteps as string | undefined);
    const index = clamp(Number(review.learningStep) || 0, 0, steps.length - 1);
    if (rating === "again") {
      review.learning = true; review.learningStep = 0; review.state = Number(review.lapses) > 0 ? "relearning" : "learning"; review.reps = 0; review.interval = 0; review.due = now + steps[0]! * 60_000;
    } else if (rating === "hard") {
      review.learning = true; review.learningStep = index; review.state = Number(review.lapses) > 0 ? "relearning" : "learning"; review.reps = 0; review.interval = 0; review.due = now + ((steps[index]! + steps[Math.min(index + 1, steps.length - 1)]!) / 2) * 60_000;
    } else if (rating === "good" && index < steps.length - 1) {
      review.learning = true; review.learningStep = index + 1; review.state = Number(review.lapses) > 0 ? "relearning" : "learning"; review.reps = 0; review.interval = 0; review.due = now + steps[index + 1]! * 60_000;
    } else {
      if (raw.state === "new" || !(Number(review.stability) > 0 && review.lastReviewAt)) { const seeded = initial(grade); review.stability = seeded.stability; review.difficulty = seeded.difficulty; }
      review.learning = false; review.learningStep = 0; review.state = "review"; review.reps = Math.max(1, Number(review.reps) || 0); review.interval = interval(Number(review.stability), state); review.due = now + Number(review.interval) * DAY_MS;
    }
  } else {
    const elapsed = review.lastReviewAt ? Math.max(0, (now - review.lastReviewAt) / DAY_MS) : Math.max(0, Number(review.interval) || 1);
    const retrievabilityValue = retrievability(elapsed, Number(review.stability));
    if (grade === 1) {
      review.lapses = (Number(review.lapses) || 0) + 1;
      review.stability = clamp(forgetStability(Number(review.difficulty), Number(review.stability), retrievabilityValue), 0.1, maxInterval(state));
      review.difficulty = nextDifficulty(Number(review.difficulty), 1);
      review.learning = true; review.learningStep = 0; review.state = "relearning"; review.reps = 0; review.interval = 0; review.due = now + 10 * 60_000;
    } else {
      const nextStability = elapsed < 1 ? shortStability(Number(review.stability), grade) : recallStability(Number(review.difficulty), Number(review.stability), retrievabilityValue, grade);
      review.difficulty = nextDifficulty(Number(review.difficulty), grade);
      review.stability = clamp(nextStability, 0.1, maxInterval(state));
      review.learning = false; review.learningStep = 0; review.state = "review"; review.reps = (Number(review.reps) || 0) + 1; review.interval = interval(Number(review.stability), state); review.due = now + Number(review.interval) * DAY_MS;
    }
  }
  review.lastReviewAt = now; review.lastSeenAt = now; review.lastRating = rating; review.fsrsVersion = 5;
  review.reviewLog = Array.isArray(review.reviewLog) ? review.reviewLog : [];
  review.reviewLog.push({ t: now, g: grade, dt: previousReviewAt ? Math.max(0, (now - previousReviewAt) / DAY_MS) : 0, step: Number(review.learningStep) || 0 });
  review.reviewLog = review.reviewLog.slice(-200);
  reviews[card.key] = review;
  if (card.sourceKey && card.sourceKey !== card.key) delete reviews[card.sourceKey];
  const date = new Date(); const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const activity = state.activity || {};
  const days = activity.days || {};
  const current: { actions?: number; reviews?: number; newCards?: number; quizAttempts?: number; [key: string]: unknown } = days[day] || {};
  days[day] = { ...current, reviews: (Number(current.reviews) || 0) + 1, newCards: (Number(current.newCards) || 0) + (isNewCard ? 1 : 0) };
  state.activity = { ...activity, days };
  writeAppState(state);
}

export function updateLegacyReviewSettings(settings: { desiredRetention?: number; learningSteps?: string; reviewDailyLimit?: number; newCardsDailyLimit?: number }) {
  const state = readAppState(); state.settings = state.settings || {};
  if (settings.desiredRetention !== undefined) state.settings.desiredRetention = clamp(settings.desiredRetention, 0.7, 0.97);
  if (settings.learningSteps !== undefined) state.settings.learningSteps = settings.learningSteps.slice(0, 80);
  if (settings.reviewDailyLimit !== undefined) state.settings.reviewDailyLimit = clamp(Math.round(settings.reviewDailyLimit), 5, 50);
  if (settings.newCardsDailyLimit !== undefined) state.settings["newCardsDailyLimit"] = clamp(Math.round(settings.newCardsDailyLimit), 0, 50);
  writeAppState(state);
}

/** Stable card key (same one the classic app stores reviews under) for a lesson card. */
export function getCardKey(sid: string | number, sectionName: string, index: number): string {
  const direct = cardIndex.get(`${sid}::${sectionName}::${index}`);
  return direct ? direct.key : `${sid}::${sectionName}::${index}`;
}

/** Build a review card (+ its stored review record) for any stable/legacy key. */
export function getReviewCard(key: string): LegacyReviewCard | null {
  const base = cardIndex.get(key);
  if (!base) return null;
  const reviews = (readAppState().reviews || {}) as Record<string, LegacyReview>;
  const review = reviews[base.key] || reviews[key] || { reps: 0, interval: 0, ease: 2.5, due: 0, lapses: 0, state: "new", stability: 0, difficulty: 5 };
  const sourceKey = reviews[base.key] ? base.key : (reviews[key] ? key : undefined);
  return { ...base, key: base.key, ...(sourceKey ? { sourceKey } : {}), review };
}

export function getStoredReview(key: string): LegacyReview {
  const reviews = (readAppState().reviews || {}) as Record<string, LegacyReview>;
  return { reps: 0, interval: 0, ease: 2.5, due: 0, lapses: 0, lastRating: null, lastSeenAt: null, ...(reviews[key] || {}) };
}
export type { LegacyReview };

/** Every lesson / final-review card as a review card (with stored review record), keyed by stable key. */
export function getAllReviewCards(): LegacyReviewCard[] {
  // Read and parse the complete app state once. Re-reading it for every card
  // turns a large imported backup into thousands of repeated megabyte parses.
  const rawState = readAppState();
  const reviews = obj(rawState.reviews) ? rawState.reviews as Record<string, LegacyReview> : {};
  const seen = new Set<string>(); const out: LegacyReviewCard[] = [];
  for (const base of cardIndex.values()) {
    if (seen.has(base.key)) continue;
    seen.add(base.key);
    const review = reviews[base.key] || { reps: 0, interval: 0, ease: 2.5, due: 0, lapses: 0, state: "new", stability: 0, difficulty: 5 };
    out.push({ ...base, key: base.key, review });
  }
  return out;
}
