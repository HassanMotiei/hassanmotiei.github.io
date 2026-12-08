import { AlertTriangle, ChevronDown, Info, Lightbulb, ListChecks, RotateCcw, ShieldAlert, Star, Volume2 } from "lucide-react";
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { parseInlineMarkdown, parseMarkdownBlocks, type MarkdownBlock, type MarkdownListItem } from "@/lib/markdown";
import { activeSectionIndex, enhanceBlocks, isEnglishPhrase, splitTextRuns, taskKey as hashTask, type AlertKind, type SemanticBlock } from "@/lib/markdown-semantic";
import { escapeScrollLock } from "@/lib/scroll-lock-escape";
import { speak, speechSupported } from "@/lib/speech";

function direction(value: string): "ltr" | "rtl" {
  const first = value.match(/[\u0590-\u08ff]|[A-Za-z]/)?.[0] || "";
  return /[A-Za-z]/.test(first) ? "ltr" : "rtl";
}

const hasPersian = (value: string) => /[\u0590-\u08ff]/.test(value);

/** Mixed Persian/English text: English phrases and IPA get their own LTR isolate so punctuation and hyphens never jump to the wrong side. */
function TextRuns({ value }: { value: string }): ReactNode {
  return splitTextRuns(value).map((run, index) => run.kind === "ltr" ? <bdi key={index} lang="en" dir="ltr" className="md-en">{run.text}</bdi>
    : run.kind === "ipa" ? <bdi key={index} lang="en-fonipa" dir="ltr" className="md-ipa">{run.text}</bdi>
    : <span key={index}>{run.text}</span>);
}

function InlineMarkdown({ value }: { value: string }): ReactNode {
  return parseInlineMarkdown(value).map((part, index) => {
    if (part.type === "break") return <br key={index} />;
    if (part.type === "text") return <TextRuns key={index} value={part.value} />;
    if (part.type === "code") return <code key={index} className="md-code rounded bg-foreground/10 px-1 py-0.5 font-mono text-[.9em] break-words" dir="auto">{part.value}</code>;
    if (part.type === "bold") return <strong key={index}><TextRuns value={part.value} /></strong>;
    if (part.type === "italic") return <em key={index}><TextRuns value={part.value} /></em>;
    if (part.type === "strike") return <s key={index}>{part.value}</s>;
    if (part.type === "link") return <a key={index} href={part.href} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline">{part.value}</a>;
    if (part.type === "image") return <img key={index} src={part.src} alt={part.alt} title={part.title} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="markdown-image" />;
    return null;
  });
}

/** Colour themes for the "lesson" variant. Keyword match first, then cycle by section order. */
const TONES = ["sky", "violet", "rose", "amber", "emerald", "indigo", "orange", "teal"] as const;
const TONE_KEYWORDS: Array<[RegExp, (typeof TONES)[number]]> = [
  [/listening|شنیدار/i, "sky"],
  [/transcript|تحلیل متن/i, "violet"],
  [/shadowing|pronunciation|تلفظ/i, "rose"],
  [/speaking|مکالمه|گفتار/i, "amber"],
  [/vocabulary|anki|واژگان/i, "emerald"],
  [/grammar|گرامر/i, "indigo"],
  [/review|integrated|مرور|تمرین نهایی/i, "orange"],
  [/هدف|objective|برنامه زمانی|schedule/i, "teal"],
];
function toneFor(heading: string, order: number) {
  for (const [pattern, tone] of TONE_KEYWORDS) if (pattern.test(heading)) return tone;
  return TONES[order % TONES.length]!;
}

const CALLOUTS: Array<[RegExp, "wrong" | "right" | "note" | "info" | "goal"]> = [
  [/^هدف(?:\s*روز|\s*این\s*بخش)?\s*[:：]/, "goal"],
  [/^(?:خروجی(?:\s*نهایی)?|منبع(?:\s*پیشنهادی)?)\s*[:：]/, "info"],
  [/^اشتباه\s*رایج\s*[:：]/, "wrong"],
  [/^شکل\s*صحیح\s*[:：]/, "right"],
  [/^(?:نکته|توجه|مهم)\s*[:：]/, "note"],
  [/^(?:معنی|ساختار|مثال|مثال‌های\s*بیشتر)\s*[:：]/, "info"],
];

/* ---------- lesson-only interactive pieces ---------- */
type LessonUi = { taskKey: string; command: { id: number; open: boolean } };
const LessonContext = createContext<LessonUi>({ taskKey: "", command: { id: 0, open: true } });
const TASK_STORE = "epMdTasks:";
const faDigits = (value: number) => String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]!);

/** A checklist you can tick. Ticks are remembered on this device per lesson; they do not change the lesson's own progress data. */
function TaskList({ nodes, listKey }: { nodes: MarkdownListItem[]; listKey: string }) {
  const { taskKey } = useContext(LessonContext);
  const items = nodes.map((node) => { const match = node.text.match(/^\[( |x|X)\]\s*(.*)$/)!; return { id: hashTask(match[2]!), text: match[2]!, initial: match[1] !== " " }; });
  const storageKey = taskKey ? `${TASK_STORE}${taskKey}` : "";
  const [checked, setChecked] = useState<Record<string, boolean>>(() => Object.fromEntries(items.map((item) => [item.id, item.initial])));
  useEffect(() => {
    if (!storageKey) return;
    try { const saved = JSON.parse(localStorage.getItem(storageKey) ?? "{}")?.[listKey]; if (saved && typeof saved === "object") setChecked((current) => ({ ...current, ...saved })); } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, listKey]);
  const toggle = (item: { id: string; initial: boolean }) => setChecked((current) => {
    const next = { ...current, [item.id]: !(current[item.id] ?? item.initial) };
    if (storageKey) { try { const all = JSON.parse(localStorage.getItem(storageKey) ?? "{}") ?? {}; localStorage.setItem(storageKey, JSON.stringify({ ...all, [listKey]: next })); } catch { /* storage unavailable */ } }
    return next;
  });
  const isOn = (item: { id: string; initial: boolean }) => checked[item.id] ?? item.initial; // new/edited items fall back to the Markdown's own [x]
  const done = items.filter(isOn).length;
  return <div className="lesson-tasks">
    <div className="lesson-tasks-head" role="status"><ListChecks className="size-4" aria-hidden="true" /><span>{faDigits(done)} از {faDigits(items.length)} انجام شد</span><span className="lesson-tasks-bar" aria-hidden="true"><i style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} /></span></div>
    <ul className="md-list m-0 list-none space-y-1 p-0">
      {items.map((item) => <li key={item.id} className="md-task min-w-0 break-words leading-7" data-checked={isOn(item) ? "true" : "false"} dir={direction(item.text)}>
        <button type="button" role="checkbox" aria-checked={isOn(item)} onClick={() => toggle(item)} className="md-task-btn">
          <span className="md-task-box" aria-hidden="true">{isOn(item) ? "✓" : ""}</span>
          <span className="md-task-text min-w-0"><InlineMarkdown value={item.text} /></span>
        </button>
      </li>)}
    </ul>
  </div>;
}

function SpeakButton({ text, label }: { text: string; label?: string }) {
  if (!speechSupported()) return null;
  return <button type="button" onClick={() => speak(text.replace(/[*_`]/g, ""))} className="lesson-speak" aria-label={label ?? "پخش تلفظ"} title="پخش تلفظ"><Volume2 className="size-3.5" aria-hidden="true" /></button>;
}

/** Tap-to-flip cards (Anki style): English front, Persian back. */
function FlashCards({ cards }: { cards: Array<{ front: string; back: string }> }) {
  const [flipped, setFlipped] = useState<Record<number, boolean>>({});
  const all = cards.length > 0 && cards.every((_, index) => flipped[index]);
  return <div className="lesson-cards-wrap">
    <div className="lesson-cards-bar"><span>{faDigits(cards.length)} کارت</span>
      <button type="button" className="lesson-mini-btn" onClick={() => setFlipped(all ? {} : Object.fromEntries(cards.map((_, index) => [index, true])))}><RotateCcw className="size-3.5" aria-hidden="true" /> {all ? "پنهان‌کردن پشت کارت‌ها" : "نمایش پشت همه"}</button></div>
    <div className="lesson-cards">
      {cards.map((card, index) => <div key={index} className="lesson-flip" data-flipped={flipped[index] ? "true" : "false"}>
        <button type="button" className="lesson-flip-face" aria-pressed={Boolean(flipped[index])} onClick={() => setFlipped((current) => ({ ...current, [index]: !current[index] }))}>
          <small>{flipped[index] ? "Back · پشت کارت" : "Front · روی کارت"}</small>
          <span className="lesson-flip-text" dir={direction(flipped[index] ? card.back : card.front)}><InlineMarkdown value={flipped[index] ? card.back : card.front} /></span>
        </button>
        {isEnglishPhrase(card.front) ? <SpeakButton text={card.front} label={`پخش تلفظ کارت ${index + 1}`} /> : null}
      </div>)}
    </div>
  </div>;
}

const ALERT_META: Record<AlertKind, { label: string; Icon: typeof Info }> = {
  note: { label: "نکته", Icon: Info }, tip: { label: "نکتهٔ مفید", Icon: Lightbulb }, important: { label: "مهم", Icon: Star }, warning: { label: "هشدار", Icon: AlertTriangle }, caution: { label: "احتیاط", Icon: ShieldAlert },
};

/** One "##" section as a collapsible tinted card. */
function LessonCard({ id, tone, heading, dir, children }: { id?: string; tone: string; heading: ReactNode; dir: "ltr" | "rtl"; children: ReactNode }) {
  const bodyId = useId();
  const { command } = useContext(LessonContext);
  const [open, setOpen] = useState(true);
  useEffect(() => { if (command.id) setOpen(command.open); }, [command]);
  useEffect(() => {
    if (!id) return;
    const onOpen = (event: Event) => { if ((event as CustomEvent<{ id?: string }>).detail?.id === id) setOpen(true); };
    window.addEventListener("english-passport:open-lesson-section", onOpen);
    return () => window.removeEventListener("english-passport:open-lesson-section", onOpen);
  }, [id]);
  return <section id={id} className="lesson-card scroll-mt-20" data-tone={tone} data-open={open ? "true" : "false"}>
    <h2 className="lesson-card-head min-w-0 break-words">
      <button type="button" className="lesson-card-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((value) => !value)}>
        <span className="min-w-0 flex-1 text-start" dir={dir}>{heading}</span>
        <ChevronDown className="lesson-card-chevron size-5 shrink-0" aria-hidden="true" />
      </button>
    </h2>
    <div id={bodyId} className="lesson-card-body min-w-0" hidden={!open}>{children}</div>
  </section>;
}

function listView(nodes: MarkdownListItem[], ordered: boolean, key: string, lesson: boolean): ReactNode {
  if (lesson && !ordered && nodes.length > 0 && nodes.every((node) => !node.children.length && /^\[( |x|X)\]\s*\S/.test(node.text))) return <TaskList key={key} nodes={nodes} listKey={hashTask(nodes.map((node) => node.text).join("|"))} />;
  const Tag = ordered ? "ol" : "ul";
  // The list's own direction picks the language of the first item, but every row
  // gets symmetric logical (start/end) spacing so RTL and LTR lists look the same.
  const listDirection = direction(nodes[0]?.text ?? "");
  const listClass = ordered
    ? `md-list md-list-ordered ${lesson ? "lesson-ol" : ""} my-2 list-none space-y-1.5`
    : `md-list md-list-bullets ${lesson ? "lesson-ul" : ""} my-2 space-y-1 ps-6 list-disc`;
  return <Tag key={key} dir={listDirection} className={listClass}>
    {nodes.map((node, index) => {
      const task = !ordered ? node.text.match(/^\[( |x|X)\]\s*(.*)$/) : null;
      const text = task ? task[2]! : node.text;
      const itemDir = direction(text);
      if (task) return <li key={`${key}-${index}`} dir={itemDir} className="md-task min-w-0 break-words leading-7" data-checked={task[1] !== " " ? "true" : "false"}>
        <span className="md-task-box" aria-hidden="true">{task[1] !== " " ? "✓" : ""}</span>
        <span className="md-task-text min-w-0"><InlineMarkdown value={text} /></span>
      </li>;
      return <li key={`${key}-${index}`} dir={itemDir} className={ordered ? "md-ol-item min-w-0 break-words leading-7" : "min-w-0 break-words leading-7"}>
        {ordered ? <>
          <span className="md-ol-num" dir="ltr">{node.number || `${index + 1}`}</span>
          <span className="md-ol-text min-w-0"><InlineMarkdown value={text} /></span>
        </> : <InlineMarkdown value={text} />}
        {node.children.length ? listView(node.children, ordered, `${key}-${index}-nested`, lesson) : null}
      </li>;
    })}
  </Tag>;
}

function paragraphView(block: Extract<MarkdownBlock, { type: "paragraph" }>, index: number, lesson: boolean): ReactNode {
  const dir = direction(block.content);
  if (!lesson) return <p key={index} className="grammar-study-paragraph my-2 min-w-0 break-words whitespace-pre-wrap leading-8" dir={dir}><InlineMarkdown value={block.content} /></p>;
  const content = block.content.trim();
  if (/^\*\*زمان\s*[:：][^*]+\*\*$/.test(content)) return <p key={index} className="lesson-time-chip" dir="rtl"><InlineMarkdown value={content} /></p>;
  if (/^\*\*[^*]+\*\*$/.test(content)) return <p key={index} className="lesson-label" dir={dir}><InlineMarkdown value={content} /></p>;
  if (/^`[^`]+`$/.test(content)) return <div key={index} className="lesson-code-line" dir="ltr"><InlineMarkdown value={content} /></div>;
  for (const [pattern, kind] of CALLOUTS) {
    if (pattern.test(content.replace(/^\*\*/, ""))) return <div key={index} className="lesson-callout" data-kind={kind} dir={dir}><InlineMarkdown value={content} /></div>;
  }
  if (dir === "ltr" && !hasPersian(content)) return <p key={index} className="lesson-en min-w-0 break-words" dir="ltr"><InlineMarkdown value={content} /></p>;
  return <p key={index} className="grammar-study-paragraph lesson-fa my-2 min-w-0 break-words whitespace-pre-wrap leading-8" dir={dir}><InlineMarkdown value={content} /></p>;
}

function renderSemantic(block: Exclude<SemanticBlock, MarkdownBlock>, index: number): ReactNode {
  if (block.type === "dialogue") {
    const speakers = [...new Set(block.turns.map((turn) => turn.speaker.toLowerCase()))];
    return <div key={index} className="lesson-dialogue" dir="ltr" role="list" aria-label="مکالمه">
      {block.turns.map((turn, ti) => <div key={ti} role="listitem" className="lesson-bubble" data-side={speakers.indexOf(turn.speaker.toLowerCase()) % 2 ? "b" : "a"}>
        <b className="lesson-bubble-who">{turn.speaker}</b>
        <span className="lesson-bubble-text"><InlineMarkdown value={turn.text} /></span>
        <SpeakButton text={turn.text} label={`پخش جملهٔ ${ti + 1}`} />
      </div>)}
    </div>;
  }
  if (block.type === "cards") return <FlashCards key={index} cards={block.cards} />;
  if (block.type === "chips") return <div key={index} className="lesson-chips" dir="rtl">{block.items.map((item) => <span key={item.label} className="lesson-chip"><small>{item.label}</small><b><TextRuns value={item.value} /></b></span>)}</div>;
  if (block.type === "step") return <div key={index} className="lesson-step" dir="rtl"><span className="lesson-step-no" dir="ltr">{faDigits(Number(block.number))}</span><span className="min-w-0"><small>مرحله {faDigits(Number(block.number))}</small>{block.title ? <b><InlineMarkdown value={block.title} /></b> : null}</span></div>;
  const meta = ALERT_META[block.kind];
  return <div key={index} className="lesson-alert" data-kind={block.kind} dir={direction(block.content)} role="note"><b className="lesson-alert-title"><meta.Icon className="size-4" aria-hidden="true" /> {meta.label}</b><div className="min-w-0 break-words"><InlineMarkdown value={block.content} /></div></div>;
}

function renderBlock(block: SemanticBlock, index: number, lesson = false): ReactNode {
  if (block.type === "dialogue" || block.type === "cards" || block.type === "chips" || block.type === "step" || block.type === "alert") return renderSemantic(block, index);
  if (block.type === "heading") {
    const Tag = `h${block.level}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
    const size = block.level === 1 ? "text-2xl sm:text-3xl" : block.level === 2 ? "text-xl sm:text-2xl" : block.level === 3 ? "text-lg sm:text-xl" : block.level === 4 ? "text-base sm:text-lg" : "text-sm sm:text-base";
    const lessonClass = lesson ? (block.level === 1 ? "lesson-hero" : block.level === 3 ? "lesson-h3" : block.level >= 4 ? "lesson-h4" : "") : "";
    return <Tag key={index} className={`${size} grammar-study-heading ${lessonClass} mt-5 mb-2 min-w-0 break-words font-black`} dir={direction(block.content)}><InlineMarkdown value={block.content} /></Tag>;
  }
  if (block.type === "paragraph") return paragraphView(block, index, lesson);
  if (block.type === "code") return <pre key={index} className="my-3 max-w-full overflow-x-auto rounded-xl bg-foreground/5 p-3 text-left text-xs leading-6" dir="ltr"><code data-language={block.language}>{block.content}</code></pre>;
  if (block.type === "table") {
    const bilingual = block.headers.length >= 2 && block.rows.some((row) => row.slice(1).some((cell) => /[\u0590-\u08ff]/.test(cell))) && block.rows.some((row) => isEnglishPhrase(row[0] || ""));
    return <div
    key={index}
    className={`grammar-study-table-wrap ${lesson ? "lesson-table-wrap" : ""} my-3 min-w-0 max-w-full`}
    dir="ltr"
    role="region"
    aria-label="جدول Markdown؛ برای مشاهده همه ستون‌ها به چپ و راست پیمایش کنید"
    tabIndex={0}
  >
    {/* No per-cell dir attributes: a cell whose direction differs from the scroll
        viewport makes the dialog's scroll lock (react-remove-scroll) mis-compute the
        horizontal scroll range and cancel every horizontal touch/wheel gesture.
        Text direction inside cells is handled with unicode-bidi: plaintext in CSS. */}
    <table className="grammar-study-table min-w-[460px] border-collapse text-sm" dir="ltr">
      <thead className="bg-foreground/[0.06]"><tr>{block.headers.map((cell, i) => <th key={i} className="border-b border-border px-3 py-2 font-bold" style={{ textAlign: block.alignments[i] === "start" ? undefined : block.alignments[i] }}><InlineMarkdown value={cell} /></th>)}</tr></thead>
      <tbody>{block.rows.map((row, ri) => <tr key={ri} className="even:bg-foreground/[0.025]">{block.headers.map((_, ci) => <td key={ci} className="max-w-sm border-b border-border/60 px-3 py-2 align-top break-words" style={{ textAlign: block.alignments[ci] === "start" ? undefined : block.alignments[ci] }}><InlineMarkdown value={row[ci] || ""} />{lesson && ci === 0 && bilingual && isEnglishPhrase(row[ci] || "") ? <SpeakButton text={row[ci] || ""} label={`پخش تلفظ: ${row[ci]}`} /> : null}</td>)}</tr>)}</tbody>
    </table>
  </div>;
  }
  if (block.type === "rule") return lesson ? null : <hr key={index} className="my-5 border-border" />;
  if (block.type === "spacer") return <div key={index} className="grammar-study-spacer" aria-hidden="true" />;
  if (block.type === "quote") return <blockquote key={index} className="grammar-study-callout my-3 min-w-0 rounded-xl border-r-4 border-primary bg-primary/5 px-3 py-3 text-sm leading-7" dir={direction(block.content)}><InlineMarkdown value={block.content} /></blockquote>;
  if (block.type === "example") return <div key={index} className="grammar-study-example my-3 min-w-0 overflow-hidden rounded-xl border border-success/30 bg-success/5 px-3 py-3"><b className="grammar-study-label mb-1 block text-xs uppercase tracking-wide text-success">Example / مثال</b><div dir="ltr" className="grammar-study-example-en min-w-0 break-words text-left leading-7"><InlineMarkdown value={block.content} /></div></div>;
  if (block.type === "note") return <div key={index} className="grammar-study-note my-3 min-w-0 rounded-xl bg-foreground/[0.045] px-3 py-3 text-sm leading-7"><b className="mb-1 block">نکته</b><div className="min-w-0 break-words" dir={direction(block.content)}><InlineMarkdown value={block.content} /></div></div>;
  if (block.type === "translation") return <div key={index} className="grammar-study-translation my-3 min-w-0 rounded-xl bg-primary/5 px-3 py-3 text-sm leading-7"><b className="mb-1 block text-primary">ترجمه</b><div dir="rtl" className="min-w-0 break-words"><InlineMarkdown value={block.content} /></div></div>;
  if (block.type === "list") return listView(block.items, block.ordered, `list-${index}`, lesson);
  return <div key={index} className="my-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/15 bg-primary/5 px-3 py-2 text-sm">
    <span className="rounded-full bg-primary/15 px-2.5 py-1 font-black text-primary" dir="ltr">{block.level}</span>
    {block.day && block.total ? <><span className="font-semibold">Listening + Speaking</span><span className="mr-auto text-xs text-muted-foreground">روز {block.day} از {block.total}</span></> : null}
  </div>;
}

/** A node injected into the "lesson" variant right after the sub-section whose heading matches. */
export type LessonSlot = { heading: string; node: ReactNode };
const normalizeHeading = (value: string) => value.replace(/[\u200c\u200e\u200f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Colourful lesson layout: every "##" section becomes its own tinted card with a coloured header.
 * Optional slots add a node (e.g. a copy button) at the end of the sub-section whose heading contains slot.heading. */
function renderLesson(blocks: SemanticBlock[], slots: LessonSlot[] = [], opts: { hideSections?: string[]; sectionIdPrefix?: string; sections?: Array<{ id: string; title: string; tone: string }> } = {}): ReactNode[] {
  type Item = { block: SemanticBlock; index: number } | { node: ReactNode; key: string };
  const out: ReactNode[] = [];
  let group: { head: Extract<MarkdownBlock, { type: "heading" }>; body: Item[]; start: number; no: number } | null = null;
  let cardNo = 0;
  let hiding = false;
  const hidden = (opts.hideSections ?? []).map(normalizeHeading).filter(Boolean);
  let order = 0;
  let open: Array<{ level: number; node: ReactNode; key: string }> = [];
  const used = new Set<number>();
  const emit = (item: Item) => {
    if (group) group.body.push(item);
    else out.push("node" in item ? <div key={item.key} className="min-w-0">{item.node}</div> : renderBlock(item.block, item.index, true));
  };
  const closeOpen = (level: number) => {
    const closing = open.filter((entry) => entry.level >= level);
    open = open.filter((entry) => entry.level < level);
    closing.forEach((entry) => emit({ node: entry.node, key: entry.key }));
  };
  const flush = () => {
    if (!group) return;
    const g = group; group = null;
    const tone = toneFor(g.head.content, order++);
    const sectionId = opts.sectionIdPrefix ? `${opts.sectionIdPrefix}${g.no}` : undefined;
    if (sectionId) opts.sections?.push({ id: sectionId, title: g.head.content, tone });
    out.push(<LessonCard key={`card-${g.start}`} id={sectionId} tone={tone} dir={direction(g.head.content)} heading={<InlineMarkdown value={g.head.content} />}>
      {g.body.map((item) => "node" in item ? <div key={item.key} className="min-w-0">{item.node}</div> : renderBlock(item.block, item.index, true))}
    </LessonCard>);
  };
  blocks.forEach((block, index) => {
    if (block.type === "heading" && block.level <= 2) hiding = false; // a new "#"/"##" section ends a hidden one
    if (hiding) return;
    if (block.type === "heading") {
      closeOpen(block.level);
      const heading = normalizeHeading(block.content);
      if (block.level === 2 && hidden.some((h) => heading.includes(h))) { flush(); hiding = true; return; } // section dropped on purpose (e.g. a table duplicated elsewhere)
      slots.forEach((slot, slotIndex) => {
        if (used.has(slotIndex) || !slot.heading) return;
        if (heading.includes(normalizeHeading(slot.heading))) { used.add(slotIndex); open.push({ level: block.level, node: slot.node, key: `slot-${slotIndex}` }); }
      });
      if (block.level === 2) { flush(); group = { head: block, body: [], start: index, no: cardNo++ }; return; }
    }
    emit({ block, index });
  });
  closeOpen(0);
  flush();
  return out;
}

/** Sticky section navigation for long lessons: follows your scrolling (current section highlighted and kept in view), jumps on tap,
 * and collapses / expands every card. */
function LessonNav({ sections, onCommand }: { sections: Array<{ id: string; title: string; tone: string }>; onCommand: (open: boolean) => void }) {
  const [active, setActive] = useState(0);
  const navRef = useRef<HTMLElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const lockUntil = useRef(0);
  const ids = sections.map((section) => section.id).join("|");
  const reduceMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Scroll-spy: the nearest scrolling ancestor (the viewer body) drives which pill is current.
  useEffect(() => {
    const first = document.getElementById(ids.split("|")[0] ?? "");
    if (!first) return;
    let scroller: HTMLElement | null = first.parentElement;
    while (scroller && scroller !== document.body) { const overflow = getComputedStyle(scroller).overflowY; if ((overflow === "auto" || overflow === "scroll") && scroller.scrollHeight > scroller.clientHeight) break; scroller = scroller.parentElement; }
    const root = scroller && scroller !== document.body ? scroller : null;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (Date.now() < lockUntil.current) return; // a tap just asked for a specific section; don't fight the smooth scroll
      const elements = ids.split("|").map((id) => document.getElementById(id));
      if (elements.some((element) => !element)) return;
      const top = root ? root.getBoundingClientRect().top : 0;
      const threshold = top + (navRef.current?.offsetHeight ?? 0) + 24;
      const atBottom = root ? root.scrollHeight > root.clientHeight + 8 && root.scrollTop + root.clientHeight >= root.scrollHeight - 2 : window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const next = activeSectionIndex(elements.map((element) => element!.getBoundingClientRect().top), threshold, atBottom);
      if (next >= 0) setActive((current) => current === next ? current : next);
    };
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    (root ?? window).addEventListener("scroll", onScroll, { passive: true });
    update();
    return () => { (root ?? window).removeEventListener("scroll", onScroll); if (frame) window.cancelAnimationFrame(frame); };
  }, [ids]);

  // Keep the current pill visible: centre it inside the strip (sideways only, the page itself is not moved).
  useEffect(() => {
    const strip = stripRef.current, pill = strip?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!strip || !pill) return;
    const stripBox = strip.getBoundingClientRect(), pillBox = pill.getBoundingClientRect();
    const delta = pillBox.left + pillBox.width / 2 - (stripBox.left + stripBox.width / 2);
    if (Math.abs(delta) > 2) strip.scrollBy({ left: delta, behavior: reduceMotion() ? "auto" : "smooth" });
  }, [active]);

  const jump = (id: string, index: number) => {
    setActive(index);
    lockUntil.current = Date.now() + 900;
    window.dispatchEvent(new CustomEvent("english-passport:open-lesson-section", { detail: { id } }));
    const target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
  };
  return <nav className="lesson-nav" aria-label="فهرست بخش‌های درس" ref={navRef}>
    {/* The viewer is a modal dialog whose scroll lock cancels sideways swipes; escapeScrollLock keeps them native here (same fix as the player sheet). */}
    <div className="lesson-nav-scroll" ref={(element) => { stripRef.current = element; return escapeScrollLock(element); }} role="group" aria-label="بخش‌ها">
      {sections.map((section, index) => <button key={section.id} type="button" className="lesson-nav-pill" data-tone={section.tone} data-index={index} aria-current={index === active ? "location" : undefined} onClick={() => jump(section.id, index)} title={section.title}>
        <span className="lesson-nav-dot" aria-hidden="true" /><span className="lesson-nav-label" dir="auto">{section.title.split(/\s[—–-]\s/)[0]?.trim() || `بخش ${index + 1}`}</span>
      </button>)}
    </div>
    <div className="lesson-nav-actions">
      <button type="button" className="lesson-mini-btn" onClick={() => onCommand(false)}>جمع‌کردن همه</button>
      <button type="button" className="lesson-mini-btn" onClick={() => onCommand(true)}>باز کردن همه</button>
    </div>
  </nav>;
}

function LessonView({ blocks, slots, hideSections, sectionIdPrefix, taskKey }: { blocks: MarkdownBlock[]; slots?: LessonSlot[]; hideSections?: string[]; sectionIdPrefix?: string; taskKey?: string }) {
  const [command, setCommand] = useState({ id: 0, open: true });
  const semantic = useMemo(() => enhanceBlocks(blocks), [blocks]);
  const sections: Array<{ id: string; title: string; tone: string }> = [];
  const cards = renderLesson(semantic, slots, { hideSections, sectionIdPrefix, sections });
  const context = useMemo(() => ({ taskKey: taskKey ?? "", command }), [taskKey, command]);
  return <LessonContext.Provider value={context}>
    {sections.length >= 3 ? <LessonNav sections={sections} onCommand={(open) => setCommand((current) => ({ id: current.id + 1, open }))} /> : null}
    {cards}
  </LessonContext.Provider>;
}

/** Shared Markdown renderer for roadmap notes, grammar, note libraries and study content. */
export function MarkdownPreview({ value, asteriskLists = false, preserveBlankLines = false, variant = "plain", slots, hideSections, sectionIdPrefix, taskKey }: { value: string; asteriskLists?: boolean; preserveBlankLines?: boolean; variant?: "plain" | "lesson"; slots?: LessonSlot[]; hideSections?: string[]; sectionIdPrefix?: string; taskKey?: string }) {
  const blocks = parseMarkdownBlocks(value, { asteriskLists, preserveBlankLines });
  if (variant === "lesson") return <div className="study-copy lesson-copy min-w-0 max-w-full leading-8"><LessonView blocks={blocks} slots={slots} hideSections={hideSections} sectionIdPrefix={sectionIdPrefix} taskKey={taskKey} /></div>;
  return <div className="study-copy min-w-0 max-w-full leading-8">{blocks.map((block, index) => renderBlock(block, index))}</div>;
}

export type SubtitlePreviewRow = { en: string; fa: string; start?: string; end?: string };
/** Original English Passport subtitle display: LTR/RTL columns, five-line previews and expand controls. */
export function SubtitleTablePreview({ rows }: { rows: SubtitlePreviewRow[] }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  if (!rows.length) return <p className="text-sm text-muted-foreground">جدول زیرنویسی برای نمایش وجود ندارد.</p>;
  return <div className="my-3 min-w-0 max-w-full overflow-hidden rounded-xl border border-border">
    <div className="max-w-full overflow-x-auto overscroll-x-contain" dir="ltr" style={{ WebkitOverflowScrolling: "touch" }}>
      <table className="subtitle-legacy-table w-max min-w-full border-collapse text-sm" dir="ltr"><thead><tr><th>#</th><th>English</th><th dir="rtl">فارسی</th></tr></thead><tbody>{rows.map((row, index) => {
        const enLong = row.en.replace(/\r/g, "").split(/\s+/).filter(Boolean).join(" ").length > 64 || row.en.split("\n").length > 5;
        const faLong = row.fa.replace(/\r/g, "").split(/\s+/).filter(Boolean).join(" ").length > 48 || row.fa.split("\n").length > 5;
        const enOpen = Boolean(expanded[`${index}-en`]); const faOpen = Boolean(expanded[`${index}-fa`]);
        return <tr key={index} className={!row.en ? "subtitle-legacy-row-fa-only" : !row.fa ? "subtitle-legacy-row-en-only" : "subtitle-legacy-row-matched"}><td className="subtitle-legacy-number">{index + 1}{row.start || row.end ? <small dir="ltr">{row.start || ""}{row.end ? `–${row.end}` : ""}</small> : null}</td>
          <td className={`subtitle-legacy-en ${!row.en ? "subtitle-legacy-missing" : ""}`}><div className={!enOpen && enLong ? "subtitle-legacy-clamp-en" : "subtitle-legacy-text"}>{row.en || <span className="opacity-40">—</span>}</div>{enLong ? <button type="button" className="subtitle-legacy-more" aria-expanded={enOpen} onClick={() => setExpanded((old) => ({ ...old, [`${index}-en`]: !old[`${index}-en`] }))}>{enOpen ? "نمایش کمتر" : "نمایش کامل"}</button> : null}</td>
          <td className={`subtitle-legacy-fa ${!row.fa ? "subtitle-legacy-missing" : ""}`}><div className={!faOpen && faLong ? "subtitle-legacy-clamp-fa" : "subtitle-legacy-text"}>{row.fa || <span className="opacity-40">—</span>}</div>{faLong ? <button type="button" className="subtitle-legacy-more" aria-expanded={faOpen} onClick={() => setExpanded((old) => ({ ...old, [`${index}-fa`]: !old[`${index}-fa`] }))}>{faOpen ? "نمایش کمتر" : "نمایش کامل"}</button> : null}</td>
        </tr>;
      })}</tbody></table>
    </div>
    <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">برای دیدن تمام ستون‌ها، جدول را افقی جابه‌جا کنید. متن‌های بلند با «نمایش کامل» باز می‌شوند.</p>
  </div>;
}
