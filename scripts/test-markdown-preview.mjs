import assert from "node:assert/strict";
import fs from "node:fs";
import { parseInlineMarkdown, parseMarkdownBlocks } from "../src/lib/markdown.ts";

const lesson = `### روز اول — ارزیابی اولیه و شروع مکالمه انگلیسی

A1Listening + Speakingروز ۱ از ۱۸۰

امروز قرار نیست فقط چند کلمه حفظ کنی. می‌خواهیم از همان روز اول مغزت را به شنیدن، جمله‌سازی و صحبت‌کردن به انگلیسی عادت بدهیم.

موضوع امروز: Introducing Yourself — معرفی خودت

![Master English pronunciation with these practical tips](https://images.openai.com/static-rsc-4/example-one.png?purpose=fullsize)

### برنامه امروز — ۱۸۰ دقیقه

| تمرین | زمان |
| --- | --- |
| Listening | ۳۵ دقیقه |
| آموزش و تحلیل جملات | ۲۰ دقیقه |

### سؤالات درک مطلب

1. Where does Daniel live?

London

Berlin

2. What is his job?

Teacher

Civil engineer

### نکات امروز

* بار اول فقط گوش بده؛ لازم نیست همه کلمات را بفهمی.

* بار دوم: به شغل، محل زندگی و سرگرمی‌ها توجه کن.

* بار سوم: متن را ببین و کلمات ناآشنا را پیدا کن.

**نکته مهم:** بعد از \`enjoy\` اگر فعل بیاوری، معمولاً از شکل \`-ing\` استفاده می‌کنی.

* I enjoy camping.
* I enjoy exercising.

![Mastering Pronunciation in American English A Practical Guide](https://images.openai.com/static-rsc-4/example-two.png?purpose=fullsize)

[منبع آموزشی](https://www.example.com/lesson)

---
`;

const blocks = parseMarkdownBlocks(lesson, { asteriskLists: true });
assert.ok(blocks.some((block) => block.type === "heading" && block.level === 3 && block.content.includes("روز اول")));
assert.ok(blocks.some((block) => block.type === "meta" && block.level === "A1" && block.day === "۱" && block.total === "۱۸۰"));
assert.equal(blocks.filter((block) => block.type === "table").length, 1);
const bulletLists = blocks.filter((block) => block.type === "list" && !block.ordered);
assert.equal(bulletLists.length, 2, "both asterisk bullet groups are parsed");
assert.equal(bulletLists.reduce((sum, block) => sum + block.items.length, 0), 5);
const numbered = blocks.filter((block) => block.type === "list" && block.ordered);
assert.equal(numbered.length, 2, "each question number is preserved around its answer choices");
assert.deepEqual(numbered.map((block) => block.items[0].number), ["1", "2"]);
const duplicatedNumber = parseMarkdownBlocks("1. 1.How old is Daniel?");
assert.equal(duplicatedNumber[0]?.type, "list");
assert.equal(duplicatedNumber[0]?.type === "list" ? duplicatedNumber[0].items[0]?.text : "", "How old is Daniel?", "a manually repeated list number is removed from the item text");
const englishList = parseMarkdownBlocks("1. Where does Daniel live?\n2. What does he do?");
assert.equal(englishList[0]?.type === "list" ? englishList[0].items[1]?.text : "", "What does he do?", "English ordered list item text remains intact");
assert.equal(blocks.filter((block) => block.type === "rule").length, 1);

const imageParts = blocks.filter((block) => block.type === "paragraph").flatMap((block) => parseInlineMarkdown(block.content)).filter((part) => part.type === "image");
assert.equal(imageParts.length, 2, "both Markdown images are parsed as bounded image tokens");
assert.ok(imageParts.every((part) => part.src.startsWith("https://")));
const visibleInlineText = blocks.filter((block) => block.type === "paragraph").flatMap((block) => parseInlineMarkdown(block.content)).filter((part) => part.type === "text").map((part) => part.value).join(" ");
assert.ok(!visibleInlineText.includes("images.openai.com"), "image URLs do not leak as raw visible paragraph text");

const inline = parseInlineMarkdown("**bold** *italic* ~~strike~~ `enjoy` [link](https://example.com) and 1\\.");
assert.deepEqual(inline.map((part) => part.type), ["bold", "text", "italic", "text", "strike", "text", "code", "text", "link", "text", "text"]);
assert.equal(inline.filter((part) => part.type === "text").map((part) => part.value).join("").trim().endsWith("1."), true, "escaped punctuation displays without the Markdown escape slash");
const unsafe = parseInlineMarkdown("![bad](javascript:alert(1)) [bad](javascript:alert(1))");
assert.ok(unsafe.every((part) => part.type !== "image" && part.type !== "link"), "unsafe non-http URLs are never rendered as active media or links");
const legacyNote = parseMarkdownBlocks("* نکته قدیمی برای گرامر");
assert.equal(legacyNote[0]?.type, "note", "the existing single-asterisk note convention is preserved by default");
const oneMarkdownBullet = parseMarkdownBlocks("* یک مورد فهرست", { asteriskLists: true });
assert.equal(oneMarkdownBullet[0]?.type, "list", "day notes can opt into even a single standard Markdown asterisk bullet");


const classicGrammar = parseMarkdownBlocks([
  "## زمان حال ساده",
  "EXAMPLE: She works in an office.",
  "",
  "* نکته: برای سوم‌شخص مفرد به فعل s اضافه می‌شود.",
  "",
  "ترجمه: او در یک دفتر کار می‌کند.",
  "",
  "! نکته مهم: بعد از does فعل ساده می‌آید.",
  "",
  "> قانون: در سؤال از does استفاده کن.",
  "",
  "| English | Persian |",
  "| :--- | ---: |",
  "| She works | او کار می‌کند |",
  "",
  "- Parent",
  "  - Child"
].join("\n"), { preserveBlankLines: true });
assert.ok(classicGrammar.some((block) => block.type === "example"), "legacy EXAMPLE marker renders as an example block");
assert.ok(classicGrammar.some((block) => block.type === "note" && block.content.startsWith("نکته:")), "legacy asterisk note marker remains a note, not a list");
assert.ok(classicGrammar.some((block) => block.type === "translation"), "legacy Persian translation marker renders as a translation block");
assert.ok(classicGrammar.some((block) => block.type === "quote"), "legacy rule marker remains a callout");
assert.ok(classicGrammar.some((block) => block.type === "spacer"), "optional blank-line preservation restores classic reading rhythm");
const classicTable = classicGrammar.find((block) => block.type === "table");
assert.deepEqual(classicTable?.alignments, ["left", "right"], "Markdown table alignment markers are retained");
const nested = classicGrammar.find((block) => block.type === "list" && !block.ordered);
assert.equal(nested?.items[0]?.children[0]?.text, "Child", "nested list hierarchy is retained");

const css = fs.readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const markdownRenderer = fs.readFileSync(new URL("../src/components/markdown-preview.tsx", import.meta.url), "utf8");
assert.match(markdownRenderer, /className=\{`grammar-study-table-wrap[^`]*`\}[\s\S]*?role="region"[\s\S]*?tabIndex=\{0\}/, "every shared Markdown table is placed in a keyboard-accessible scroll region");
assert.match(markdownRenderer, /aria-label="جدول Markdown؛ برای مشاهده همه ستون‌ها به چپ و راست پیمایش کنید"/, "table scroll region has an accessible Persian description");
assert.match(css, /\.grammar-study-table-wrap\s*\{[^}]*width:100%[^}]*min-width:0[^}]*max-width:100%[^}]*overflow-x:auto[^}]*overflow-y:hidden/s, "Markdown tables scroll horizontally inside a width-bounded wrapper");
assert.match(css, /overscroll-behavior-x:contain[\s\S]*?-webkit-overflow-scrolling:touch[\s\S]*?touch-action:pan-x pan-y/, "horizontal table gestures stay inside the table viewport and work with touch");
assert.match(css, /\.study-copy \.grammar-study-table\s*\{[^}]*width:max-content[^}]*min-width:100%[^}]*max-width:none/s, "wide Markdown tables retain their full intrinsic width instead of being clipped to the viewport");
assert.match(css, /\.study-copy \.grammar-study-table th,[\s\S]*?overflow-wrap:anywhere/, "wide bilingual table cells remain readable without forcing page overflow");
assert.match(css, /\.study-copy \.markdown-image\s*\{[^}]*max-width:100%[^}]*max-height:/s, "images are bounded to the preview viewport");
const planPage = fs.readFileSync(new URL("../src/components/plan-pages.tsx", import.meta.url), "utf8");
assert.match(planPage, /<Eye\s+className=.*پیش‌نمایش/s, "a dedicated preview action exists beside edit/view");
assert.match(planPage, /startMode="preview"/, "full-day content uses the shared Markdown viewer in preview mode");
assert.match(planPage, /onSave=\{\(content\) => \{ update\(\(s\) => \(\{ \.\.\.s, dayContent: \{ \.\.\.s\.dayContent, \[key\]: content \} \}\)\); \}\}/, "full-day editor persists through the existing plan store");
assert.match(planPage, /h-\[42dvh\].*max-h-\[58dvh\].*text-base.*sm:text-sm/, "the editor height is bounded and uses readable mobile text sizing");
assert.match(planPage, /markdownNoteExcerpt\(note\.content\)/, "note cards show a compact plain-text excerpt instead of raw Markdown URLs");
assert.match(planPage, /dayContent:\s*\{ \.\.\.s\.dayContent, \[key\]: content \}/, "full-day content saves independently by day");
assert.match(planPage, /const rawSource = state\.dayContent\[key\]\?\.trim\(\) \|\| dayMarkdown/, "daily summary is extracted from full-day content");
assert.match(planPage, /structured\?\.type === "english_lesson"[\s\S]*structured\.content\?\.markdown/, "structured lesson JSON is converted to readable summary source");
const contentViewer = fs.readFileSync(new URL("../src/components/content-viewer.tsx", import.meta.url), "utf8");
assert.match(contentViewer, /isStructuredDayLesson\(draft\) \? <StructuredDayLesson source=\{draft\} onChangeSource=/, "structured JSON uses the dedicated lesson layout inside the shared content viewer");
const structuredLesson = fs.readFileSync(new URL("../src/components/structured-day-lesson.tsx", import.meta.url), "utf8");
assert.match(structuredLesson, /<MarkdownPreview value=\{string\(content\.markdown\)\} variant="lesson"(?: (?:slots|hideSections|sectionIdPrefix|taskKey)=\{[^}]+\})* \/>/, "structured lesson body still uses the central Markdown renderer");
assert.match(structuredLesson, /copy_text/, "structured lesson supports copy_text buttons");
assert.match(structuredLesson, /resourceLinks/, "structured lesson renders the resources section");
assert.match(structuredLesson, /goToSection/, "schedule rows jump to their lesson section");
assert.match(structuredLesson, /hideSections/, "duplicate schedule table is hidden when the schedule panel is shown");
assert.match(structuredLesson, /objectives\.map|objectives\.length/, "learning objectives are rendered from the schema");
assert.match(structuredLesson, /schedule\.map|schedule\.length/, "daily schedule is rendered from the schema");
assert.match(structuredLesson, /exercises\.map|exercises\.length/, "exercise questions and prompts are rendered from the schema");
assert.match(structuredLesson, /className="structured-day-prompts[^"]*"[\s\S]*?dir=\{direction\(prompt\)\}[\s\S]*?lesson-prompt-row/, "structured prompts render as per-row, direction-aware numbered rows with symmetric logical spacing");
assert.match(structuredLesson, /flex min-w-0 items-start gap-3[^>]*text-sm font-semibold/, "structured exercise question numbers align with prompt direction");
assert.match(markdownRenderer, /dir=\{listDirection\} className=\{listClass\}/, "shared Markdown lists take their direction from their content language");
assert.match(markdownRenderer, /className="md-ol-num"[\s\S]*?className="md-ol-text/, "ordered list markers sit in their own badge with a direction-aware gap to the sentence");
assert.match(structuredLesson, /saveAnswer|userData:.*answers/, "exercise answers update the structured lesson draft");
assert.match(structuredLesson, /toggleActivity|completedActivities/, "activity checklist updates the structured lesson progress");
assert.match(planPage, /grid grid-cols-3 gap-1\.5/, "day note actions stay in one compact horizontal row");
assert.doesNotMatch(planPage, /افزودن عبارت دلخواه به لایتنر|addSpeakingToLeitner|addPhraseToLeitner/, "day-specific Leitner controls are removed");
assert.match(planPage, /grid grid-cols-2 gap-2"><Button className="min-w-0 px-2 text-xs sm:text-sm" disabled={!unlocked}/, "finish-day and next-day actions share a responsive row");
assert.match(planPage, /<MarkdownPreview value=\{noteDraft\.content\} asteriskLists \/>/, "the full lesson Markdown mode is enabled for daily note preview");

console.log("PASS | headings and merged level/day metadata");
console.log("PASS | Markdown tables, RTL/LTR ordered-list indentation, duplicate numbering cleanup, and asterisk bullets");
console.log("PASS | both external Markdown images render as image tokens without exposing raw URLs");
console.log("PASS | emphasis, inline code, links, and escaped punctuation");
console.log("PASS | unsafe URLs are rejected and legacy asterisk notes remain callouts outside roadmap Markdown mode");
console.log("PASS | preview action, read-only preview dialog, and bounded editor sizing");
console.log("PASS | classic grammar markers, table alignment, nested lists, and blank-line rhythm");
console.log("PASS | structured English lesson JSON, objectives, schedule, direction-aware exercise prompts, and shared Markdown body");
console.log("14/14 Markdown preview integration checks passed.");

// --- Regression guards for the table-scroll / list-spacing / lesson-layout fixes ---
for (const source of [contentViewer, planPage]) {
  assert.match(source, /<DialogContent dir="ltr" className=(?:"|\{`)content-viewer/, "dialog lock root is LTR so horizontal swipes/wheel on tables are not cancelled by react-remove-scroll");
  assert.match(source, /<div dir="rtl" className="contents">/, "RTL layout lives on an inner display:contents wrapper");
}
const markdownTableSource = markdownRenderer.slice(0, markdownRenderer.indexOf("export type SubtitlePreviewRow"));
assert.ok(!/<th[ >][^>]*\sdir=/.test(markdownTableSource) && !/<td[ >][^>]*\sdir=/.test(markdownTableSource), "table cells carry no per-cell dir attribute (bidi is resolved with unicode-bidi: plaintext)");
assert.match(css, /\.study-copy \.grammar-study-table th,\s*\.study-copy \.grammar-study-table td\s*\{[^}]*unicode-bidi:plaintext/, "cell text direction is resolved in CSS");
assert.match(css, /\.study-copy \.md-ol-item\s*\{[^}]*display:flex[^}]*padding-inline/, "numbered sentences use symmetric logical padding for RTL and LTR");
assert.match(markdownRenderer, /variant === "lesson"/, "colourful lesson variant is available");
assert.match(markdownRenderer, /md-task-box/, "Markdown task items render as checkboxes instead of literal [ ]");
assert.match(css, /\.lesson-card\[data-tone="amber"\]/, "lesson cards have per-section colour tones");
console.log("PASS: table scroll, list spacing and lesson layout guards");

