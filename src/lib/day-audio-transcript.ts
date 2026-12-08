/**
 * Pure helpers for the "day audio player" (no React, no browser APIs, no alias imports so they can be unit-tested in Node).
 * They turn the day's lesson text into sentence cues, estimate their timing from the audio length, and parse SRT/VTT/JSON timing files.
 */

export type TranscriptMode = "listening" | "english" | "full" | "custom";
export type Cue = { start: number; end: number; text: string; paragraphEnd?: boolean };
export type TranscriptItem = { text: string; paragraphEnd: boolean };

const PERSIAN = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

type JsonObject = Record<string, unknown>;
const asObject = (value: unknown): JsonObject => value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
const asString = (value: unknown) => typeof value === "string" ? value : "";

/** Markdown body and the Listening script of a day, from either an `english_lesson` JSON or plain Markdown. */
export function lessonTexts(source: string): { markdown: string; listeningScript: string } {
  let markdown = source;
  let listeningScript = "";
  try {
    const json = asObject(JSON.parse(source));
    const content = asObject(json.content);
    if (json.type === "english_lesson" && typeof content.markdown === "string") {
      markdown = content.markdown;
      listeningScript = asString(asObject(json.copyTexts).listeningScript);
    }
  } catch { /* plain Markdown */ }
  if (!listeningScript.trim()) listeningScript = extractSection(markdown, /listening script/i);
  return { markdown, listeningScript };
}

/** Text under the first heading matching `pattern`, up to the next heading of the same or a higher level. */
export function extractSection(markdown: string, pattern: RegExp): string {
  const lines = markdown.replace(/\r/g, "").split("\n");
  let level = 0;
  const body: string[] = [];
  for (const line of lines) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(line.trim());
    if (!level) {
      if (heading && pattern.test(heading[2] ?? "")) level = heading[1]!.length;
      continue;
    }
    if (heading && heading[1]!.length <= level) break;
    body.push(line);
  }
  return body.join("\n").trim();
}

function cleanInline(value: string): string {
  return value
    .replace(/^\s*#{1,6}\s*/, "")
    .replace(/^\s*>\s?/, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,!?:;]|$)/g, "$1$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Markdown → one speech line per paragraph/list item/table row. englishOnly drops every line containing Persian text. */
export function markdownToSpeechLines(markdown: string, englishOnly: boolean): string[] {
  const out: string[] = [];
  let inCode = false;
  let lastWasTableRow = false;
  for (const raw of markdown.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (/^```/.test(line)) { inCode = !inCode; continue; }
    if (inCode || !line) { lastWasTableRow = false; continue; }
    if (/^([-*_])\1{2,}$/.test(line)) { lastWasTableRow = false; continue; }
    if (/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(line)) {
      if (lastWasTableRow) out.pop(); // the row above a separator is the table header, not lesson text
      lastWasTableRow = false;
      continue;
    }
    let text: string;
    if (line.startsWith("|")) {
      const cells = line.split("|").map((cell) => cleanInline(cell)).filter(Boolean).filter((cell) => !englishOnly || (!PERSIAN.test(cell) && LATIN.test(cell)));
      text = cells.join(". ");
      lastWasTableRow = true;
    } else {
      text = cleanInline(line);
      lastWasTableRow = false;
    }
    if (!text || !HAS_LETTER_OR_DIGIT.test(text)) { if (lastWasTableRow) out.push(""); continue; }
    if (englishOnly && (PERSIAN.test(text) || !LATIN.test(text))) { if (lastWasTableRow) out.push(""); continue; }
    out.push(text);
  }
  return out.filter(Boolean);
}

/** Splits speech lines into sentences. A dot inside a number or abbreviation without a following space does not split. */
export function splitSentences(lines: string[]): TranscriptItem[] {
  const out: TranscriptItem[] = [];
  for (const line of lines) {
    const parts = line.match(/.+?(?:[.!?؟…]+["”’')\]]*(?=\s|$)|$)/g) ?? [line];
    const items = parts.map((part) => part.trim()).filter((part) => HAS_LETTER_OR_DIGIT.test(part));
    items.forEach((text, index) => out.push({ text, paragraphEnd: index === items.length - 1 }));
  }
  return out;
}

export function defaultMode(source: string): TranscriptMode {
  return lessonTexts(source).listeningScript.trim() ? "listening" : "english";
}

/** Sentences for the chosen mode. "listening" falls back to "english" when the day has no Listening script. */
export function buildTranscriptItems(source: string, mode: TranscriptMode, customText = ""): { items: TranscriptItem[]; usedMode: TranscriptMode } {
  const { markdown, listeningScript } = lessonTexts(source);
  if (mode === "custom") return { items: splitSentences(markdownToSpeechLines(customText, false)), usedMode: "custom" };
  if (mode === "full") return { items: splitSentences(markdownToSpeechLines(markdown, false)), usedMode: "full" };
  if (mode === "listening") {
    const items = splitSentences(markdownToSpeechLines(listeningScript, false));
    if (items.length) return { items, usedMode: "listening" };
  }
  return { items: splitSentences(markdownToSpeechLines(markdown, true)), usedMode: "english" };
}

/** The five texts every day can carry, in the order they are shown. Each one gets its own audio file. */
export const BUILTIN_TRACKS = [
  { id: "listening", label: "Listening", title: "Listening Script" },
  { id: "fullIntro", label: "معرفی کامل", title: "نمونه معرفی کامل" },
  { id: "intro30", label: "۳۰ ثانیه", title: "متن ۳۰ ثانیه‌ای" },
  { id: "intro60", label: "۱ دقیقه", title: "متن ۱ دقیقه‌ای" },
  { id: "intro120", label: "۲ دقیقه", title: "متن ۲ دقیقه‌ای" },
] as const;
export type BuiltinTrackId = (typeof BUILTIN_TRACKS)[number]["id"];
export const isBuiltinTrack = (id: string): id is BuiltinTrackId => BUILTIN_TRACKS.some((track) => track.id === id);
export const isCustomTrackId = (id: string) => /^c-[a-z0-9]+$/.test(id);
export const newCustomTrackId = () => `c-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** `copyTexts` of an `english_lesson` JSON (empty for plain Markdown lessons). */
export function lessonCopyTexts(source: string): Record<string, string> {
  try {
    const json = asObject(JSON.parse(source));
    const copy = asObject(json.copyTexts);
    return Object.fromEntries(Object.entries(copy).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  } catch { return {}; }
}

const TRACK_SECTIONS: Record<Exclude<BuiltinTrackId, "listening">, { keys: string[]; heading: RegExp }> = {
  fullIntro: { keys: ["fullIntro", "fullIntroduction", "sampleIntro", "introFull"], heading: /نمونه\s*معرفی\s*کامل|full\s*introduction/i },
  intro30: { keys: ["intro30"], heading: /تمرین\s*(?:۳۰|30)\s*ثانیه/ },
  intro60: { keys: ["intro60"], heading: /تمرین\s*(?:۱|1)\s*دقیقه/ },
  intro120: { keys: ["intro120"], heading: /تمرین\s*(?:۲|2)\s*دقیقه/ },
};

/** Raw text of one built-in track: the lesson's `copyTexts` entry first, then the matching Markdown section. */
export function builtinTrackText(source: string, id: BuiltinTrackId): string {
  if (id === "listening") return lessonTexts(source).listeningScript;
  const spec = TRACK_SECTIONS[id];
  const copy = lessonCopyTexts(source);
  for (const key of spec.keys) if (copy[key]?.trim()) return copy[key]!;
  return extractSection(lessonTexts(source).markdown, spec.heading);
}

/** Sentences of one text. A day without a Listening script falls back to the English sentences of the whole lesson, as before. */
export function buildTrackItems(source: string, trackId: string, customText = ""): { items: TranscriptItem[]; fellBack: boolean } {
  if (!isBuiltinTrack(trackId)) return { items: splitSentences(markdownToSpeechLines(customText, false)), fellBack: false };
  const items = splitSentences(markdownToSpeechLines(builtinTrackText(source, trackId), false));
  if (items.length || trackId !== "listening") return { items, fellBack: false };
  return { items: splitSentences(markdownToSpeechLines(lessonTexts(source).markdown, true)), fellBack: true };
}

/** Spreads the sentences over the audio length in proportion to their length, with a small pause allowance per sentence/paragraph. */
export function estimateCues(items: TranscriptItem[], duration: number): Cue[] {
  if (!items.length) return [];
  if (!(duration > 0)) return items.map((item) => ({ start: 0, end: 0, text: item.text, paragraphEnd: item.paragraphEnd }));
  const weights = items.map((item) => Math.max(1, item.text.length) + 6 + (item.paragraphEnd ? 10 : 0));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let acc = 0;
  return items.map((item, index) => {
    const start = acc / total * duration;
    acc += weights[index]!;
    return { start, end: acc / total * duration, text: item.text, paragraphEnd: item.paragraphEnd };
  });
}

/** Index of the cue being spoken at `time`, or -1 before the first cue, in a long gap, or when no cue has timing yet. */
export function findCueIndex(cues: Cue[], time: number): number {
  if (!cues.length || !(cues[cues.length - 1]!.end > 0)) return -1;
  let low = 0, high = cues.length - 1, found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (cues[mid]!.start <= time) { found = mid; low = mid + 1; } else high = mid - 1;
  }
  if (found < 0) return -1;
  return time >= cues[found]!.end + 2 ? -1 : found;
}

/** Index of the word being spoken inside a cue (character-weighted guess). */
export function wordIndexAt(cue: Cue, time: number): number {
  const words = cue.text.split(/\s+/).filter(Boolean);
  if (!words.length || !(cue.end > cue.start)) return -1;
  const fraction = Math.min(1, Math.max(0, (time - cue.start) / (cue.end - cue.start)));
  const weights = words.map((word) => word.length + 1);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let acc = 0;
  for (let index = 0; index < words.length; index++) {
    acc += weights[index]!;
    if (acc / total >= fraction) return index;
  }
  return words.length - 1;
}

export function formatClock(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(safe / 3600), m = Math.floor((safe % 3600) / 60), s = safe % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

function parseTimestamp(value: string): number | null {
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(value.trim());
  if (!match) return null;
  const ms = match[4] ? Number(match[4].padEnd(3, "0")) : 0;
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + ms / 1000;
}

function finishCues(cues: Cue[]): Cue[] {
  const valid = cues.filter((cue) => cue.text && Number.isFinite(cue.start) && Number.isFinite(cue.end) && cue.end > cue.start).sort((a, b) => a.start - b.start);
  if (!valid.length) throw new Error("در فایل زمان‌بندی هیچ جمله معتبری پیدا نشد.");
  return valid;
}

/** SRT / VTT / JSON timing file → cues (seconds). JSON: an array, or {cues|segments|sentences:[...]}, items {start,end,text} (or startMs/endMs). */
export function parseTimingFile(text: string, fileName = ""): Cue[] {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (/\.json$/i.test(fileName) || /^[[{]/.test(trimmed)) {
    const data = JSON.parse(trimmed) as unknown;
    const root = asObject(data);
    const list = Array.isArray(data) ? data : [root.cues, root.segments, root.sentences].find(Array.isArray) as unknown[] | undefined;
    if (!list) throw new Error("ساختار JSON زمان‌بندی شناخته نشد.");
    return finishCues(list.map((entry) => {
      const item = asObject(entry);
      const num = (...values: unknown[]) => { for (const value of values) if (typeof value === "number" && Number.isFinite(value)) return value; return NaN; };
      const start = num(item.start, item.startTime, typeof item.startMs === "number" ? item.startMs / 1000 : undefined);
      const end = num(item.end, item.endTime, typeof item.endMs === "number" ? item.endMs / 1000 : undefined);
      return { start, end, text: (asString(item.text) || asString(item.sentence) || asString(item.content)).replace(/\s+/g, " ").trim() };
    }));
  }
  const lines = trimmed.replace(/\r/g, "").split("\n");
  const cues: Cue[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.includes("-->")) continue;
    const [a, b] = line.split("-->");
    const start = parseTimestamp(a ?? "");
    const end = parseTimestamp((b ?? "").trim().split(/\s+/)[0] ?? "");
    if (start === null || end === null) continue;
    const body: string[] = [];
    while (i + 1 < lines.length && lines[i + 1]!.trim() && !lines[i + 1]!.includes("-->")) body.push(lines[++i]!);
    cues.push({ start, end, text: body.join(" ").replace(/<[^>]+>/g, "").replace(/\{\\[^}]*\}/g, "").replace(/\s+/g, " ").trim() });
  }
  return finishCues(cues);
}

function srtTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(total / 3600000), m = Math.floor(total % 3600000 / 60000), s = Math.floor(total % 60000 / 1000), ms = total % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function cuesToSrt(cues: Cue[]): string {
  return cues.map((cue, index) => `${index + 1}\n${srtTime(cue.start)} --> ${srtTime(cue.end)}\n${cue.text}\n`).join("\n");
}
