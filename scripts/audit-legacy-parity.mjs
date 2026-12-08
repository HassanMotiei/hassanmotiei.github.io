import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const checks = [];
const add = (label, ok, detail = '') => checks.push({ label, ok: Boolean(ok), detail });
const legacy = read('migration-reference/legacy-english-passport.html');
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const plan = JSON.parse(read('src/data/plan.json'));
const sessions = JSON.parse(read('src/data/sessions.json'));
const sources = {
  plan: read('src/components/plan-pages.tsx'),
  features: read('src/components/feature-pages.tsx'),
  study: read('src/components/study-mode.tsx'),
  courseStore: read('src/lib/course-store.ts'),
  leitner: read('src/lib/leitner-store.ts'),
  planStore: read('src/lib/plan-store.ts'),
  planNotes: read('src/lib/plan-notes.ts'),
  backup: read('src/lib/backup.ts'),
  dashboard: read('src/routes/index.tsx'),
  fsrs: read('src/lib/legacy-fsrs.ts'),
};

const scriptIds = [...legacy.matchAll(/<script\b([^>]*)>/gi)].map((m) => m[1].match(/\bid=["']([^"']+)["']/i)?.[1] || '(inline/no id)');
add('Latest legacy HTML archive exists', legacy.length > 2_000_000, `${legacy.length.toLocaleString()} characters; SHA-256 ${hash(legacy)}`);
add('Expected legacy helper script set is present', ['ep-boot-gate-script-v12','subtitle-library-column-content-width-v9-script','leitner-box-v14-js','ep-card-tools','ep-leitner-quickadd','ep-progress-inline-days','ep-inline-daily-details-fa','ep-progress-inline-runtime','ep-300-enhancer','ep-full-session-editor','ep-roadmap-tools-v1'].every((id) => scriptIds.includes(id)), `${scriptIds.length} script elements found`);
add('720-day roadmap and 24 complete phases installed', plan.days?.length === 720 && plan.phases?.length === 24 && plan.days.every((day, index) => day.day === index + 1), `${plan.days?.length} days / ${plan.phases?.length} phases`);
add('All 24 roadmap phases cover days 1–720 without gaps', (() => { let next = 1; for (const phase of plan.phases || []) { if (phase.start !== next || phase.end - phase.start !== 29) return false; next = phase.end + 1; } return next === 721; })());
add('Every roadmap day has five tasks, an output, and target level metadata', plan.days.every((day) => day.tasks?.length === 5 && typeof day.output === 'string' && day.output.length > 30 && typeof day.level === 'string' && Number.isFinite(day.estimatedMinutes)));
add('All 25 baseline and stage checkpoints are present', plan.checkpoints?.length === 25 && plan.checkpoints[0]?.day === 1 && plan.checkpoints.slice(1).every((checkpoint, index) => checkpoint.day === (index + 1) * 30) && plan.checkpoints.at(-1)?.day === 720);
add('Roadmap instructions, speech routine, level map and official resources are visible in the plan page', /plan\.guidance\.dailySchedule/.test(sources.plan) && /plan\.guidance\.fluencyRoutine/.test(sources.plan) && /plan\.guidance\.levelRoadmap/.test(sources.plan) && /plan\.guidance\.resources/.test(sources.plan));
add('Speaking prompt difficulty changes at days 180 and 360', /promptLevelForDay\(day\)/.test(sources.plan) && /day <= 180 \? "beginner" : day <= 360 \? "intermediate" : "advanced"/.test(sources.planStore));
add('Thirty unique bilingual Speaking prompts are available for each difficulty band', ['beginner', 'intermediate', 'advanced'].every((level) => plan.speakingPrompts?.[level]?.length === 30 && new Set(plan.speakingPrompts[level].map((item) => item.en.trim().toLowerCase())).size === 30 && plan.speakingPrompts[level].every((item) => item.fa && item.starter)));
add('Daily time allocation is percentage-based and totals 100 percent', (() => { const shares = (plan.guidance?.dailySchedule || []).map((item) => Number(item.share)); return shares.length === 6 && shares.every((value) => Number.isInteger(value) && value > 0) && shares.reduce((sum, value) => sum + value, 0) === 100; })());
add('Dashboard loads lightweight roadmap state without importing all 720 daily records', /DEFAULT_PLAN_START_DATE, usePlan/.test(read('src/routes/index.tsx')) && !/plan\.days/.test(read('src/routes/index.tsx')) && /from \"@\/lib\/plan-store\"/.test(read('src/routes/index.tsx')));
add('The final roadmap day has a completion state and does not link to day 721', /current <= TOTAL_DAYS \?/.test(sources.plan) && /تمام ۷۲۰ روز/.test(sources.plan));
add('Legacy roadmap restore clamps to the new 720-day limit', /day <= TOTAL_DAYS/.test(sources.backup) && /completedSet/.test(sources.backup));
add('All 46 course sessions retained', sessions.length === 46, `${sessions.length} sessions`);
add('Per-day task and output content retained', plan.days.every((day) => Array.isArray(day.tasks) && day.tasks.length > 0 && typeof day.output === 'string' && day.output.length > 0));
add('Roadmap schedule (including original date fallback), task checklist, journal and catch-up implemented', /startDate/.test(sources.plan) && /plan.days\[0\]\?\.date/.test(sources.plan) && /toggleTask/.test(sources.plan) && /journal/.test(sources.plan) && /catchUpThroughDay/.test(sources.plan));
add('Legacy output checkbox key o migrates to the new output field', /key === "o" \? "output" : key/.test(sources.planStore));
add('Day-page Leitner shortcuts are removed while the shared Leitner store remains available', !/addPhraseToLeitner|addSpeakingToLeitner|leitnerFolderNames/.test(sources.plan) && /addToLeitner/.test(sources.leitner));
add('Week card, notebook, CSV/copy and audio recording implemented', /داشبورد هفتگی/.test(sources.plan) && /copyNotebook/.test(sources.plan) && /exportNotebook/.test(sources.plan) && /MediaRecorder/.test(read('src/components/day-voice-recorder.tsx')));
add('Dashboard roadmap mini-progress implemented', /planNextDay/.test(sources.dashboard) && /planTodayDay/.test(sources.dashboard));
add('Full session editor and final-review editor implemented', /ویرایش کامل درس/.test(sources.features) && /ویرایش کامل محتوای مرور نهایی/.test(sources.features));
add('Legacy full-session edits, including final-review edits, migrated', /LEGACY_SESSION_EDITS_KEY/.test(sources.courseStore) && /legacyId === "final"/.test(sources.courseStore));
add('Card edit and Leitner quick-add equivalents implemented', /CardEditorDialog/.test(sources.study) && /addToLeitner/.test(sources.study));
add('Legacy epPlan300 backup restore supported', /parsed\["epPlan300"\]/.test(sources.backup) && /englishPassportProgress\.v1/.test(sources.backup));
add('Legacy standalone roadmap-only backup restores without clearing other app data', /English Passport PWA/.test(sources.backup) && /isLegacyPlanOnly/.test(sources.backup) && /localStorage\.setItem\("englishPassportProgress\.v1"/.test(sources.backup));
add('Roadmap status filter and progress trend chart implemented', /dayFilter/.test(sources.plan) && /ProgressTrendChart/.test(sources.plan));
add('Pomodoro log history and random Speaking prompt implemented', /سوابق ثبت‌شده/.test(sources.plan) && /randomizePrompt/.test(sources.plan) && /copySpeakingPrompt/.test(sources.plan));
add('Daily note Markdown preview and copy-day-summary implemented', /MarkdownPreview/.test(read('src/components/markdown-preview.tsx')) && /copyDaySummary/.test(sources.plan));
add('Private repository backup is not served from public/', !fs.existsSync(path.join(root, 'public/backup.json')));
add('Environment-specific .env file is not included', !fs.existsSync(path.join(root, '.env')) && fs.existsSync(path.join(root, '.env.example')));
add('Backup migration collapses duplicate note nodes and canonicalizes built-in/custom library aliases', /dedupeNoteItems/.test(sources.courseStore) && /canonicalLibraryId/.test(sources.courseStore) && /rootSignatureOwner/.test(sources.courseStore));
add('Grammar tree migration and JSON imports merge duplicate nodes', /dedupeGrammarItems/.test(sources.courseStore) && /dedupeGrammarItems/.test(sources.features));
add('Repeated notes JSON import is deduplicated', /dedupeNoteItems\(\[\.\.\.current\.notes, \.\.\.imported\]\)/.test(sources.features));
add('Custom workspace cards are deduplicated by their underlying library', /dedupeDashboardCards/.test(sources.dashboard) && /libraryId/.test(sources.dashboard));
add('Library page is a shortcuts index; custom note content has one manager', /مدیریت یکپارچه یادداشت‌ها/.test(sources.features) && !/یادداشت‌ها و کتابخانه‌های شخصی/.test(sources.features));
add('Reverse translation follows original class session numbers and includes final review', /sessionNumber: lesson\.legacyId/.test(sources.features) && /sessionNumber: "final"/.test(sources.features) && /state\.finalReviewEdit \|\| finalReview/.test(sources.features));
add('Classic grammar and note markers, nested lists and mobile tables are rendered', /EXAMPLE:/.test(read('src/lib/markdown.ts')) && read('src/lib/markdown.ts').includes('ترجمه') && /tableAlignments/.test(read('src/lib/markdown.ts')) && /buildNestedList/.test(read('src/lib/markdown.ts')) && /grammar-study-table-wrap/.test(read('src/components/markdown-preview.tsx')));
add('Legacy subtitle layout restores LTR/RTL columns, horizontal mobile scroll, five-line expansion and subtitle-library rendering', /SubtitleTablePreview/.test(read('src/components/markdown-preview.tsx')) && /subtitle-legacy-clamp-en/.test(read('src/styles.css')) && /subtitle-legacy-clamp-fa/.test(read('src/styles.css')) && /englishPassportSubtitleFilesDB.*SubtitleTablePreview|SubtitleTablePreview.*englishPassportSubtitleFilesDB/.test(read('src/components/feature-pages.tsx')));
add('Full backup restore works on a blank install and validates before clearing storage', /isFull/.test(sources.backup) && /Object\.keys\(entries\)\.length/.test(sources.backup) && /fallback/.test(sources.backup) && /legacyIndexedDbImported: true/.test(sources.backup));
add('Full backup suppresses automatic starter folders on restore', /englishPassportNotesSeeded_/.test(sources.backup) && /legacyLibraryKey/.test(sources.backup));

add('Grammar preview has no cross-component selectedLibrary reference (previous runtime ReferenceError)', !/selectedLibrary/.test(sources.features.slice(sources.features.indexOf('export function GrammarPage()'), sources.features.indexOf('function GrammarEditor'))));
add('Grammar tree selection immediately opens formatted study content', /setSelectedId\(item\.id\); setEditing\(false\); setPreview\(true\); setStudyMode\(true\)/.test(sources.features));
add('Grammar previous/next navigation follows the selected node sibling group like legacy grammarSiblingNav', /function sortedGrammarSiblings/.test(sources.features) && /sortedGrammarSiblings\(state\.grammar, selected\?\.parentId/.test(sources.features));
add('Grammar study navigation guards missing selections and shows folder siblings', /if \(studyIndex < 0\) return/.test(sources.features) && /studyMode && studyIndex >= 0/.test(sources.features));
add('Grammar study view uses a dedicated legacy-style responsive reading surface', /className=\"grammar-study-page/.test(sources.features) && /\.grammar-study-page/.test(read('src/styles.css')));
add('Grammar study view exposes child nodes from folders and content pages like legacy data-study-child', sources.features.includes('مطالب این بخش') && sources.features.includes('setExpanded((old) => [...new Set([...old, selected.id])])'));
add('Legacy Markdown table alignment and horizontal-scroll table presentation are restored', /cell\.endsWith\(":"\) \? "right"/.test(read('src/lib/markdown.ts')) && /grammar-study-table-wrap/.test(read('src/components/markdown-preview.tsx')) && /overflow-x:auto/.test(read('src/styles.css')));
add('Legacy grammar marker blocks and blank-line rhythm are preserved in shared renderer', /grammar-study-callout/.test(read('src/components/markdown-preview.tsx')) && /grammar-study-note/.test(read('src/components/markdown-preview.tsx')) && /grammar-study-example/.test(read('src/components/markdown-preview.tsx')) && /grammar-study-translation/.test(read('src/components/markdown-preview.tsx')) && /grammar-study-spacer/.test(read('src/components/markdown-preview.tsx')) && /preserveBlankLines/.test(read('src/lib/markdown.ts')) && /preserveBlankLines/.test(read('src/components/markdown-preview.tsx')));

add('Notes tree selection opens the original reading view by default', /setSelectedId\(note\.id\); setPreview\(true\)/.test(sources.features) && /const \[preview, setPreview\] = useState\(true\)/.test(sources.features));
add('Notes previous/next follows siblings in the selected library, not flattened descendants', /sortedTreeSiblings\(libraryNotes, selected\?\.parentId/.test(sources.features));
add('New note creation still opens the editor rather than an empty study page', /setSelectedId\(id\); setPreview\(false\)/.test(sources.features));
add('Folder study view exposes direct child navigation', sources.features.includes('مطالب این بخش') && sources.features.includes('(item.parentId ?? null) === selected.id'));
add('Review cards use one app-state snapshot instead of reparsing localStorage per card', /const rawState = readAppState\(\)/.test(sources.fsrs) && /for \(const base of cardIndex\.values\(\)\)/.test(sources.fsrs) && !/getReviewCard\s*\(/.test(sources.fsrs.slice(sources.fsrs.indexOf('export function getAllReviewCards()'))));
add('FSRS insight lesson lookups use a key map instead of repeated linear scans', /const allByKey = new Map\(all\.map/.test(sources.features) && /allByKey\.get\(key\)/.test(sources.features));
add('Review page exposes read-only backup/review data diagnostics', /getLegacyReviewDiagnostics/.test(sources.fsrs) && /سلامت داده‌های مرور و بکاپ/.test(sources.features));
add('FSRS rating preserves original 700ms double-tap protection', /now - lastReviewActionAt < 700/.test(sources.fsrs));

add('Roadmap date picker overrides a legacy day-1 date edit and retains a valid fallback', /typeof state\.startDate === "string"/.test(sources.plan) && /return state\.startDate/.test(sources.plan) && /state\.dayEdits\["1"\]/.test(sources.plan));
add('Plan-page date search derives dates from the selected program start date', /const programStartDate = getProgramStartDate\(state, plan\.days\[0\]\?\.date\)/.test(sources.plan) && /const dateForDay = \(dayNumber: number\) => programStartDate \? addDaysISO\(programStartDate, dayNumber - 1\)/.test(sources.plan) && /dateForDay\(day\.day\)/.test(sources.plan));
add('Each day page and copied summary use the dynamic scheduled date', /const displayDate = programStartDate \? addDaysISO\(programStartDate, day - 1\)/.test(sources.plan) && /displayDate \? `تاریخ: \$\{displayDate\}`/.test(sources.plan));
add('Service-worker cache generation is incremented for the reviewed application shell', /english-passport-v3-shell-\d+/.test(read('public/sw.js')));
add('Dashboard header has no decorative EP or initial badge while search remains available', !/EP|>ح</.test(read('src/routes/index.tsx').slice(read('src/routes/index.tsx').indexOf('<header'), read('src/routes/index.tsx').indexOf('</header>'))) && /جست‌وجوی سراسری/.test(read('src/routes/index.tsx')));
add('Shared page header does not render the decorative EP badge', !/>EP<|>ح</.test(read('src/components/app-shell.tsx')) && /English Passport/.test(read('src/components/app-shell.tsx')));
add('App boot skeleton renders before route content with theme-aware placeholders', /id="app-boot-skeleton"/.test(read('src/routes/__root.tsx')) && /boot-skeleton-action/.test(read('src/routes/__root.tsx')) && /var\(--background/.test(read('src/routes/__root.tsx')) && /skeleton\.classList\.add\("is-ready"\)/.test(read('src/routes/__root.tsx')));
add('PWA manifest describes the 720-day roadmap and uses a matching dark launch background', /۷۲۰ روزه/.test(read('public/manifest.webmanifest')) && /"background_color": "#111c35"/.test(read('public/manifest.webmanifest')));
add('Speaking Studio is available from dashboard and tools and stores recordings in shared audio backup', /to: "\/speaking-studio"/.test(read('src/routes/index.tsx')) && /to="\/speaking-studio"/.test(read('src/components/feature-pages.tsx')) && /saveRecording/.test(read('src/components/speaking-studio.tsx')) && /exportRecordings/.test(read('src/lib/backup.ts')));

add('Roadmap supports unlimited independent day notes with stable day and note IDs', /dayNotes: PlanDayNote\[\]/.test(sources.planStore) && /noteId: string/.test(sources.planNotes) && /dayId: string/.test(sources.planNotes) && /planDayId/.test(sources.planNotes));
add('Legacy single-note data migrates without losing differing notes/journal content', /normalizeDayNotes\(p\.dayNotes, notes, rawJournal/.test(sources.planStore) && /legacy-day-journal-note/.test(sources.planNotes) && /legacySource: entry\.source/.test(sources.planNotes));
add('Legacy roadmap-only backup notes merge alongside existing modern day notes without duplicate IDs', /Import any legacy note\/journal entries not already represented/.test(sources.planNotes) && /legacySource/.test(sources.planNotes) && /standalone legacy roadmap import preserves and merges existing multi-notes/.test(read('scripts/test-day-notes-backup.mjs')));
add('Day-note manager supports create, edit, confirmed delete, Markdown preview, search and sort', /openNewDayNote/.test(sources.plan) && /openEditDayNote/.test(sources.plan) && /window\.confirm\(`یادداشت/.test(sources.plan) && /پیش‌نمایش Markdown/.test(sources.plan) && /noteSearch/.test(sources.plan) && /noteSort/.test(sources.plan));
add('Day-note saves are upserted by ID and deletes isolate one note', /upsertPlanDayNote\(s\.dayNotes, nextNote\)/.test(sources.plan) && /removePlanDayNote\(s\.dayNotes, note\.noteId\)/.test(sources.plan));
add('Roadmap localStorage write failures are caught and surfaced to the user', /setSaveError/.test(sources.planStore) && /localStorage\.setItem\(PLAN_KEY/.test(sources.planStore) && /role=\"alert\"/.test(sources.plan));
add('Full workspace backup snapshots the roadmap storage key containing all day notes', /for \(let i = 0; i < localStorage\.length; i\+\+\)/.test(sources.backup) && /storageSnapshot\[key\] = value/.test(sources.backup) && /englishPassportProgress\.v1/.test(sources.backup));






const failed = checks.filter((item) => !item.ok);
for (const item of checks) console.log(`${item.ok ? 'PASS' : 'FAIL'} | ${item.label}${item.detail ? ` — ${item.detail}` : ''}`);
console.log(`\n${checks.length - failed.length}/${checks.length} static parity checks passed.`);
if (failed.length) process.exit(1);
