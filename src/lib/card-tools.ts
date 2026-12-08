/** Per-card edits and reading position, stored in the classic app's own keys (epCardEdits_v1 / epCardPos_v1). */
export const CARD_EDITS_KEY = "epCardEdits_v1";
export const CARD_POS_KEY = "epCardPos_v1";

export type VocabRow = { word: string; pron: string; fa: string; syn: string; ant: string };
export type CardExample = { en: string; reply?: string; fa?: string };
export type CardEdit = {
  o: string;
  f: Partial<Record<"en" | "fa" | "reply" | "note", string>>;
  v?: VocabRow[]; g?: string; s?: string; x?: CardExample; t?: number;
};
export type CardPositions = { s: Record<string, { ci: number; ii: number; t: number }>; r: Record<string, { p: number; m: number }>; rl?: string };

const isObj = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
function jget<T>(key: string, fallback: T): T {
  try { const value = JSON.parse(localStorage.getItem(key) || "null"); return isObj(value) ? (value as T) : fallback; } catch { return fallback; }
}
function jset(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export const editKey = (sid: string | number, ci: number, ii: number) => `${sid}|${ci}|${ii}`;
export const readCardEdits = () => jget<Record<string, CardEdit>>(CARD_EDITS_KEY, {});
export const writeCardEdits = (edits: Record<string, CardEdit>) => jset(CARD_EDITS_KEY, edits);
export function readPositions(): CardPositions {
  const value = jget<Partial<CardPositions>>(CARD_POS_KEY, {});
  return { ...value, s: isObj(value.s) ? value.s : {}, r: isObj(value.r) ? value.r : {} } as CardPositions;
}
export function saveSessionPosition(sid: string | number, ci: number, ii: number) {
  const positions = readPositions();
  positions.s[String(sid)] = { ci, ii, t: Date.now() };
  jset(CARD_POS_KEY, positions);
}
export function saveReversePosition(lessonId: string, position: number) {
  const positions = readPositions();
  const old = positions.r[lessonId] || { p: 0, m: 0 };
  positions.r[lessonId] = { p: position, m: Math.max(old.m || 0, position) };
  positions.rl = lessonId;
  jset(CARD_POS_KEY, positions);
}

/** FA reply line stored inside a note ("پاسخ: …") – used by the reverse-translation editor. */
const FA_REPLY_RE = /(^|\n)(\s*پاسخ\s*[:：]\s*)(.+)/;
export function getFaReply(note: string | undefined) { const m = String(note || "").match(FA_REPLY_RE); return m ? (m[3] ?? "").trim() : ""; }
export function setFaReply(note: string | undefined, value: string) {
  const text = String(note || "");
  if (FA_REPLY_RE.test(text)) {
    if (value) return text.replace(FA_REPLY_RE, (_m, a: string, b: string) => a + b + value);
    return text.replace(FA_REPLY_RE, "").replace(/^\n+|\n+$/g, "");
  }
  return value ? (text ? `${text}\n` : "") + `پاسخ: ${value}` : text;
}
