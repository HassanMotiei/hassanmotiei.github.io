/**
 * Semantic layer on top of the Markdown block parser (pure: no React, no alias imports).
 * The "lesson" variant turns recognisable patterns into richer blocks and the plain variant never sees them:
 *   **Anna:** Hello. / **Receptionist:** Hi.        -> dialogue (chat bubbles)
 *   **Front:** … **Back:** …                          -> flip cards
 *   **سطح:** A1 **مرحله:** … **هفته:** …              -> info chips
 *   **مرحله اول — شنیدن بدون توقف**                    -> numbered step header
 *   > [!NOTE] … (GitHub alerts)                       -> alert box
 * It also splits mixed Persian/English text into direction-safe runs and recognises IPA (/eɪ/).
 */
import type { MarkdownBlock } from "./markdown";

export type DialogueTurn = { speaker: string; text: string };
export type AlertKind = "note" | "tip" | "important" | "warning" | "caution";
export type SemanticBlock =
  | MarkdownBlock
  | { type: "dialogue"; turns: DialogueTurn[] }
  | { type: "cards"; cards: Array<{ front: string; back: string }> }
  | { type: "chips"; items: Array<{ label: string; value: string }> }
  | { type: "step"; number: string; title: string }
  | { type: "alert"; kind: AlertKind; content: string };

const SPEAKER = /^\*\*([A-Za-z][A-Za-z .'’-]{0,24}?)\s*:\*\*\s*(.+)$/;
const NOT_SPEAKERS = new Set(["front", "back", "example", "note", "tip", "warning", "answer", "question", "hint", "q", "translation"]);
const CHIP_LABELS = new Set(["سطح", "مرحله", "هفته", "زمان کل", "زمان", "level", "week", "duration", "فاز"]);
const ORDINALS: Record<string, string> = { اول: "1", دوم: "2", سوم: "3", چهارم: "4", پنجم: "5", ششم: "6", هفتم: "7", هشتم: "8", نهم: "9", دهم: "10" };
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const toLatinDigits = (value: string) => value.replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)));
const ALERTS: Record<string, AlertKind> = { NOTE: "note", TIP: "tip", IMPORTANT: "important", WARNING: "warning", CAUTION: "caution" };

const speakerOf = (block: SemanticBlock) => {
  if (block.type !== "paragraph") return null;
  const match = block.content.trim().match(SPEAKER);
  if (!match || NOT_SPEAKERS.has(match[1]!.trim().toLowerCase())) return null;
  return { speaker: match[1]!.trim(), text: match[2]!.trim() };
};

/** `**Label:** value` pairs of one paragraph (markdown joins "two trailing spaces" lines into one paragraph). */
export function metaPairs(content: string): Array<{ label: string; value: string }> {
  const parts = content.split(/\*\*([^*]{1,20}?)\s*[:：]\*\*/);
  if (parts.length < 7 || parts[0]!.trim()) return []; // needs 3+ pairs and must start with a label
  const pairs: Array<{ label: string; value: string }> = [];
  for (let index = 1; index < parts.length; index += 2) pairs.push({ label: parts[index]!.trim(), value: (parts[index + 1] ?? "").trim() });
  return pairs.every((pair) => CHIP_LABELS.has(pair.label.toLowerCase()) && pair.value && pair.value.length <= 40) ? pairs : [];
}

export function stepOf(content: string): { number: string; title: string } | null {
  const match = content.trim().match(/^\*\*مرحله\s+([^\s*—–:-]+)\s*(?:[—–:-]\s*)?(.*?)\*\*$/);
  if (!match) return null;
  const word = match[1]!;
  const number = ORDINALS[word] ?? (/^[0-9۰-۹]+$/.test(word) ? toLatinDigits(word) : "");
  return number ? { number, title: match[2]!.trim() } : null;
}

export function enhanceBlocks(blocks: MarkdownBlock[]): SemanticBlock[] {
  const out: SemanticBlock[] = [];
  let index = 0;
  const skipSpacers = (from: number) => { let at = from; while (blocks[at]?.type === "spacer") at += 1; return at; };
  while (index < blocks.length) {
    const block = blocks[index]!;
    if (block.type === "quote") {
      const alert = block.content.trim().match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i);
      if (alert) { out.push({ type: "alert", kind: ALERTS[alert[1]!.toUpperCase()]!, content: alert[2]!.trim() }); index += 1; continue; }
    }
    if (block.type === "paragraph") {
      const chips = metaPairs(block.content.trim());
      if (chips.length) { out.push({ type: "chips", items: chips }); index += 1; continue; }
      const step = stepOf(block.content);
      if (step) { out.push({ type: "step", ...step }); index += 1; continue; }

      // flip cards: **Front:** … then **Back:** …
      if (/^\*\*Front\s*:\*\*/i.test(block.content.trim())) {
        const cards: Array<{ front: string; back: string }> = [];
        let at = index;
        while (blocks[at]?.type === "paragraph" && /^\*\*Front\s*:\*\*/i.test((blocks[at] as { content: string }).content.trim())) {
          const next = skipSpacers(at + 1), back = blocks[next];
          if (back?.type !== "paragraph" || !/^\*\*Back\s*:\*\*/i.test(back.content.trim())) break;
          cards.push({ front: (blocks[at] as { content: string }).content.trim().replace(/^\*\*Front\s*:\*\*\s*/i, ""), back: back.content.trim().replace(/^\*\*Back\s*:\*\*\s*/i, "") });
          at = skipSpacers(next + 1);
        }
        if (cards.length) { out.push({ type: "cards", cards }); index = at; continue; }
      }

      // dialogue: 2+ consecutive **Speaker:** paragraphs with 2+ different speakers
      const first = speakerOf(block);
      if (first) {
        const turns: DialogueTurn[] = [];
        let at = index;
        while (true) { const candidate = blocks[at]; const turn = candidate ? speakerOf(candidate) : null; if (!turn) break; turns.push(turn); at = skipSpacers(at + 1); }
        if (turns.length >= 2 && new Set(turns.map((turn) => turn.speaker.toLowerCase())).size >= 2) { out.push({ type: "dialogue", turns }); index = at; continue; }
      }
    }
    out.push(block);
    index += 1;
  }
  return out;
}

/* ---------- direction-safe text runs ---------- */
export type TextRun = { text: string; kind: "plain" | "ltr" | "ipa" };
const IPA_CHARS = "ɪʊʌəɑɔæɛʃʒθðŋːˈˌʧʤɒɜɝɚ";
const IPA = new RegExp(`(?<![\\w/])\\/(?=[^\\s/]*[${IPA_CHARS}])[^\\s/]{1,24}\\/(?![\\w/])`, "g");
const LATIN_RUN = /[A-Za-z][A-Za-z0-9'’]*(?:[ \-–./:,;&()]+[A-Za-z0-9'’]+)*(?:\.\.\.)?[?!)]?/g;
export const hasPersianText = (value: string) => /[\u0590-\u08ff]/.test(value);

/** Splits text that mixes Persian and English into plain / English (LTR) / IPA runs so punctuation never jumps sides. Pure English or Persian text stays one run. */
export function splitTextRuns(text: string): TextRun[] {
  if (!text) return [];
  const runs: TextRun[] = [];
  const push = (value: string, kind: TextRun["kind"]) => { if (value) runs.push({ text: value, kind }); };
  const wholeIpa = /^\s*\/[A-Za-z]{1,8}\/\s*$/.test(text);
  const latin = (chunk: string) => {
    if (!hasPersianText(text)) { push(chunk, "plain"); return; }
    let cursor = 0;
    for (const match of chunk.matchAll(LATIN_RUN)) {
      const start = match.index ?? 0;
      push(chunk.slice(cursor, start), "plain");
      push(match[0].replace(/[ .,;:-]+$/, ""), "ltr");
      const tail = match[0].match(/[ .,;:-]+$/)?.[0] ?? "";
      cursor = start + match[0].length - tail.length;
    }
    push(chunk.slice(cursor), "plain");
  };
  if (wholeIpa) { push(text.trim(), "ipa"); return runs; }
  let cursor = 0;
  for (const match of text.matchAll(IPA)) {
    const start = match.index ?? 0;
    latin(text.slice(cursor, start)); push(match[0], "ipa"); cursor = start + match[0].length;
  }
  latin(text.slice(cursor));
  return runs;
}

/** A pure-English phrase worth a "listen" button (table cells, flashcards). */
export const isEnglishPhrase = (text: string) => /^[A-Za-z][A-Za-z0-9 '’.,?!:;\-–()/&]{2,}$/.test(text.trim()) && !hasPersianText(text);

/** Stable key for a checklist item (survives re-ordering of other items). */
export function taskKey(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}

/**
 * Which section is "current" while reading: the last one whose top edge has passed `threshold` (the bottom of the sticky strip).
 * `tops` are the sections' top positions in document order. At the very end of a scrollable page the last section wins even
 * when it is too short to reach the threshold.
 */
export function activeSectionIndex(tops: number[], threshold: number, atBottom: boolean): number {
  if (!tops.length) return -1;
  if (atBottom) return tops.length - 1;
  let found = 0;
  for (let index = 0; index < tops.length; index++) { if (tops[index]! <= threshold) found = index; else break; }
  return found;
}
