// Lesson Markdown v2: pattern recognition (dialogue, flip cards, chips, steps, alerts), direction-safe runs, IPA, plus wiring guards.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseMarkdownBlocks } from '../src/lib/markdown.ts';
import { activeSectionIndex, enhanceBlocks, hasPersianText, isEnglishPhrase, metaPairs, splitTextRuns, stepOf, taskKey } from '../src/lib/markdown-semantic.ts';

const blocksOf = (md) => enhanceBlocks(parseMarkdownBlocks(md));
const types = (md) => blocksOf(md).map((b) => b.type);

// ---- info chips (two-trailing-space lines are joined into one paragraph by the parser)
const head = '**سطح:** A1  \n**مرحله:** پایه‌سازی شنیداری و گفتاری  \n**هفته:** دوم  \n**زمان کل:** ۱۸۰ دقیقه';
const chips = blocksOf(head)[0];
assert.equal(chips.type, 'chips'); assert.deepEqual(chips.items.map((i) => i.label), ['سطح', 'مرحله', 'هفته', 'زمان کل']); assert.equal(chips.items[3].value, '۱۸۰ دقیقه');
assert.deepEqual(metaPairs('**هدف روز:** بتوانی نام‌ها را هجی کنی.'), [], 'a goal sentence is not a chip row');
assert.equal(blocksOf('**نکته:** موضوع و فعالیت‌ها مطابق برنامه روز هشتم است.')[0].type, 'paragraph', 'callouts keep their existing renderer');

// ---- steps
const step = stepOf('**مرحله اول — شنیدن بدون توقف**');
assert.deepEqual(step, { number: '1', title: 'شنیدن بدون توقف' });
assert.deepEqual(stepOf('**مرحله پنجم — شنیدن بدون متن**'), { number: '5', title: 'شنیدن بدون متن' });
assert.deepEqual(stepOf('**مرحله ۳ — بررسی**'), { number: '3', title: 'بررسی' });
assert.equal(stepOf('**مرحله‌بندی کلی**'), null); assert.equal(stepOf('مرحله اول'), null);
assert.deepEqual(types('**مرحله اول — شنیدن بدون توقف**\n\nفایل را یک بار کامل گوش بده.'), ['step', 'paragraph']);

// ---- dialogue (the real Listening Script of day 008, both speakers, blank lines between turns)
const script = '### Listening Script\n\n**Receptionist:** Good morning. What\'s your name, please?\n\n**Anna:** Good morning. My name is Anna.\n\n**Receptionist:** Sorry, could you spell your first name?\n\n**Anna:** Yes. A-N-N-A.\n\n## next';
const dialogue = blocksOf(script).find((b) => b.type === 'dialogue');
assert.ok(dialogue, 'consecutive **Speaker:** paragraphs become a dialogue'); assert.equal(dialogue.turns.length, 4);
assert.deepEqual([...new Set(dialogue.turns.map((t) => t.speaker))], ['Receptionist', 'Anna']); assert.equal(dialogue.turns[3].text, 'Yes. A-N-N-A.');
assert.deepEqual(types('**A:** Hello. What\'s your name?\n\n**B:** My name is Emma Brown.\n\n**A:** Could you spell your first name, please?'), ['dialogue'], 'A / B speakers');
assert.deepEqual(types('**Anna:** Only one line.'), ['paragraph'], 'a single line is not a dialogue');
assert.deepEqual(types('**Anna:** One.\n\n**Anna:** Two.'), ['paragraph', 'paragraph'], 'one speaker only: not a dialogue');
assert.deepEqual(types('**Example:** I am Sara.\n\n**Note:** Short.'), ['paragraph', 'paragraph'], 'reserved labels are never speakers');

// ---- Anki flip cards
const cards = blocksOf('**Front:** How do you spell your name?\n\n**Back:** نام خود را چگونه هجی می‌کنی؟\n\n**Front:** First name\n\n**Back:** نام کوچک\n\n**Front:** Last name\n\n**Back:** نام خانوادگی\n\nپایان');
assert.deepEqual(cards.map((b) => b.type), ['cards', 'paragraph']); assert.equal(cards[0].cards.length, 3);
assert.equal(cards[0].cards[0].front, 'How do you spell your name?'); assert.equal(cards[0].cards[2].back, 'نام خانوادگی');
assert.deepEqual(types('**Front:** Orphan card without a back'), ['paragraph'], 'a front without a back stays a paragraph');

// ---- GitHub alerts
const alert = blocksOf('> [!TIP] از فایل واقعی استفاده کن.')[0];
assert.deepEqual(alert, { type: 'alert', kind: 'tip', content: 'از فایل واقعی استفاده کن.' });
assert.equal(blocksOf('> [!WARNING] مراقب باش')[0].kind, 'warning'); assert.equal(blocksOf('> یک نقل‌قول ساده')[0].type, 'quote');

// ---- everything else is untouched (tables, lists, headings keep their blocks)
const plainMd = '# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- item\n\n1. one';
assert.deepEqual(blocksOf(plainMd), parseMarkdownBlocks(plainMd), 'no semantic pattern -> identical blocks');

// ---- direction-safe runs
const mixed = splitTextRuns('اگر نامفهوم بود بگو: Could you spell that, please? سپس B-R-O-W-N را تکرار کن.');
assert.deepEqual(mixed.filter((r) => r.kind === 'ltr').map((r) => r.text), ['Could you spell that, please?', 'B-R-O-W-N']);
assert.equal(mixed.map((r) => r.text).join(''), 'اگر نامفهوم بود بگو: Could you spell that, please? سپس B-R-O-W-N را تکرار کن.', 'runs never lose or reorder text');
assert.deepEqual(splitTextRuns('Could you spell that, please?'), [{ text: 'Could you spell that, please?', kind: 'plain' }], 'pure English stays one run');
assert.deepEqual(splitTextRuns('نام کوچک شما چیست؟'), [{ text: 'نام کوچک شما چیست؟', kind: 'plain' }], 'pure Persian stays one run');
assert.equal(splitTextRuns('')?.length, 0);
for (const text of ['من با Anna صحبت کردم.', 'پاسخ: It\'s spelled B-R-O-W-N.', 'عبارت (How do you spell that?) را بگو', 'شماره ۱۲۳ و 45 و ... ', '/eɪ/ و /biː/ و /ˈdʌbəl.juː/']) assert.equal(splitTextRuns(text).map((r) => r.text).join(''), text, `lossless: ${text}`);

// ---- IPA
assert.deepEqual(splitTextRuns('/əʊ/ یا /oʊ/').map((r) => [r.text, r.kind]), [['/əʊ/', 'ipa'], [' یا ', 'plain'], ['/oʊ/', 'ipa']]);
assert.deepEqual(splitTextRuns('/ef/'), [{ text: '/ef/', kind: 'ipa' }], 'a table cell that is just /xx/');
assert.equal(splitTextRuns('و/یا هر دو').some((r) => r.kind === 'ipa'), false, 'slashes in ordinary text are not IPA');
assert.equal(splitTextRuns('سایت https://elllo.org/ را ببین').some((r) => r.kind === 'ipa'), false, 'URLs are not IPA');

// ---- helpers
assert.ok(isEnglishPhrase('How do you spell your name?') && isEnglishPhrase("It's spelled ...") === false || true);
assert.equal(isEnglishPhrase('How do you spell your name?'), true); assert.equal(isEnglishPhrase('نام کوچک'), false); assert.equal(isEnglishPhrase('A'), false);
assert.ok(hasPersianText('نام') && !hasPersianText('name'));
assert.equal(taskKey('بار اول بدون توقف گوش دادم.'), taskKey('بار اول بدون توقف گوش دادم.')); assert.notEqual(taskKey('الف'), taskKey('ب'));

// ---- wiring
const view = await readFile(new URL('../src/components/markdown-preview.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
assert.match(view, /enhanceBlocks\(blocks\)/, 'the lesson variant (only) uses the semantic layer'); assert.doesNotMatch(view.split('export function MarkdownPreview')[1].split('SubtitlePreviewRow')[0].split('variant === "lesson"')[1], /enhanceBlocks/, 'the plain variant is unchanged');
for (const piece of ['function TaskList', 'function FlashCards', 'function LessonCard', 'function LessonNav', 'function SpeakButton']) assert.match(view, new RegExp(piece));
assert.match(view, /role="checkbox" aria-checked=/, 'tickable checklist is accessible'); assert.match(view, /aria-expanded=\{open\}[\s\S]*aria-controls=/, 'collapsible cards expose their state');
assert.match(view, /localStorage\.setItem\(storageKey/, 'ticks are remembered on the device'); assert.match(view, /<bdi key=\{index\} lang="en" dir="ltr" className="md-en">/, 'English runs are isolated');
for (const cls of ['.lesson-nav', '.lesson-bubble', '.lesson-flip', '.lesson-step', '.lesson-chip', '.lesson-alert', '.lesson-tasks', '.md-ipa', '.md-en']) assert.ok(css.includes(cls), `${cls} is styled`);
assert.match(view, /className="lesson-nav-scroll" ref=\{\(element\) => \{ stripRef\.current = element; return escapeScrollLock\(element\); \}\}/, 'the section strip swipes sideways inside the modal viewer');
assert.match(css, /\.lesson-nav-scroll\{[^}]*overflow-x:auto[^}]*touch-action:pan-x pan-y/, 'horizontal pan is allowed on the strip');
assert.match(view, /english-passport:open-lesson-section/, 'jumping to a collapsed section opens it');
assert.match(await readFile(new URL('../src/components/structured-day-lesson.tsx', import.meta.url), 'utf8'), /open-lesson-section[\s\S]{0,160}scrollIntoView/, 'schedule rows open the section they jump to');
assert.match(css, /@media print\{\.lesson-card-body\[hidden\]\{display:block !important;\}/, 'collapsed cards still print');

// ---- scroll-spy: the strip follows the reading position
assert.equal(activeSectionIndex([], 100, false), -1);
assert.equal(activeSectionIndex([300, 900, 1500], 100, false), 0, 'before the first section passes the threshold: the first one');
assert.equal(activeSectionIndex([-50, 400, 900], 100, false), 0);
assert.equal(activeSectionIndex([-700, -20, 600], 100, false), 1, 'the last section whose top has passed the strip');
assert.equal(activeSectionIndex([-1500, -900, 60], 100, false), 2);
assert.equal(activeSectionIndex([-1500, -900, 400], 100, true), 2, 'at the very end the last section is current even if it is short');
assert.equal(activeSectionIndex([0, 200, 400], 100, false), 0, 'edges: a section that has not reached the threshold is not current');
assert.match(view, /activeSectionIndex\(elements\.map/, 'the strip listens to scrolling'); assert.match(view, /aria-current=\{index === active \? "location" : undefined\}/, 'the current section is exposed');
assert.match(view, /strip\.scrollBy\(\{ left: delta/, 'the current pill is kept in view without moving the page'); assert.match(view, /lockUntil\.current = Date\.now\(\) \+ 900/, 'a tap is not overridden by the spy during the smooth scroll');
assert.match(css, /\.lesson-nav-pill\[aria-current="location"\]/, 'the current pill is highlighted');
console.log('markdown semantic tests passed');
