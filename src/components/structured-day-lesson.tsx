import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { BookOpen, Check, CheckCircle2, Clock3, Copy, ExternalLink, Headphones, Image as ImageIcon, Library, ListChecks, Mic, Target, Volume2, Wrench } from "lucide-react";

import { MarkdownPreview, type LessonSlot } from "@/components/markdown-preview";
import { normalizeLesson, parseTurns } from "@/lib/lesson-normalize";
import { speak, speechSupported } from "@/lib/speech";

type JsonObject = Record<string, unknown>;
const object = (value: unknown): JsonObject => value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const string = (value: unknown, fallback = "") => typeof value === "string" ? value : fallback;
const number = (value: unknown, fallback = 0) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
const SCHEDULE_TONES = ["sky", "violet", "rose", "amber", "emerald", "indigo", "orange", "teal"] as const;
const EXERCISE_TONES = ["amber", "indigo", "rose", "emerald", "sky", "violet"] as const;
const fa = (value: number) => new Intl.NumberFormat("fa-IR").format(value);
const direction = (value: string): "ltr" | "rtl" => {
  const first = value.match(/[\u0590-\u08ff]|[A-Za-z]/)?.[0] ?? "";
  return /[A-Za-z]/.test(first) ? "ltr" : "rtl";
};

/* What the renderer has a dedicated UI for. Anything else found in a lesson is shown by GenericValue, so data is never silently dropped. */
const KNOWN_ROOT = new Set(["schemaVersion", "type", "id", "day", "title", "phase", "level", "durationMinutes", "language", "objectives", "schedule", "content", "assets", "exercises", "copyTexts", "resources", "interactiveUI", "progress", "userData", "completionRules", "accessibility"]);
const KNOWN_EXERCISE = new Set(["id", "type", "title", "instructions", "markdownRef", "copyable", "completion", "questions", "prompts", "prompt", "texts", "textRef", "textRefs", "steps", "recording", "conversation", "repetitions", "durationTargetsSeconds", "topics", "criteria", "scale", "required", "minimumDurationSeconds", "maximumDurationSeconds", "durationRange"]);
const HANDLED_COMPONENTS = new Set(["checkbox_list", "resource_list", "progress_bar", "dynamic_inputs", "toggle", "audio_player", "audio_recorder"]);
const COMPONENT_SHOWN_KEYS = new Set(["id", "type", "label", "items", "persist"]);
const openDayTool = (tool: "player" | "recorder") => window.dispatchEvent(new CustomEvent("english-passport:open-day-tool", { detail: { tool } }));

/** Shows any JSON value (text, numbers, lists, nested objects) as readable, direction-aware text. */
function GenericValue({ value, depth = 0 }: { value: unknown; depth?: number }) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string") return <span className="whitespace-pre-wrap break-words" dir="auto">{value}</span>;
  if (typeof value === "number" || typeof value === "boolean") return <span dir="ltr">{String(value)}</span>;
  if (depth > 4) return <code className="break-all text-[11px]" dir="ltr">{JSON.stringify(value)}</code>;
  if (Array.isArray(value)) return value.length ? <ul className="list-disc space-y-1 ps-5" dir="auto">{value.map((item, index) => <li key={index}><GenericValue value={item} depth={depth + 1} /></li>)}</ul> : null;
  const entries = Object.entries(value as JsonObject).filter(([, item]) => item !== null && item !== undefined && item !== "" && !(Array.isArray(item) && item.length === 0));
  return entries.length ? <dl className="space-y-1.5">{entries.map(([key, item]) => <div key={key}><dt className="text-[11px] font-bold text-muted-foreground" dir="ltr">{key}</dt><dd className="ps-2 text-sm leading-7"><GenericValue value={item} depth={depth + 1} /></dd></div>)}</dl> : null;
}

const normalizeHeading = (value: string) => value.replace(/[\u200c\u200e\u200f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const safeUrl = (value: string) => /^https?:\/\//i.test(value.trim()) ? value.trim() : "";
/** Resolves a dotted reference such as "copyTexts.intro30" inside the lesson JSON to a string. */
const resolveText = (root: JsonObject, ref: string, inline?: unknown): string => {
  if (typeof inline === "string" && inline) return inline;
  const walk = (path: string): string => {
    let current: unknown = root;
    for (const part of path.split(".")) { if (!part) return ""; current = object(current)[part]; }
    return typeof current === "string" ? current : "";
  };
  // "intro30" and "copyTexts.intro30" both point at the same text.
  return walk(ref) || (ref && !ref.includes(".") ? walk(`copyTexts.${ref}`) : "");
};
async function copyToClipboard(value: string): Promise<boolean> {
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(value); return true; } } catch { /* use legacy fallback */ }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = value; textarea.style.position = "fixed"; textarea.style.opacity = "0";
    document.body.appendChild(textarea); textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  } catch { return false; }
}
function CopyTextButton({ text, label, copiedLabel = "کپی شد ✓" }: { text: string; label: string; copiedLabel?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  if (!text) return null;
  const onClick = async () => {
    setState((await copyToClipboard(text)) ? "copied" : "failed");
    window.setTimeout(() => setState("idle"), 2000);
  };
  return <button type="button" onClick={onClick} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/30 bg-background px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/5" aria-live="polite">
    {state === "copied" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    {state === "copied" ? copiedLabel : state === "failed" ? "کپی خودکار در دسترس نیست" : label}
  </button>;
}

/** Rich display for the versioned Structured English Lesson JSON format. Markdown body
 * still goes through the one shared MarkdownPreview renderer used across the app. */
export function StructuredDayLesson({ source, onChangeSource }: { source: string; onChangeSource?: (next: string) => void }) {
  const parsed = useMemo(() => {
    try {
      const value = object(JSON.parse(source));
      if (value.type !== "english_lesson" || typeof object(value.content).markdown !== "string") return null;
      return normalizeLesson(value); // other spellings of the same fields are mapped to the canonical shape
    } catch { return null; }
  }, [source]);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [transcriptOverride, setTranscriptOverride] = useState<boolean | null>(null);
  const sectionPrefix = `${useId().replace(/[^a-zA-Z0-9_-]/g, "")}-sec-`;
  if (!parsed) return <MarkdownPreview value={source} />;

  const phase = object(parsed.phase);
  const language = object(parsed.language);
  const content = object(parsed.content);
  const objectives = array(parsed.objectives).filter((item): item is string => typeof item === "string");
  const schedule = array(parsed.schedule).map(object);
  const exercises = array(parsed.exercises).map(object);
  const assets = array(parsed.assets).map(object);
  const ui = object(parsed.interactiveUI);
  const components = array(ui.components).map(object);
  const progress = object(parsed.progress);
  const userData = object(parsed.userData);
  const completedActivities = array(progress.completedActivities).filter((item): item is string => typeof item === "string");
  const answers = object(userData.answers);
  const selfAssessment = object(userData.selfAssessment);
  const savedNotes = array(userData.notes);
  const recordings = array(userData.recordings);
  const taskScope = string(parsed.id) || `day-${String(parsed.day ?? "")}`;
  const title = string(parsed.title, `Day ${String(parsed.day ?? "").padStart(3, "0")}`);
  const focus = array(phase.focus).filter((item): item is string => typeof item === "string");
  const resources = object(parsed.resources);
  const resourceLinks = array(resources.links).map(object).filter((item) => safeUrl(string(item.url)));
  const resourceBooks = array(resources.books).map(object).filter((item) => string(item.title));
  const markdownHeadings = (string(content.markdown).match(/^#{1,6}\s+.+$/gm) ?? []).map((line) => normalizeHeading(line.replace(/^#{1,6}\s+/, "")));
  const copyComponents = components.filter((component) => component.type === "button" && component.action === "copy_text");
  const copyInfo = copyComponents.map((component) => {
    const text = resolveText(parsed, string(component.textRef), component.text);
    const anchor = string(component.anchorHeading).replace(/^#+\s*/, "");
    const anchored = Boolean(anchor) && markdownHeadings.some((heading) => heading.includes(normalizeHeading(anchor)));
    return { component, text, anchor, anchored };
  }).filter((entry) => entry.text);
  const lessonSlots: LessonSlot[] = copyInfo.filter((entry) => entry.anchored).map((entry) => ({
    heading: entry.anchor,
    node: <div className="my-3 flex flex-wrap gap-2" dir="rtl"><CopyTextButton text={entry.text} label={string(entry.component.label, "کپی متن")} copiedLabel={string(entry.component.successMessage) || undefined} /></div>,
  }));
  const looseCopyButtons = copyInfo.filter((entry) => !entry.anchored);
  const isButtonAction = (component: JsonObject) => component.type === "button" && (component.action === "copy_text" || component.action === "copy_lesson_summary");
  const otherComponents = components.filter((component) => !HANDLED_COMPONENTS.has(string(component.type)) && !isButtonAction(component));
  const toggleComponent = components.find((component) => component.type === "toggle");
  const transcriptVisible = transcriptOverride ?? (toggleComponent ? toggleComponent.default === true : true);
  const playerComponent = components.find((component) => component.type === "audio_player");
  const recorderComponent = components.find((component) => component.type === "audio_recorder" && component.enabled !== false);
  const summaryComponents = components.filter((component) => component.type === "button" && component.action === "copy_lesson_summary");
  const summaryText = [title, "## اهداف امروز", ...objectives.map((item) => `- ${item}`), "## برنامه زمانی", ...schedule.map((item) => `- ${string(item.title)}${number(item.minutes) ? ` (${number(item.minutes)} min)` : ""}`), string(content.markdown)].filter(Boolean).join("\n\n");
  const extraRoot = Object.entries(parsed).filter(([key, value]) => !KNOWN_ROOT.has(key) && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0));
  const listeningTurns = parseTurns(resolveText(parsed, "copyTexts.listeningScript"));
  const hasTools = Boolean(playerComponent || recorderComponent || toggleComponent || summaryComponents.length);
  const totalMinutes = schedule.reduce((sum, item) => sum + number(item.minutes), 0);
  // The Markdown repeats the schedule as a table; when the structured schedule panel above is shown, that table is redundant.
  const hideSections = schedule.length ? ["برنامه زمانی"] : [];
  const sectionHeadings = (string(content.markdown).match(/^##\s+.+$/gm) ?? []).map((line) => normalizeHeading(line.replace(/^##\s+/, ""))).filter((heading) => !hideSections.some((hidden) => heading.includes(normalizeHeading(hidden))));
  /** Index (among the visible "##" cards) of the lesson section a schedule row belongs to, or -1. */
  const sectionFor = (item: JsonObject): number => {
    const title = normalizeHeading(string(item.title)), id = normalizeHeading(string(item.id));
    let found = title ? sectionHeadings.findIndex((heading) => heading.includes(title)) : -1;
    if (found < 0 && id) found = sectionHeadings.findIndex((heading) => heading.includes(id));
    if (found < 0 && title) { const words = title.split(" ").filter((word) => word.length > 3); found = sectionHeadings.findIndex((heading) => words.some((word) => heading.includes(word))); }
    return found;
  };
  const goToSection = (no: number) => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.dispatchEvent(new CustomEvent("english-passport:open-lesson-section", { detail: { id: `${sectionPrefix}${no}` } })); // opens the card if it was collapsed
    document.getElementById(`${sectionPrefix}${no}`)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };
  const updateSource = (mutate: (next: JsonObject) => void) => {
    if (!onChangeSource) return;
    try { const next = object(JSON.parse(source)); mutate(next); onChangeSource(JSON.stringify(next, null, 2)); }
    catch { /* Never overwrite an invalid/incomplete JSON draft. */ }
  };
  const saveAnswer = (questionId: string, answer: string) => updateSource((next) => {
    const data = object(next.userData);
    next.userData = { ...data, answers: { ...object(data.answers), [questionId]: answer } };
  });
  const saveRating = (criterionId: string, value: number) => updateSource((next) => {
    const data = object(next.userData);
    next.userData = { ...data, selfAssessment: { ...object(data.selfAssessment), [criterionId]: value } };
  });
  const toggleActivity = (activityId: string, checked: boolean, allActivities: string[]) => updateSource((next) => {
    const currentProgress = object(next.progress);
    const completed = new Set(array(currentProgress.completedActivities).filter((item): item is string => typeof item === "string"));
    if (checked) completed.add(activityId); else completed.delete(activityId);
    const completedActivities = [...completed];
    next.progress = { ...currentProgress, completedActivities, percentage: allActivities.length ? Math.round(completedActivities.filter((item) => allActivities.includes(item)).length / allActivities.length * 100) : 0, status: completedActivities.length === 0 ? "not_started" : allActivities.every((item) => completed.has(item)) ? "completed" : "in_progress" };
  });

  return <article className="structured-day-lesson min-w-0 space-y-5" dir="auto">
    <header className="lesson-hero-header overflow-hidden rounded-2xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
        <span className="lesson-chip rounded-full px-3 py-1">{string(parsed.level, "A1")}</span>
        <span className="lesson-chip rounded-full px-3 py-1">{fa(number(parsed.durationMinutes))} دقیقه</span>
        {string(language.primary) ? <span className="lesson-chip rounded-full px-3 py-1">{string(language.primary).toUpperCase()} / {string(language.secondary).toUpperCase()}</span> : null}
      </div>
      <h1 className="mt-3 break-words text-xl font-black leading-9 sm:text-2xl">{title}</h1>
      <p className="mt-1 text-sm font-bold opacity-95">{string(phase.title)}</p>
      <div className="mt-3 flex flex-wrap gap-2 text-xs opacity-90">
        {string(phase.week) ? <span>{string(phase.week)}</span> : null}
        {focus.length ? <span>· {focus.join(" + ")}</span> : null}
      </div>
    </header>

    {typeof progress.percentage === "number" || string(progress.status) ? <section className="lesson-panel p-4" data-tone="emerald">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="lesson-panel-title font-extrabold">وضعیت پیشرفت روز</h2><span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">{string(progress.status, "not_started")}</span></div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-foreground/10"><div className="lesson-bar h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, number(progress.percentage)))}%` }} /></div>
      <p className="mt-2 text-left text-xs tabular-nums text-muted-foreground" dir="ltr">{fa(number(progress.percentage))}% · {fa(completedActivities.length)} فعالیت تکمیل‌شده</p>
    </section> : null}

    {objectives.length ? <section className="lesson-panel p-4" data-tone="teal">
      <h2 className="lesson-panel-title mb-3 flex items-center gap-2 font-extrabold"><Target className="size-5" /> اهداف یادگیری</h2>
      <ul className="grid gap-2 sm:grid-cols-2">{objectives.map((item, index) => <li key={`${index}-${item}`} dir="auto" className="flex min-w-0 items-start gap-2 rounded-lg bg-foreground/[0.035] px-3 py-1.5 text-sm leading-7"><CheckCircle2 className="mt-1 size-4 shrink-0 text-success" /><span className="min-w-0">{item}</span></li>)}</ul>
    </section> : null}

    {schedule.length ? <section className="lesson-panel p-4" data-tone="sky">
      <h2 className="lesson-panel-title mb-1 flex items-center gap-2 font-extrabold"><Clock3 className="size-5" /> برنامه زمانی روز</h2>
      <p className="mb-3 text-xs text-muted-foreground">روی هر بخش بزن تا به همان قسمت از درس بروی.</p>
      <div className="space-y-2">{schedule.map((item, index) => {
        const minutes = number(item.minutes);
        const percent = totalMinutes ? minutes / totalMinutes * 100 : 0;
        const target = sectionFor(item);
        const jump = target >= 0 ? { role: "button" as const, tabIndex: 0, "aria-label": `رفتن به بخش ${string(item.title, `${index + 1}`)}`, onClick: () => goToSection(target), onKeyDown: (event: KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); goToSection(target); } } } : {};
        return <div key={string(item.id, String(index))} {...jump} className={`lesson-panel min-w-0 p-3${target >= 0 ? " cursor-pointer transition hover:-translate-y-px hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" : ""}`} data-tone={SCHEDULE_TONES[index % SCHEDULE_TONES.length]}>
          <div className="flex items-center justify-between gap-3"><span className="min-w-0 break-words text-sm font-semibold">{string(item.title, `بخش ${index + 1}`)}</span><b className="lesson-panel-title shrink-0 text-sm tabular-nums" dir="ltr">{fa(minutes)} min</b></div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-foreground/10"><div className="lesson-bar h-full rounded-full" style={{ width: `${percent}%` }} /></div>
        </div>;
      })}</div>
      <p className="mt-2 text-left text-xs text-muted-foreground" dir="ltr">Total: {fa(totalMinutes)} / {fa(number(parsed.durationMinutes))} minutes</p>
    </section> : null}

    {hasTools ? <section className="lesson-panel p-4" data-tone="amber" aria-label="ابزارهای این روز">
      <h2 className="lesson-panel-title mb-3 flex items-center gap-2 font-extrabold"><Wrench className="size-5" /> ابزارهای این روز</h2>
      <div className="flex flex-wrap items-center gap-2" dir="rtl">
        {playerComponent ? <button type="button" onClick={() => openDayTool("player")} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-primary/30 bg-background px-3 text-xs font-bold text-primary transition hover:bg-primary/5"><Headphones className="size-4" /> {string(playerComponent.label, "پلیر صوتی روز")}</button> : null}
        {recorderComponent ? <button type="button" onClick={() => openDayTool("recorder")} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-primary/30 bg-background px-3 text-xs font-bold text-primary transition hover:bg-primary/5"><Mic className="size-4" /> {string(recorderComponent.label, "ضبط صدا")}</button> : null}
        {summaryComponents.map((component, index) => <CopyTextButton key={string(component.id, `summary-${index}`)} text={summaryText} label={string(component.label, "کپی خلاصه روز")} copiedLabel={string(component.successMessage) || undefined} />)}
        {toggleComponent ? <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border bg-background px-3 text-xs font-bold"><input type="checkbox" className="size-4 accent-primary" checked={transcriptVisible} onChange={(event) => setTranscriptOverride(event.target.checked)} />{string(toggleComponent.label, "نمایش متن")}</label> : null}
      </div>
      {toggleComponent && transcriptVisible && listeningTurns.length ? <ol className="mt-3 space-y-2" dir="ltr" aria-label="متن مکالمه نمونه">{listeningTurns.map((turn, ti) => <li key={ti} className={`flex max-w-[92%] items-start gap-2 rounded-xl px-3 py-2 text-sm leading-7 ${[...new Set(listeningTurns.map((item) => item.speaker))].indexOf(turn.speaker) % 2 ? "ms-auto bg-primary/10" : "bg-background"}`}>
        <span className="min-w-0 flex-1"><b className="block text-[11px] text-muted-foreground">{turn.speaker}</b>{turn.text}</span>
        {speechSupported() ? <button type="button" onClick={() => speak(turn.text)} className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full border text-primary hover:bg-primary/5" aria-label={`پخش جملهٔ ${ti + 1}`}><Volume2 className="size-4" /></button> : null}
      </li>)}</ol> : null}
    </section> : null}

    <section className="lesson-panel min-w-0 p-3 sm:p-5" data-tone="violet">
      <h2 className="lesson-panel-title mb-4 flex items-center gap-2 text-lg font-black"><BookOpen className="size-5" /> محتوای آموزشی کامل</h2>
      <MarkdownPreview value={string(content.markdown)} variant="lesson" slots={lessonSlots} hideSections={hideSections} sectionIdPrefix={sectionPrefix} taskKey={taskScope} />
      {looseCopyButtons.length ? <div className="mt-4 flex flex-wrap gap-2" dir="rtl">{looseCopyButtons.map((entry) => <CopyTextButton key={string(entry.component.id, entry.text.slice(0, 12))} text={entry.text} label={string(entry.component.label, "کپی متن")} />)}</div> : null}
    </section>

    {exercises.length ? <section className="space-y-3">
      <h2 className="lesson-panel-title flex items-center gap-2 font-extrabold" style={{ color: "var(--primary)" }}><ListChecks className="size-5" /> تمرین‌ها و ارزیابی</h2>
      {exercises.map((exercise, index) => {
        const id = string(exercise.id, `exercise-${index}`);
        const questions = array(exercise.questions).map(object);
        const prompts = array(exercise.prompts).filter((item): item is string => typeof item === "string");
        const durationRange = array(exercise.durationRange).filter((value): value is number => typeof value === "number");
        const topics = array(exercise.topics).filter((item): item is string => typeof item === "string");
        const targets = array(exercise.durationTargetsSeconds).filter((item): item is number => typeof item === "number");
        const repetitions = Object.entries(object(exercise.repetitions)).filter(([, count]) => typeof count === "number");
        const conversation = array(exercise.conversation).map(object).filter((turn) => string(turn.text));
        const speakers = [...new Set(conversation.map((turn) => string(turn.speaker)))];
        const criteria = array(exercise.criteria).map(object).filter((criterion) => string(criterion.label));
        const extras = Object.entries(exercise).filter(([key, value]) => !KNOWN_EXERCISE.has(key) && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0));
        const ratingValues = criteria.map((criterion) => selfAssessment[string(criterion.id)]).filter((value): value is number => typeof value === "number");
        return <div key={id} className="lesson-panel min-w-0 p-4" data-tone={EXERCISE_TONES[index % EXERCISE_TONES.length]}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="lesson-panel-title font-bold">{string(exercise.title, `تمرین ${index + 1}`)}</h3><span className="flex flex-wrap items-center gap-1.5">{exercise.required === true ? <span className="rounded-full bg-destructive/10 px-2 py-1 text-[11px] font-semibold text-destructive">الزامی</span> : null}<span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">{string(exercise.type)}</span></span></div>
          {string(exercise.instructions) ? <p className="mt-2 text-sm leading-7 text-muted-foreground">{string(exercise.instructions)}</p> : null}
          {object(exercise.copyable).enabled === true && resolveText(parsed, string(object(exercise.copyable).textRef)) ? <div className="mt-3 flex flex-wrap gap-2" dir="rtl"><CopyTextButton text={resolveText(parsed, string(object(exercise.copyable).textRef))} label={string(object(exercise.copyable).label, "کپی متن")} copiedLabel={string(object(exercise.copyable).copiedLabel, "کپی شد ✓")} /></div> : null}
          {array(exercise.texts).length ? <div className="mt-3 space-y-2">{array(exercise.texts).map(object).map((entry, ti) => {
            const text = resolveText(parsed, string(entry.textRef), entry.text);
            if (!text) return null;
            return <details key={string(entry.id, `${id}-t${ti}`)} className="rounded-lg bg-foreground/[0.035] p-3">
              <summary className="cursor-pointer select-none text-sm font-bold">{string(entry.title, `متن ${ti + 1}`)}{number(entry.approxWords) ? <span className="ms-2 text-xs font-normal text-muted-foreground">≈ {fa(number(entry.approxWords))} کلمه</span> : null}</summary>
              <p className="mt-3 whitespace-pre-wrap text-left text-sm leading-7" dir="ltr">{text}</p>
              <div className="mt-3" dir="rtl"><CopyTextButton text={text} label={string(object(exercise.copyable).label, "کپی متن")} copiedLabel={string(object(exercise.copyable).copiedLabel, "کپی شد ✓")} /></div>
            </details>;
          })}</div> : null}
          {array(exercise.steps).length ? <ol dir="auto" className="mt-3 list-decimal space-y-1 ps-6 text-sm leading-7">{array(exercise.steps).filter((step): step is string => typeof step === "string").map((step, si) => <li key={`${id}-s${si}`}>{step}</li>)}</ol> : null}
          {questions.length ? <div className="mt-3 space-y-3">{questions.map((question, qi) => {
            const qid = string(question.id, `${id}-q${qi}`);
            const options = array(question.options).filter((item): item is string => typeof item === "string" && item !== "");
            const expected = string(question.expectedAnswer).trim().toLowerCase();
            return <div key={qid} className="rounded-lg bg-foreground/[0.035] p-3">
              <div dir={direction(string(question.prompt))} className="flex min-w-0 items-start gap-3 text-sm font-semibold leading-7"><span className="lesson-qnum" dir="ltr">{qi + 1}</span><p className="min-w-0 flex-1 break-words" dir="auto" style={{ unicodeBidi: "plaintext", textAlign: "start" }}>{string(question.prompt)}</p></div>
              {options.length >= 2 ? <div role="radiogroup" aria-label="گزینه‌ها" className="mt-3 grid gap-2 sm:grid-cols-2" dir="auto">
                {options.map((option) => {
                  const chosen = string(answers[qid]) === option, isCorrect = Boolean(expected) && option.trim().toLowerCase() === expected;
                  const state = revealed[qid] && isCorrect ? "border-success bg-success/10 text-success" : revealed[qid] && chosen ? "border-destructive bg-destructive/10 text-destructive" : chosen ? "border-primary bg-primary/10 text-primary" : "bg-background hover:bg-primary/5";
                  return <button key={option} type="button" role="radio" aria-checked={chosen} disabled={!onChangeSource} onClick={() => saveAnswer(qid, option)} className={`min-h-10 rounded-lg border px-3 py-2 text-start text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-70 ${state}`}>{option}</button>;
                })}
              </div> : onChangeSource ? <label className="mt-3 block text-xs font-semibold">پاسخ شما{string(question.inputType) === "textarea" ? <textarea className="mt-1 min-h-20 w-full rounded-lg border bg-background p-2 text-sm font-normal leading-6" dir="auto" value={string(answers[qid])} onChange={(event) => saveAnswer(qid, event.target.value)} placeholder="پاسخ خود را به انگلیسی بنویس…" /> : <input className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm font-normal" dir="auto" value={string(answers[qid])} onChange={(event) => saveAnswer(qid, event.target.value)} placeholder="Your answer…" />}</label> : null}
              {string(question.expectedAnswer) ? <div className="mt-2"><button type="button" className="text-xs font-bold text-primary underline underline-offset-4" onClick={() => setRevealed((old) => ({ ...old, [qid]: !old[qid] }))}>{revealed[qid] ? "پنهان‌کردن پاسخ پیشنهادی" : "نمایش پاسخ پیشنهادی"}</button>{revealed[qid] ? <p className="mt-2 rounded-md border border-success/20 bg-success/5 p-2 text-sm leading-6" dir="auto">{string(question.expectedAnswer)}</p> : null}</div> : null}
            </div>;
          })}</div> : null}
          {prompts.length ? <ol className="structured-day-prompts md-list mt-3 flex list-none flex-col gap-2 p-0 text-sm leading-7">{prompts.map((prompt, pi) => <li key={`${id}-p${pi}`} dir={direction(prompt)} className="lesson-prompt-row flex min-w-0 items-start gap-3 rounded-xl px-3 py-2"><span className="lesson-qnum" dir="ltr">{pi + 1}</span><span className="min-w-0 flex-1 break-words" style={{ unicodeBidi: "plaintext", textAlign: "start" }}>{prompt}</span></li>)}</ol> : null}
          {durationRange.length ? <p className="mt-3 text-xs font-semibold text-muted-foreground">مدت پاسخ: {durationRange.map((value) => fa(value)).join(" تا ")} ثانیه</p> : null}
          {topics.length ? <div className="mt-3"><p className="mb-1.5 text-xs font-bold text-muted-foreground">محورهای صحبت</p><div className="flex flex-wrap gap-1.5" dir="ltr">{topics.map((topic) => <span key={topic} className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">{topic}</span>)}</div></div> : null}
          {targets.length || repetitions.length ? <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold">
            {targets.length ? <span className="rounded-full bg-foreground/[0.06] px-2.5 py-1">هدف زمانی: {targets.map((seconds) => seconds >= 60 && seconds % 60 === 0 ? `${fa(seconds / 60)} دقیقه` : `${fa(seconds)} ثانیه`).join(" · ")}</span> : null}
            {repetitions.map(([speed, count]) => <span key={speed} className="rounded-full bg-foreground/[0.06] px-2.5 py-1">تکرار {speed}: ×{fa(count as number)}</span>)}
          </div> : null}
          {conversation.length ? <div className="mt-3 rounded-lg bg-foreground/[0.035] p-3">
            <p className="mb-2 text-sm font-bold">مکالمهٔ تمرینی</p>
            {transcriptVisible ? <ol className="space-y-2" dir="ltr">{conversation.map((turn, ti) => <li key={`${id}-c${ti}`} className={`flex max-w-[92%] items-start gap-2 rounded-xl px-3 py-2 text-sm leading-7 ${speakers.indexOf(string(turn.speaker)) % 2 ? "ms-auto bg-primary/10" : "bg-background"}`}>
              <span className="min-w-0 flex-1"><b className="block text-[11px] text-muted-foreground">{string(turn.speaker)}</b>{string(turn.text)}</span>
              {speechSupported() ? <button type="button" onClick={() => speak(string(turn.text))} className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full border text-primary hover:bg-primary/5" aria-label={`پخش جملهٔ ${ti + 1}`}><Volume2 className="size-4" /></button> : null}
            </li>)}</ol> : <p className="text-xs leading-6 text-muted-foreground">متن مکالمه پنهان است؛ با کلید «{string(toggleComponent?.label, "نمایش متن")}» در بخش ابزارهای این روز نمایش داده می‌شود.</p>}
          </div> : null}
          {criteria.length ? <div className="mt-3 space-y-2">
            {criteria.map((criterion, ci) => {
              const cid = string(criterion.id, `${id}-r${ci}`), min = Math.round(number(criterion.min, 1)), max = Math.min(Math.round(number(criterion.max, 5)), min + 19);
              const current = selfAssessment[cid];
              return <div key={cid} className="rounded-lg bg-foreground/[0.035] p-3">
                <p className="text-sm font-semibold" dir="auto">{string(criterion.label)}</p>
                <div role="radiogroup" aria-label={string(criterion.label)} className="mt-2 flex flex-wrap gap-1.5" dir="ltr">
                  {Array.from({ length: Math.max(0, max - min + 1) }, (_, n) => min + n).map((value) => <button key={value} type="button" role="radio" aria-checked={current === value} disabled={!onChangeSource} onClick={() => saveRating(cid, value)} className={`flex size-10 items-center justify-center rounded-lg border text-sm font-bold tabular-nums transition ${current === value ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-primary/5"} disabled:cursor-not-allowed disabled:opacity-60`}>{fa(value)}</button>)}
                </div>
              </div>;
            })}
            {ratingValues.length ? <p className="text-xs font-semibold text-muted-foreground">میانگین امتیاز: <b className="text-foreground">{fa(Math.round(ratingValues.reduce((sum, value) => sum + value, 0) / ratingValues.length * 10) / 10)}</b> از {fa(Math.round(number(criteria[0]?.max, 5)))} ({fa(ratingValues.length)} از {fa(criteria.length)} معیار)</p> : null}
          </div> : null}
          {extras.length ? <details className="mt-3 rounded-lg border bg-card/40 p-3"><summary className="cursor-pointer select-none text-xs font-bold">جزئیات بیشتر این تمرین</summary><div className="mt-2"><GenericValue value={Object.fromEntries(extras)} /></div></details> : null}
          {object(exercise.recording).enabled === true || exercise.type === "speaking" ? <div className="mt-3 flex items-center gap-2 rounded-lg bg-primary/5 p-3 text-xs text-muted-foreground"><Mic className="size-4 text-primary" /> <span className="min-w-0 flex-1">این تمرین ضبط گفتار دارد؛ ضبط‌ها در همین روز ذخیره می‌شوند.</span><button type="button" onClick={() => openDayTool("recorder")} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-primary/30 bg-background px-3 text-xs font-bold text-primary hover:bg-primary/5"><Mic className="size-3.5" /> باز کردن ضبط صدا</button></div> : null}
          {object(exercise.completion).type === "manual_checkbox" ? <p className="mt-3 text-[11px] text-muted-foreground">پس از انجام تمرین، وضعیت آن را در چک‌لیست فعالیت‌های روزانه ثبت کن.</p> : null}
        </div>;
      })}
    </section> : null}

    {assets.length ? <section className="space-y-2">
      <h2 className="flex items-center gap-2 font-extrabold" style={{ color: "var(--primary)" }}><ImageIcon className="size-5" /> منابع و فایل‌های درس</h2>
      {assets.map((asset, index) => {
        const src = object(asset.source);
        const uri = string(src.uri);
        return <div key={string(asset.id, `asset-${index}`)} className="lesson-panel flex min-w-0 items-start gap-3 p-3" data-tone="rose">
          {string(asset.type) === "audio" ? <Headphones className="mt-1 size-5 shrink-0 text-primary" /> : <ImageIcon className="mt-1 size-5 shrink-0 text-primary" />}
          <div className="min-w-0 flex-1"><p className="text-sm font-bold">{string(asset.alt, string(asset.role, string(asset.type, "منبع")))}</p><p className="mt-1 break-words text-xs text-muted-foreground">{string(asset.description) ? <span className="mb-1 block leading-6">{string(asset.description)}</span> : null}{uri ? "منبع فایل متصل است." : string(src.query) ? `تصویر پیشنهادی: ${string(src.query)} — هنوز فایل واقعی متصل نشده است.` : "فایل واقعی برای این منبع هنوز متصل نشده است."}</p>{string(asset.type) === "audio" && !uri ? <button type="button" onClick={() => openDayTool("player")} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/30 bg-background px-3 text-xs font-bold text-primary hover:bg-primary/5"><Headphones className="size-3.5" /> باز کردن پلیر و انتخاب فایل صوتی</button> : null}{uri && string(asset.type) === "audio" ? <audio className="mt-2 w-full" controls src={uri} /> : null}{uri && string(asset.type) === "image" ? <img className="mt-2 max-h-72 w-full rounded-lg object-contain" src={uri} alt={string(asset.alt)} loading="lazy" /> : null}</div>
        </div>;
      })}
    </section> : null}

    {resourceLinks.length || resourceBooks.length ? <section className="lesson-panel min-w-0 p-4" data-tone="emerald">
      <h2 className="lesson-panel-title mb-3 flex items-center gap-2 font-extrabold"><Library className="size-5" /> {string(components.find((component) => component.type === "resource_list")?.label, "منابع و مراجع")}</h2>
      {resourceLinks.length ? <div className="space-y-2"><h3 className="text-sm font-bold">لینک‌ها</h3>{resourceLinks.map((item, index) => <a key={string(item.id, `link-${index}`)} href={safeUrl(string(item.url))} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-start gap-3 rounded-lg bg-foreground/[0.035] p-3 transition hover:bg-primary/5">
        <ExternalLink className="mt-1 size-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1"><b className="block break-words text-sm" dir="auto">{string(item.title, safeUrl(string(item.url)))}</b>{string(item.usage) ? <span className="mt-0.5 block text-xs leading-6 text-muted-foreground" dir="auto">{string(item.usage)}</span> : null}<span className="mt-0.5 block break-all text-left text-[11px] text-primary" dir="ltr">{safeUrl(string(item.url))}</span></span>
      </a>)}</div> : null}
      {resourceBooks.length ? <div className="mt-4 space-y-2"><h3 className="text-sm font-bold">کتاب‌ها</h3>{resourceBooks.map((item, index) => <div key={string(item.id, `book-${index}`)} className="flex min-w-0 items-start gap-3 rounded-lg bg-foreground/[0.035] p-3">
        <BookOpen className="mt-1 size-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1"><b className="block break-words text-sm" dir="ltr" style={{ textAlign: "start" }}>{string(item.title)}</b><span className="mt-0.5 block text-xs text-muted-foreground" dir="ltr" style={{ textAlign: "start" }}>{[string(item.author), string(item.publisher)].filter(Boolean).join(" · ")}</span>{string(item.usage) ? <span className="mt-0.5 block text-xs leading-6" dir="auto">{string(item.usage)}</span> : null}</div>
      </div>)}</div> : null}
    </section> : null}

    {components.some((component) => component.type === "checkbox_list") ? components.filter((component) => component.type === "checkbox_list").map((component, index) => {
      const items = array(component.items).filter((item): item is string => typeof item === "string");
      return <section key={string(component.id, `activity-checklist-${index}`)} className="rounded-xl border bg-card/60 p-4"><h2 className="mb-3 font-extrabold">{string(component.label, "فعالیت‌های روزانه")}</h2><div className="grid gap-2 sm:grid-cols-2">{items.map((item) => <label key={item} className="flex items-center gap-2 rounded-lg bg-foreground/[0.035] p-2.5 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={completedActivities.includes(item)} disabled={!onChangeSource} onChange={(event) => toggleActivity(item, event.target.checked, items)} /><span>{item}</span></label>)}</div></section>;
    }) : null}

    {extraRoot.length ? <section className="lesson-panel min-w-0 p-4" data-tone="indigo">
      <h2 className="lesson-panel-title mb-3 font-extrabold">اطلاعات بیشتر درس</h2>
      <div className="space-y-2">{extraRoot.map(([key, value]) => <details key={key} className="rounded-lg bg-foreground/[0.035] p-3" open={extraRoot.length === 1}><summary className="cursor-pointer select-none text-sm font-bold" dir="ltr">{key}</summary><div className="mt-2"><GenericValue value={value} /></div></details>)}</div>
    </section> : null}

    {otherComponents.length ? <details className="rounded-xl border bg-card/50 p-4">
      <summary className="cursor-pointer select-none font-bold">سایر امکانات و اجزای تعاملی تعریف‌شده</summary>
      <div className="mt-3 space-y-2">{otherComponents.map((component, index) => <div key={string(component.id, `component-${index}`)} className="rounded-lg bg-foreground/[0.035] p-3"><p className="text-sm font-semibold">{string(component.label, string(component.type))}</p><p className="mt-1 text-xs text-muted-foreground">نوع: {string(component.type)}{component.persist === true ? " · ذخیره‌سازی در ساختار درس تعریف شده" : ""}</p><div className="mt-2 text-xs"><GenericValue value={Object.fromEntries(Object.entries(component).filter(([key]) => !COMPONENT_SHOWN_KEYS.has(key)))} /></div>{array(component.items).length ? <ul dir="auto" className="mt-2 list-disc space-y-1 ps-5 text-xs">{array(component.items).map((item, i) => <li key={`${index}-${i}`}>{String(item)}</li>)}</ul> : null}</div>)}</div>
    </details> : null}

    {Object.keys(answers).length || Object.keys(selfAssessment).length || savedNotes.length || recordings.length ? <details className="rounded-xl border bg-card/50 p-4">
      <summary className="cursor-pointer select-none font-bold">اطلاعات و فعالیت‌های ذخیره‌شده در ساختار درس</summary>
      {Object.keys(answers).length ? <div className="mt-3 space-y-2"><h3 className="text-sm font-bold">پاسخ‌های ذخیره‌شده</h3>{Object.entries(answers).map(([key, value]) => <div key={key} className="rounded-lg bg-foreground/[0.035] p-2 text-sm"><b dir="ltr">{key}</b><p className="mt-1 break-words">{typeof value === "string" ? value : JSON.stringify(value)}</p></div>)}</div> : null}
      {Object.keys(selfAssessment).length ? <div className="mt-3 space-y-2"><h3 className="text-sm font-bold">خودارزیابی ذخیره‌شده</h3>{Object.entries(selfAssessment).map(([key, value]) => <div key={key} className="flex items-center justify-between gap-2 rounded-lg bg-foreground/[0.035] p-2 text-sm"><b dir="ltr">{key}</b><span className="tabular-nums" dir="ltr">{typeof value === "number" ? value : JSON.stringify(value)}</span></div>)}</div> : null}
      {savedNotes.length ? <div className="mt-3"><h3 className="text-sm font-bold">یادداشت‌های ذخیره‌شده</h3><ul dir="auto" className="mt-2 list-disc space-y-1 ps-5 text-sm">{savedNotes.map((note, index) => <li key={index}>{typeof note === "string" ? note : JSON.stringify(note)}</li>)}</ul></div> : null}
      {recordings.length ? <p className="mt-3 text-xs text-muted-foreground">تعداد ضبط‌های ثبت‌شده در داده درس: {fa(recordings.length)}</p> : null}
    </details> : null}
  </article>;
}

export function isStructuredDayLesson(source: string): boolean {
  try { const value = object(JSON.parse(source)); return value.type === "english_lesson" && typeof object(value.content).markdown === "string"; }
  catch { return false; }
}
