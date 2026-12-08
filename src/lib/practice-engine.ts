/**
 * Pure helpers for the practice lab (no React / browser APIs, no alias imports → unit-testable in Node).
 * Sentence builder (word order), cloze (fill the gap) and the shared answer normalisation.
 */

export type Rng = () => number;

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "of", "to", "in", "on", "at", "for", "with", "from", "by", "as", "is", "am", "are", "was", "were", "be", "been",
  "i", "you", "he", "she", "it", "we", "they", "me", "my", "your", "his", "her", "our", "their", "this", "that", "these", "those", "do", "does", "did",
  "not", "no", "so", "if", "than", "then", "can", "will", "would", "should", "could", "have", "has", "had", "its", "into", "about", "also", "very", "too",
]);

/** Lower-case a word and drop punctuation (apostrophes inside words are kept: don't, I'm). */
export function normalizeWord(word: string): string {
  return word.normalize("NFKC").replace(/[’‘]/g, "'").toLocaleLowerCase("en-US").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

/** Sentence → display tokens (punctuation stays attached to its word, like in the lesson text). */
export function sentenceTokens(sentence: string): string[] {
  return sentence.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
}

/** Fisher–Yates shuffle that never returns the original order (when there is more than one distinct arrangement). */
export function shuffleTokens<T>(items: T[], rng: Rng = Math.random, same: (a: T, b: T) => boolean = (a, b) => a === b): T[] {
  if (items.length < 2) return items.slice();
  const distinct = items.some((item) => !same(item, items[0]!));
  let result = items.slice();
  for (let attempt = 0; attempt < 12; attempt++) {
    result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [result[i], result[j]] = [result[j]!, result[i]!];
    }
    if (!distinct || result.some((item, index) => !same(item, items[index]!))) return result;
  }
  return result.slice(1).concat(result[0]!); // deterministic fallback: rotate
}

/** Do the chosen words rebuild the sentence? Case and trailing punctuation are ignored. */
export function isSentenceRebuilt(chosen: string[], expected: string[]): boolean {
  return chosen.length === expected.length && chosen.every((word, index) => normalizeWord(word) === normalizeWord(expected[index]!));
}

/** `before`/`after` hold punctuation that stays visible around a gap («Berlin.» → gap "Berlin" + after "."). */
export type ClozePart = { text: string; blank: boolean; answer?: string; before?: string; after?: string };
export type Cloze = { parts: ClozePart[]; answers: string[] };

/** Words worth hiding: content words (not stop-words), at least 4 letters; falls back to 3+ letters, then to anything. */
function candidateIndexes(words: string[]): number[] {
  const content = (min: number) => words.map((word, index) => ({ index, w: normalizeWord(word) })).filter(({ w }) => w.length >= min && !STOPWORDS.has(w) && /^\p{L}/u.test(w)).map(({ index }) => index);
  for (const min of [4, 3, 2]) { const found = content(min); if (found.length) return found; }
  return words.map((_, index) => index).filter((index) => normalizeWord(words[index]!).length > 0);
}

/** Hides `count` words of the sentence (default: 1 for short sentences, 2 from 8 words on). Returns null if nothing can be hidden. */
export function makeCloze(sentence: string, rng: Rng = Math.random, count?: number): Cloze | null {
  const words = sentenceTokens(sentence);
  if (words.length < 2) return null;
  const wanted = Math.max(1, Math.min(count ?? (words.length >= 8 ? 2 : 1), words.length - 1));
  const pool = candidateIndexes(words);
  if (!pool.length) return null;
  const picked = new Set<number>();
  const available = pool.slice();
  while (picked.size < wanted && available.length) picked.add(available.splice(Math.floor(rng() * available.length), 1)[0]!);
  const parts: ClozePart[] = words.map((word, index) => {
    if (!picked.has(index)) return { text: word, blank: false };
    const match = /^([^\p{L}\p{N}']*)(.*?)([^\p{L}\p{N}']*)$/su.exec(word);
    return { text: word, blank: true, answer: match?.[2] || word, before: match?.[1] ?? "", after: match?.[3] ?? "" };
  });
  return { parts, answers: parts.filter((part) => part.blank).map((part) => part.answer!) };
}

/** Per-blank result: exact (ignoring case) or one typo away for words of 5+ letters counts as correct. */
export function checkBlank(typed: string, answer: string): "correct" | "close" | "wrong" {
  const a = normalizeWord(typed), b = normalizeWord(answer);
  if (!a) return "wrong";
  if (a === b) return "correct";
  return b.length >= 5 && editDistance(a, b) === 1 ? "close" : "wrong";
}

export function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length]![b.length]!;
}

/** Deterministic RNG (mulberry32) for repeatable tests and "same sentence order again" behaviour. */
export function seededRng(seed: number): Rng {
  let t = seed >>> 0;
  return () => { t = (t + 0x6D2B79F5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}

/** Practice sentences worth showing: 3–25 words, with letters, de-duplicated. */
export function usableSentences(sentences: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of sentences) {
    const sentence = raw.replace(/\s+/g, " ").trim();
    const words = sentence.split(" ").length;
    const key = sentence.toLocaleLowerCase("en-US");
    // skip structure lines of the lessons («My name is + Name», «I live in ...», table rows, arrows)
    if (words < 3 || words > 25 || !/\p{L}{2}/u.test(sentence) || /[\u0600-\u06FF]/.test(sentence) || /\.{3}|…|[+→|=<>]/.test(sentence) || seen.has(key)) continue;
    seen.add(key); out.push(sentence);
  }
  return out;
}
