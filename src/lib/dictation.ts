export type DictationTokenMatch = {
  kind: "correct" | "missing" | "extra" | "substitution";
  expected?: string;
  actual?: string;
};

export type DictationComparison = {
  expected: string[];
  actual: string[];
  matches: DictationTokenMatch[];
  correct: number;
  missing: number;
  extra: number;
  substitutions: number;
  errors: number;
  accuracy: number;
};

/** Split a passage into practical listening chunks without changing the source text. */
export function splitDictationChunks(value: string): string[] {
  const normalized = String(value || "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  const paragraphs = normalized.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  if (paragraphs.length > 1) return paragraphs;
  return (normalized.match(/[^.!?]+[.!?]?/g) || [normalized]).map((part) => part.trim()).filter(Boolean);
}

export function tokenizeDictation(value: string): string[] {
  return String(value || "")
    .normalize("NFKC")
    .replace(/[’‘]/g, "'")
    .toLocaleLowerCase("en-US")
    .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) || [];
}

/** Word-level Levenshtein alignment: punctuation and letter case do not count as errors. */
export function compareDictation(expectedText: string, actualText: string): DictationComparison {
  const expected = tokenizeDictation(expectedText);
  const actual = tokenizeDictation(actualText);
  const rows = expected.length + 1;
  const cols = actual.length + 1;
  const dp: number[][] = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) dp[i]![0] = i;
  for (let j = 0; j < cols; j += 1) dp[0]![j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = expected[i - 1] === actual[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost,
      );
    }
  }

  const matches: DictationTokenMatch[] = [];
  let i = expected.length;
  let j = actual.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && expected[i - 1] === actual[j - 1] && dp[i]![j] === dp[i - 1]![j - 1]) {
      matches.push({ kind: "correct", expected: expected[i - 1], actual: actual[j - 1] });
      i -= 1; j -= 1;
    } else if (i > 0 && j > 0 && dp[i]![j] === dp[i - 1]![j - 1]! + 1) {
      matches.push({ kind: "substitution", expected: expected[i - 1], actual: actual[j - 1] });
      i -= 1; j -= 1;
    } else if (i > 0 && dp[i]![j] === dp[i - 1]![j]! + 1) {
      matches.push({ kind: "missing", expected: expected[i - 1] });
      i -= 1;
    } else {
      matches.push({ kind: "extra", actual: actual[j - 1] });
      j -= 1;
    }
  }
  matches.reverse();
  const correct = matches.filter((item) => item.kind === "correct").length;
  const missing = matches.filter((item) => item.kind === "missing").length;
  const extra = matches.filter((item) => item.kind === "extra").length;
  const substitutions = matches.filter((item) => item.kind === "substitution").length;
  const errors = missing + extra + substitutions;
  const denominator = Math.max(expected.length, actual.length, 1);
  const accuracy = expected.length === 0 ? 0 : Math.max(0, Math.round((1 - errors / denominator) * 100));
  return { expected, actual, matches, correct, missing, extra, substitutions, errors, accuracy };
}
