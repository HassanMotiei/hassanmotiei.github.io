/**
 * Single Leitner box store shared by the Leitner page, the global quick-add button
 * and every "add to Leitner" shortcut. Uses the classic keys so the classic app stays in sync.
 * Every write fires LEITNER_EVENT so open pages refresh immediately.
 */
export const LEITNER_KEY = "englishPassportLeitnerBox_v1";
export const LEITNER_FOLDERS_KEY = "englishPassportLeitnerFolders_v1";
export const LEITNER_SETTINGS_KEY = "englishPassportLeitnerSettings_v1";
export const LEITNER_EVENT = "english-passport-leitner";
export const DEFAULT_LEITNER_INTERVALS = [0, 1, 3, 7, 14, 30, 60];

export type LeitnerType = "word" | "phrase" | "sentence";
export const LEITNER_TYPE_LABELS: Record<LeitnerType, string> = { word: "لغت", phrase: "عبارت", sentence: "جمله" };
export type LeitnerCard = {
  id: string; word: string; meaning?: string; pron?: string; type?: string; source?: string; note?: string; example?: string;
  folderId: string; box?: number; due?: number; reviews?: number; createdAt?: number; lastReview?: number;
};
export type LeitnerFolder = { id: string; name: string; createdAt: number };
export type LeitnerSettings = { dailyNewLimit: number; dailyReviewLimit: number; intervals: number[] };
export type LeitnerDraft = { word: string; meaning: string; pron: string; type: string; source: string; note: string; example: string; folderId: string };

export const GENERAL_FOLDER: LeitnerFolder = { id: "general", name: "عمومی", createdAt: 0 };
export const emptyLeitnerDraft = (folderId = "general"): LeitnerDraft => ({ word: "", meaning: "", pron: "", type: "word", source: "", note: "", example: "", folderId });
export const defaultLeitnerSettings = (): LeitnerSettings => ({ dailyNewLimit: 20, dailyReviewLimit: 50, intervals: [...DEFAULT_LEITNER_INTERVALS] });

const uid = (p: string) => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
function readArray<T>(key: string): T[] {
  try { const v = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(v) ? v.filter(Boolean) : []; } catch { return []; }
}
const sameWord = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function readLeitnerCards(): LeitnerCard[] {
  return readArray<LeitnerCard>(LEITNER_KEY).filter((c) => typeof c.word === "string").map((c) => ({ ...c, folderId: c.folderId || "general" }));
}
export function readLeitnerFolders(): LeitnerFolder[] {
  const list = readArray<LeitnerFolder>(LEITNER_FOLDERS_KEY).filter((f) => typeof f.id === "string" && typeof f.name === "string");
  return list.length ? list : [GENERAL_FOLDER];
}
export function readLeitnerSettings(): LeitnerSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(LEITNER_SETTINGS_KEY) || "null");
    if (!raw || typeof raw !== "object") return defaultLeitnerSettings();
    return {
      dailyNewLimit: Math.max(1, Math.min(100, Number(raw.dailyNewLimit) || 20)),
      dailyReviewLimit: Math.max(1, Math.min(200, Number(raw.dailyReviewLimit) || 50)),
      intervals: Array.isArray(raw.intervals) && raw.intervals.length === 7 ? raw.intervals.map((n: unknown) => Math.max(0, Number(n) || 0)) : [...DEFAULT_LEITNER_INTERVALS],
    };
  } catch { return defaultLeitnerSettings(); }
}
export function writeLeitnerSettings(next: LeitnerSettings) {
  try { localStorage.setItem(LEITNER_SETTINGS_KEY, JSON.stringify(next)); } catch { /* storage full */ }
}

/** Saves cards (and folders when given). Returns false when the browser refused to store them. */
export function writeLeitner(cards: LeitnerCard[], folders?: LeitnerFolder[]): boolean {
  try {
    localStorage.setItem(LEITNER_KEY, JSON.stringify(cards));
    if (folders) localStorage.setItem(LEITNER_FOLDERS_KEY, JSON.stringify(folders));
    else if (!localStorage.getItem(LEITNER_FOLDERS_KEY)) localStorage.setItem(LEITNER_FOLDERS_KEY, JSON.stringify(readLeitnerFolders()));
  } catch (error) { console.warn("Leitner save failed", error); return false; }
  window.dispatchEvent(new CustomEvent(LEITNER_EVENT));
  return true;
}
export function subscribeLeitner(listener: () => void) {
  const onStorage = (event: StorageEvent) => { if (!event.key || event.key.startsWith("englishPassportLeitner")) listener(); };
  window.addEventListener(LEITNER_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => { window.removeEventListener(LEITNER_EVENT, listener); window.removeEventListener("storage", onStorage); };
}

export const leitnerNewToday = (cards: LeitnerCard[], now = new Date()) => cards.filter((c) => c.createdAt && new Date(c.createdAt).toDateString() === now.toDateString()).length;
export const leitnerFolderNames = () => readLeitnerFolders().map((f) => f.name);
export const isInLeitner = (word: string) => readLeitnerCards().some((c) => sameWord(c.word, word));

/** Creates a folder (or returns the existing one with the same name). */
export function addLeitnerFolder(name: string): LeitnerFolder | null {
  const clean = name.trim(); if (!clean) return null;
  const folders = readLeitnerFolders();
  const existing = folders.find((f) => sameWord(f.name, clean)); if (existing) return existing;
  const folder = { id: uid("lf"), name: clean, createdAt: Date.now() };
  return writeLeitner(readLeitnerCards(), [...folders, folder]) ? folder : null;
}

export type CreateResult = { ok: true; card: LeitnerCard } | { ok: false; reason: "empty" | "duplicate" | "limit" | "storage"; limit?: number };
/** The one add path used by the quick-add window and the Leitner page form. */
export function createLeitnerCard(draft: LeitnerDraft): CreateResult {
  const word = draft.word.trim();
  if (!word) return { ok: false, reason: "empty" };
  const cards = readLeitnerCards();
  if (cards.some((c) => sameWord(c.word, word))) return { ok: false, reason: "duplicate" };
  const settings = readLeitnerSettings();
  if (leitnerNewToday(cards) >= settings.dailyNewLimit) return { ok: false, reason: "limit", limit: settings.dailyNewLimit };
  const folders = readLeitnerFolders();
  const folderId = folders.some((f) => f.id === draft.folderId) ? draft.folderId : folders[0]!.id;
  const card: LeitnerCard = {
    id: uid("lb"), word, meaning: draft.meaning.trim(), pron: draft.pron.trim(), type: draft.type || "word", source: draft.source.trim(),
    note: draft.note.trim(), example: draft.example.trim(), folderId, box: 1, due: Date.now(), reviews: 0, createdAt: Date.now(),
  };
  return writeLeitner([card, ...cards]) ? { ok: true, card } : { ok: false, reason: "storage" };
}
export function createErrorText(result: Exclude<CreateResult, { ok: true }>) {
  if (result.reason === "empty") return "لطفاً لغت، عبارت یا جمله انگلیسی را وارد کن.";
  if (result.reason === "duplicate") return "این مورد قبلاً در جعبه لایتنر ذخیره شده است.";
  if (result.reason === "limit") return `سقف ${result.limit} کارت جدید امروز تکمیل شده است. می‌توانی آن را در صفحه لایتنر تغییر دهی.`;
  return "ذخیره انجام نشد؛ احتمالاً حافظه مرورگر پر است. یک پشتیبان بگیر و دوباره امتحان کن.";
}

/** Shortcut used by lesson cards, final review and the roadmap (kept for existing callers). */
export function addToLeitner(card: { en: string; fa: string; reply?: string; note?: string }, opts: { source?: string; folder?: string } = {}) {
  const list = readLeitnerCards();
  if (list.some((c) => sameWord(c.word, card.en))) return false;
  const all = readLeitnerFolders();
  const folder = all.find((f) => f.name === opts.folder) || all[0]!;
  list.unshift({ id: uid("lb"), word: card.en, meaning: card.fa, type: "sentence", source: opts.source || "", note: [card.reply, card.note].filter(Boolean).join("\n"), folderId: folder.id, box: 1, due: Date.now(), reviews: 0, createdAt: Date.now() });
  if (!writeLeitner(list)) throw new Error("storage");
  return true;
}
