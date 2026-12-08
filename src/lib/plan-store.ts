import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeDayNotes, type PlanDayNote } from "@/lib/plan-notes";
export { planDayId } from "@/lib/plan-notes";

// Keep roadmap progress/state independent from the large day-by-day JSON so the
// dashboard and workspace features do not download all 720 days on first load.
export type PlanDay = { day: number; title: string; phaseTitle: string; weekTitle: string; phaseGoal: string; tasks: string[]; output: string; date?: string; level?: string; estimatedMinutes?: number; grammarFocus?: string };
export type Phase = { name: string; start: number; end: number };
export type Checkpoint = { day: number; title: string; focus: string };
export type Metric = { key: "listening" | "speaking" | "naturalness" | "ielts"; label: string; color: string };
export type Prompt = { en: string; fa: string; starter: string };
export type PlanResource = { name: string; url: string; phases: string; use: string };
export type DailyRoutineItem = { name: string; share: number; detail: string };
export type LevelRoadmapItem = { range: string; level: string; goal: string };

export const TOTAL_DAYS = 720;
export const DEFAULT_PLAN_START_DATE = "2026-11-05";
export const POMODORO = { focus: 25 * 60, shortBreak: 5 * 60, longBreak: 20 * 60 } as const;
export const PLAN_KEY = "englishPassportProgress.v1";

export type PlanState = {
  version: 4; completed: number[]; metrics: Record<string, Partial<Record<Metric["key"], number>>>;
  tasks: Record<string, Record<string, boolean>>; notes: Record<string, string>; doneAt: Record<string, string>;
  dayNotes: PlanDayNote[]; dayContent: Record<string, string>;
  dayEdits: Record<string, unknown>; journal: Record<string, unknown>; tools: Record<string, unknown>;
  startDate: string | null; updatedAt: string;
};
export const freshPlan = (): PlanState => ({ version: 4, completed: [], metrics: {}, tasks: {}, notes: {}, doneAt: {}, dayNotes: [], dayContent: {}, dayEdits: {}, journal: {}, tools: {}, startDate: null, updatedAt: new Date().toISOString() });

const obj = (x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

/** Same rules as the classic app: completed days must be a continuous run starting at day 1. */
export function normalizePlan(raw: unknown): PlanState {
  const p = obj(raw) as Partial<PlanState>;
  const set = new Set((Array.isArray(p.completed) ? p.completed : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= TOTAL_DAYS));
  const completed: number[] = [];
  for (let d = 1; d <= TOTAL_DAYS && set.has(d); d++) completed.push(d);
  const rawTasks = obj(p.tasks); const tasks: PlanState["tasks"] = {};
  Object.entries(rawTasks).forEach(([day, value]) => {
    if (Array.isArray(value)) tasks[day] = Object.fromEntries(value.map((entry) => { const key = String(entry); return [key === "o" ? "output" : key, true]; }));
    else if (value && typeof value === "object" && !Array.isArray(value)) tasks[day] = Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, checked]) => [key === "o" ? "output" : key, checked === true || checked === 1 || checked === "true"]));
  });
  const rawNotes = obj(p.notes); const rawJournal = obj(p.journal); const notes: Record<string, string> = Object.fromEntries(Object.entries(rawNotes).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  Object.entries(rawJournal).forEach(([key, value]) => { if (/^\d+$/.test(key) && typeof value === "string" && notes[key] === undefined) notes[key] = value; });
  const dayNotes = normalizeDayNotes(p.dayNotes, notes, rawJournal, p.updatedAt, TOTAL_DAYS);
  const doneAt = Object.fromEntries(Object.entries(obj(p.doneAt)).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  return { ...freshPlan(), ...p, version: 4, completed, metrics: obj(p.metrics) as PlanState["metrics"], tasks, notes, dayNotes, dayContent: Object.fromEntries(Object.entries(obj(p.dayContent)).filter((entry): entry is [string, string] => typeof entry[1] === "string")), doneAt, dayEdits: obj(p.dayEdits), journal: rawJournal, tools: obj(p.tools), startDate: /^\d{4}-\d{2}-\d{2}$/.test(String(p.startDate ?? "")) ? (p.startDate as string) : null };
}
export const promptLevelForDay = (day: number): "beginner" | "intermediate" | "advanced" => day <= 180 ? "beginner" : day <= 360 ? "intermediate" : "advanced";
export const isUnlocked = (s: PlanState, day: number) => day === 1 || s.completed.includes(day - 1);
export const nextDay = (s: PlanState) => Math.min(TOTAL_DAYS + 1, s.completed.length + 1);
export const dayLabel = (d: PlanDay) => d.title.replace(/^Day\s*\d+\s*[—-]\s*/i, "");

export function usePlan() {
  const [state, setState] = useState<PlanState>(freshPlan);
  const stateRef = useRef(state);
  const readyRef = useRef(false);
  const [saveError, setSaveError] = useState("");
  useEffect(() => {
    try {
      const loaded = normalizePlan(JSON.parse(localStorage.getItem(PLAN_KEY) || "null"));
      stateRef.current = loaded;
      setState(loaded);
    } catch { /* keep fresh */ }
    readyRef.current = true;
  }, []);
  const update = useCallback((fn: (s: PlanState) => PlanState): boolean => {
    if (!readyRef.current) {
      try {
        const loaded = normalizePlan(JSON.parse(localStorage.getItem(PLAN_KEY) || "null"));
        stateRef.current = loaded;
        setState(loaded);
      } catch { /* keep the in-memory defaults */ }
      readyRef.current = true;
    }
    const next = { ...fn(stateRef.current), updatedAt: new Date().toISOString() };
    try {
      localStorage.setItem(PLAN_KEY, JSON.stringify(next));
      stateRef.current = next;
      setState(next);
      setSaveError("");
      return true;
    } catch (error) {
      const detail = error instanceof Error ? error.message : "فضای ذخیره‌سازی در دسترس نیست.";
      setSaveError(`ذخیره اطلاعات نقشه راه ناموفق بود: ${detail}. فضای مرورگر را بررسی کن و از اطلاعاتت بکاپ بگیر.`);
      return false;
    }
  }, []);
  return { state, update, saveError };
}

export type LinkKind = "video" | "article" | "podcast" | "book" | "tool" | "other";
export const LINK_KINDS: Record<LinkKind, string> = { video: "ویدیو", article: "مقاله", podcast: "پادکست", book: "کتاب/PDF", tool: "ابزار/تمرین", other: "سایر" };
export type DayLink = { id: string; day: number; url: string; title: string; note: string; createdAt: string; kind?: LinkKind; updatedAt?: string };
/** Best-guess resource type from the address; the user can change it. */
export function guessLinkKind(href: string): LinkKind {
  let host = "", path = "";
  try { const u = new URL(href); host = u.hostname.replace(/^www\./, "").toLowerCase(); path = u.pathname.toLowerCase(); } catch { return "other"; }
  if (/(^|\.)(youtube\.com|youtu\.be|vimeo\.com|aparat\.com|ted\.com)$/.test(host)) return "video";
  if (/(spotify\.com|podcasts\.apple\.com|soundcloud\.com|anchor\.fm|castbox\.fm)/.test(host)) return "podcast";
  if (/\.(pdf|epub)$/.test(path) || /(archive\.org|goodreads\.com|amazon\.)/.test(host)) return "book";
  if (/(medium\.com|wikipedia\.org|britannica\.com|bbc\.co|cambridge\.org|dictionary|blog)/.test(host)) return "article";
  if (/(quizlet|anki|duolingo|forvo|youglish|grammarly|chat\.openai|claude\.ai|deepl|translate\.google|ielts)/.test(host)) return "tool";
  return "other";
}
export const allLinks = (s: PlanState): DayLink[] => ((Array.isArray(s.tools["links"]) ? s.tools["links"] : []) as DayLink[]).filter((l) => l && typeof l.url === "string" && Number.isInteger(l.day) && l.day >= 1 && l.day <= TOTAL_DAYS);
/** Accepts "example.com/x" or full http(s) URLs; returns null for anything that is not a web link. */
export function normalizeLinkUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".") && url.hostname !== "localhost") return null;
    return url.href;
  } catch { return null; }
}
export const dayLinks = (s: PlanState, day: number): DayLink[] => ((Array.isArray(s.tools["links"]) ? s.tools["links"] : []) as DayLink[]).filter((l) => l && l.day === day);
