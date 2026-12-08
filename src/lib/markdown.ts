export type MarkdownInlineToken =
  | { type: "text"; value: string }
  | { type: "break" }
  | { type: "code" | "bold" | "italic" | "strike"; value: string }
  | { type: "link"; value: string; href: string }
  | { type: "image"; alt: string; src: string; title?: string };

export type MarkdownListItem = { text: string; number?: string; children: MarkdownListItem[] };

export type MarkdownBlock =
  | { type: "heading"; level: number; content: string }
  | { type: "paragraph"; content: string }
  | { type: "code"; language: string; content: string }
  | { type: "table"; headers: string[]; alignments: Array<"left" | "right" | "center" | "start">; rows: string[][] }
  | { type: "rule" }
  | { type: "spacer" }
  | { type: "quote"; content: string }
  | { type: "example"; content: string }
  | { type: "note"; content: string }
  | { type: "translation"; content: string }
  | { type: "list"; ordered: boolean; items: MarkdownListItem[] }
  | { type: "meta"; level: string; day: string; total: string };

const URL_PATTERN = /^https?:\/\//i;
const isSafeWebUrl = (value: string) => URL_PATTERN.test(value.trim());

/** Tokenize common inline Markdown without interpreting arbitrary HTML. */
export function parseInlineMarkdown(value: string): MarkdownInlineToken[] {
  const pattern = /(!\[([^\]]*)\]\((https?:\/\/[^)\s]+)(?:\s+"([^"]*)")?\))|(<br\s*\/?\s*>)|(`[^`]+`)|(\*\*[^*]+\*\*|__[^_]+__)|(~~[^~]+~~)|(\*[^*\n]+\*|_[^_\n]+_)|(\[([^\]]+)\]\((https?:\/\/[^)\s]+)\))|(\\[\\`*_{}\[\]()#+\-.!>])/gi;
  const tokens: MarkdownInlineToken[] = [];
  let cursor = 0;
  for (const match of value.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > cursor) tokens.push({ type: "text", value: value.slice(cursor, start) });
    const token = match[0];
    if (match[1]) {
      const src = match[3]!;
      if (isSafeWebUrl(src)) tokens.push({ type: "image", alt: match[2] || "تصویر", src, ...(match[4] ? { title: match[4] } : {}) });
      else tokens.push({ type: "text", value: token });
    } else if (match[5]) tokens.push({ type: "break" });
    else if (match[6]) tokens.push({ type: "code", value: token.slice(1, -1) });
    else if (match[7]) tokens.push({ type: "bold", value: token.slice(2, -2) });
    else if (match[8]) tokens.push({ type: "strike", value: token.slice(2, -2) });
    else if (match[9]) tokens.push({ type: "italic", value: token.slice(1, -1) });
    else if (match[10]) {
      const href = match[12]!;
      if (isSafeWebUrl(href)) tokens.push({ type: "link", value: match[11]!, href });
      else tokens.push({ type: "text", value: token });
    } else if (match[13]) tokens.push({ type: "text", value: token.slice(1) });
    cursor = start + token.length;
  }
  if (cursor < value.length) tokens.push({ type: "text", value: value.slice(cursor) });
  return tokens;
}

function cellsOf(line: string): string[] {
  let source = line.trim();
  if (source.startsWith("|")) source = source.slice(1);
  if (source.endsWith("|") && !source.endsWith("\\|")) source = source.slice(0, -1);
  const cells: string[] = [];
  let current = "";
  let escaped = false;
  for (const char of source) {
    if (escaped) { current += char; escaped = false; continue; }
    if (char === "\\") { escaped = true; current += char; continue; }
    if (char === "|") { cells.push(current.trim().replace(/\\\|/g, "|")); current = ""; continue; }
    current += char;
  }
  cells.push(current.trim().replace(/\\\|/g, "|"));
  return cells;
}

function tableAlignments(line: string): Array<"left" | "right" | "center" | "start"> | null {
  const cells = cellsOf(line);
  if (!cells.length || !cells.every((cell) => /^:?-{3,}:?$/.test(cell))) return null;
  return cells.map((cell) => cell.startsWith(":") && cell.endsWith(":") ? "center" : cell.endsWith(":") ? "right" : cell.startsWith(":") ? "left" : "start");
}

function isRule(line: string) { return /^\s*(---+|___+|\*\*\*+)\s*$/.test(line); }
function orderedMatch(line: string) { return line.match(/^\s*([0-9۰-۹٠-٩]+)[.)]\s+(.+)$/); }
function bulletMatch(line: string) { return line.match(/^(\s*)[-+*•]\s+(.+)$/); }
function isBlockStart(lines: string[], index: number): boolean {
  const raw = lines[index] ?? "";
  const line = raw.trim();
  if (!line) return true;
  if (/^```/.test(line) || /^#{1,6}\s+/.test(line) || isRule(raw) || /^>\s?/.test(line)) return true;
  if (/^(A1|A2|B1|B2|C1|C2)\s*Listening\s*\+\s*Speaking\s*روز/i.test(line) || /^(A1|A2|B1|B2|C1|C2)$/i.test(line)) return true;
  if (/^(?:<\s*|EXAMPLE:\s*)/i.test(line) || /^!\s+/.test(line) || /^ترجمه\s*:\s*/.test(line)) return true;
  if (bulletMatch(raw) || orderedMatch(raw)) return true;
  if (index + 1 < lines.length && line.includes("|") && tableAlignments((lines[index + 1] ?? "").trim())) return true;
  return false;
}

function buildNestedList(items: Array<{ indent: number; text: string; number?: string }>): MarkdownListItem[] {
  const roots: MarkdownListItem[] = [];
  const stack: Array<{ indent: number; node: MarkdownListItem }> = [];
  for (const item of items) {
    const node: MarkdownListItem = { text: item.text, ...(item.number !== undefined ? { number: item.number } : {}), children: [] };
    while (stack.length && item.indent <= stack[stack.length - 1]!.indent) stack.pop();
    if (stack.length) stack[stack.length - 1]!.node.children.push(node);
    else roots.push(node);
    stack.push({ indent: item.indent, node });
  }
  return roots;
}

function consumeList(lines: string[], start: number, ordered: boolean) {
  const items: Array<{ indent: number; text: string; number?: string }> = [];
  let index = start;
  while (index < lines.length) {
    const raw = lines[index] ?? "";
    const orderedItem = orderedMatch(raw);
    const bulletItem = bulletMatch(raw);
    const match = ordered ? orderedItem : bulletItem;
    if (!match) {
      if (!raw.trim()) {
        let next = index;
        while (next < lines.length && !(lines[next] ?? "").trim()) next += 1;
        const nextRaw = lines[next] ?? "";
        if (ordered ? orderedMatch(nextRaw) : bulletMatch(nextRaw)) { index = next; continue; }
      }
      break;
    }
    if (ordered) {
      const number = orderedItem![1]!;
      // Some lesson content was copied with both a Markdown list marker and
      // a manually typed marker (for example: "1. 1.How old is Daniel?").
      // Remove only the duplicated matching prefix; keep legitimate numbers.
      const duplicatePrefix = new RegExp(`^${number.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[.)]\\s*`);
      const text = orderedItem![2]!.replace(duplicatePrefix, "");
      items.push({ indent: raw.match(/^\s*/)?.[0].length ?? 0, number, text });
    } else items.push({ indent: bulletItem![1]!.replace(/\t/g, "    ").length, text: bulletItem![2]! });
    index += 1;
  }
  return { items: buildNestedList(items), next: index };
}

function parseMeta(line: string): MarkdownBlock | null {
  const compact = line.replace(/\s+/g, " ").trim();
  const match = compact.match(/^(A1|A2|B1|B2|C1|C2)\s*Listening\s*\+\s*Speaking\s*روز\s*([0-9۰-۹٠-٩]+)\s*از\s*([0-9۰-۹٠-٩]+)$/i);
  if (match) return { type: "meta", level: match[1]!.toUpperCase(), day: match[2]!, total: match[3]! };
  return null;
}

/** Parse the Markdown subset used by English Passport, including mobile-friendly images and Persian numerals. */
export function parseMarkdownBlocks(value: string, options: { asteriskLists?: boolean; preserveBlankLines?: boolean } = {}): MarkdownBlock[] {
  const lines = String(value ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const raw = lines[index] ?? "";
    const line = raw.trim();
    if (!line) {
      const hasContentBefore = blocks.length > 0 && blocks[blocks.length - 1]?.type !== "spacer";
      const hasContentAfter = lines.slice(index + 1).some((candidate) => candidate.trim().length > 0);
      if (options.preserveBlankLines && hasContentBefore && hasContentAfter) blocks.push({ type: "spacer" });
      index += 1;
      continue;
    }

    if (/^```/.test(line)) {
      const language = line.slice(3).trim();
      index += 1;
      const code: string[] = [];
      while (index < lines.length && !/^```/.test((lines[index] ?? "").trim())) code.push(lines[index++] ?? "");
      if (index < lines.length) index += 1;
      blocks.push({ type: "code", language, content: code.join("\n") });
      continue;
    }

    if (index + 1 < lines.length && line.includes("|")) {
      const alignments = tableAlignments((lines[index + 1] ?? "").trim());
      if (alignments) {
        const headers = cellsOf(line);
        const width = Math.max(headers.length, alignments.length);
        while (alignments.length < width) alignments.push("start");
        index += 2;
        const rows: string[][] = [];
        while (index < lines.length && (lines[index] ?? "").trim().includes("|")) {
          const row = cellsOf((lines[index++] ?? "").trim());
          rows.push(row.concat(Array(Math.max(0, width - row.length)).fill("")).slice(0, width));
        }
        blocks.push({ type: "table", headers: headers.concat(Array(Math.max(0, width - headers.length)).fill("")), alignments, rows });
        continue;
      }
    }

    if (isRule(raw)) { blocks.push({ type: "rule" }); index += 1; continue; }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) { blocks.push({ type: "heading", level: heading[1]!.length, content: heading[2]! }); index += 1; continue; }

    const meta = parseMeta(line);
    if (meta) { blocks.push(meta); index += 1; continue; }
    if (/^(A1|A2|B1|B2|C1|C2)$/i.test(line)) { blocks.push({ type: "meta", level: line.toUpperCase(), day: "", total: "" }); index += 1; continue; }

    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index] ?? "")) quote.push((lines[index++] ?? "").replace(/^\s*>\s?/, ""));
      blocks.push({ type: "quote", content: quote.join(" ") });
      continue;
    }
    if (/^(?:<\s*|EXAMPLE:\s*)/i.test(line)) { blocks.push({ type: "example", content: line.replace(/^(?:<\s*|EXAMPLE:\s*)/i, "") }); index += 1; continue; }
    if (/^!\s+/.test(line)) { blocks.push({ type: "note", content: line.slice(2) }); index += 1; continue; }
    if (/^ترجمه\s*:\s*/.test(line)) { blocks.push({ type: "translation", content: line.replace(/^ترجمه\s*:\s*/, "") }); index += 1; continue; }

    if (bulletMatch(raw)) {
      const bullet = bulletMatch(raw)!;
      const isAsterisk = raw.slice(bullet[1]!.length).startsWith("* ");
      // Preserve the classic grammar convention by default; roadmap notes that
      // explicitly use standard Markdown can opt into `*` bullet lists.
      if (isAsterisk && !options.asteriskLists) {
        blocks.push({ type: "note", content: bullet[2]! });
        index += 1;
        continue;
      }
      const result = consumeList(lines, index, false);
      blocks.push({ type: "list", ordered: false, items: result.items });
      index = result.next;
      continue;
    }
    if (orderedMatch(raw)) {
      const result = consumeList(lines, index, true);
      blocks.push({ type: "list", ordered: true, items: result.items });
      index = result.next;
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (index < lines.length && !isBlockStart(lines, index)) {
      paragraph.push((lines[index] ?? "").trim());
      index += 1;
    }
    blocks.push({ type: "paragraph", content: paragraph.join(" ") });
  }
  return blocks;
}
