import { Link } from "@tanstack/react-router";
import {
  ArrowLeft, CalendarDays, Check, CheckCircle2, ChevronDown, Copy,
  Download, FilePenLine, Lock, Mic, Pause, Play, Plus, RotateCcw, Search,
  Timer, Trash2, Volume2, ExternalLink, Link2, Dices, Maximize2, Eye,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { AppShell, EmptyState, SearchField } from "@/components/app-shell";
import { MarkdownPreview } from "@/components/markdown-preview";
import { ContentViewerDialog } from "@/components/content-viewer";
import { DayAudioPlayer } from "@/components/day-audio-player";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { plan, phaseFor } from "@/lib/plan-data";
import { allLinks, dayLabel, dayLinks, guessLinkKind, LINK_KINDS, normalizeLinkUrl, type LinkKind, isUnlocked, nextDay, promptLevelForDay, POMODORO, TOTAL_DAYS, usePlan, type DayLink, type PlanDay, type PlanState } from "@/lib/plan-store";
import { planDayId, removePlanDayNote, upsertPlanDayNote, type PlanDayNote } from "@/lib/plan-notes";
import { deleteRecording, getRecording, saveRecording } from "@/lib/audio-storage";

const card = "glass-panel p-4 sm:p-5";
/** id of the "جست‌وجو و فهرست روزها" section on the roadmap page; the «فهرست روزها» button scrolls to it. */
const DAY_LIST_ANCHOR = "day-list-search";
const dayActionButton = "h-10 w-full gap-2 rounded-xl px-3 text-sm font-bold transition hover:-translate-y-px active:translate-y-0 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background [&_svg]:size-4";
const pomoLabels = { focus: "تمرکز", shortBreak: "استراحت کوتاه", longBreak: "استراحت طولانی" } as const;
const fa = (value: number) => new Intl.NumberFormat("fa-IR").format(value);
const localISO = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const dateDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 86_400_000);
const addDaysISO = (isoDate: string, days: number) => {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return localISO(date);
};
const formatNoteDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("fa-IR", { dateStyle: "short", timeStyle: "short" });
};
const markdownNoteExcerpt = (value: string) => {
  const plain = value
    .replace(/!\[([^\]]*)\]\(https?:\/\/[^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, "$1")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[|]+.*[|]+\s*$/gm, "")
    .replace(/^\s*[-+*•]\s+/gm, "")
    .replace(/^\s*[0-9۰-۹٠-٩]+[.)]\s+/gm, "")
    .replace(/```[\s\S]*?```/g, " [کد] ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*|__|~~|\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(plain);
  return chars.length > 190 ? `${chars.slice(0, 190).join("")}…` : plain || "یادداشت بدون متن";
};
type DayNoteDraft = { noteId: string | null; title: string; content: string; createdAt: string };
const getProgramStartDate = (state: PlanState, fallback: string | undefined) => {
  // The explicit schedule control must win over a per-day date edit. A legacy
  // day-1 date edit remains a fallback when no program-wide start is selected.
  if (typeof state.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(state.startDate)) return state.startDate;
  const firstDayEdit = state.dayEdits["1"] as { date?: unknown } | undefined;
  if (typeof firstDayEdit?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(firstDayEdit.date)) return firstDayEdit.date;
  return fallback || null;
};

type PomodoroLog = { date: string; phase: string; round: number; note: string };
function Pomodoro({ logs, onSave }: { logs: PomodoroLog[]; onSave: (entry: PomodoroLog) => void }) {
  const [phase, setPhase] = useState<keyof typeof POMODORO>("focus");
  const [left, setLeft] = useState<number>(POMODORO.focus);
  const [running, setRunning] = useState(false);
  const [round, setRound] = useState(1);
  const [expanded, setExpanded] = useState(true);
  const [note, setNote] = useState("");
  const [showLogs, setShowLogs] = useState(false);
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => {
      if (left > 1) { setLeft(left - 1); return; }
      const next = phase === "focus" ? (round % 4 === 0 ? "longBreak" : "shortBreak") : "focus";
      if (phase !== "focus") setRound((n) => n + 1);
      setPhase(next);
      setLeft(POMODORO[next]);
      if ("Notification" in window && Notification.permission === "granted") new Notification("English Passport", { body: phase === "focus" ? "زمان تمرکز تمام شد؛ استراحت کن." : "استراحت تمام شد؛ به مطالعه برگرد." });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [running, left, phase, round]);
  const go = (next: keyof typeof POMODORO) => { setPhase(next); setLeft(POMODORO[next]); setRunning(false); };
  const saveRound = () => {
    const value = note.trim();
    if (!value) return;
    try { onSave({ date: new Date().toISOString(), phase, round, note: value }); setNote(""); }
    catch { window.alert("ثبت نتیجه پومودورو در حافظه مرورگر انجام نشد."); }
  };
  return <section className={card}>
    <button type="button" className="flex w-full items-center justify-between gap-2 text-right font-bold" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
      <span className="flex items-center gap-2"><Timer className="size-5 text-primary" /> پومودورو · دور {fa(round)}</span><ChevronDown className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
    </button>
    <div className="mt-3 flex items-center justify-between gap-3"><div><p className="text-xs text-muted-foreground">{pomoLabels[phase]}</p><p className="font-display text-4xl font-black tabular-nums" dir="ltr">{String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}</p></div><Button onClick={() => setRunning((v) => !v)}>{running ? <><Pause /> مکث</> : <><Play /> شروع</>}</Button></div>
    {expanded ? <>
      <div className="mt-3 grid grid-cols-3 gap-2">{(Object.keys(POMODORO) as Array<keyof typeof POMODORO>).map((p) => <Button key={p} size="sm" variant={p === phase ? "ink" : "soft"} onClick={() => go(p)}>{pomoLabels[p]}</Button>)}</div>
      <div className="mt-2 flex gap-2"><Button className="flex-1" size="sm" variant="glass" onClick={() => go(phase)}><RotateCcw /> بازنشانی</Button><Button className="flex-1" size="sm" variant="glass" onClick={() => { if ("Notification" in window) void Notification.requestPermission(); }}>اعلان پایان</Button></div>
      <label className="mt-3 block text-xs font-semibold">نتیجه این دور / کاری که باقی مانده<textarea className="mt-1 min-h-16 w-full rounded-xl border bg-background p-2 text-sm" value={note} onChange={(e) => setNote(e.target.value)} placeholder="چه کاری انجام شد؟ قدم بعدی چیست؟" /></label>
      <Button className="mt-2 w-full" size="sm" variant="soft" onClick={saveRound} disabled={!note.trim()}><Check /> ثبت نتیجه دور</Button>
      <button type="button" className="mt-3 flex w-full items-center justify-between text-xs font-bold text-muted-foreground" onClick={() => setShowLogs((value) => !value)} aria-expanded={showLogs}>سوابق ثبت‌شده ({fa(logs.length)}) <ChevronDown className={`size-4 transition-transform ${showLogs ? "rotate-180" : ""}`} /></button>
      {showLogs ? <div className="mt-2 max-h-52 space-y-2 overflow-y-auto">{logs.length ? logs.slice(-8).reverse().map((entry, index) => <div key={`${entry.date}-${index}`} className="rounded-lg bg-glass-strong p-2 text-xs"><div className="flex justify-between gap-2"><b>{pomoLabels[entry.phase as keyof typeof pomoLabels] || entry.phase} · دور {fa(entry.round)}</b><time className="text-muted-foreground">{new Date(entry.date).toLocaleString("fa-IR", { dateStyle: "short", timeStyle: "short" })}</time></div><p className="mt-1 whitespace-pre-wrap leading-5">{entry.note}</p></div>) : <p className="text-xs text-muted-foreground">هنوز نتیجه‌ای ثبت نشده است.</p>}</div> : null}
      <p className="mt-2 text-[11px] leading-5 text-muted-foreground">۲۵ دقیقه تمرکز، ۵ دقیقه استراحت کوتاه؛ پس از چهار دور تمرکز، ۲۰ دقیقه استراحت طولانی.</p>
    </> : null}
  </section>;
}

function MetricsChart({ metrics }: { metrics: Record<string, Partial<Record<string, number>>> }) {
  const days = Object.keys(metrics).map(Number).filter((d) => d >= 1).sort((a, b) => a - b).slice(-30);
  if (!days.length) return <p className="text-sm text-muted-foreground">هنوز نمره‌ای ثبت نشده است. در صفحه هر روز شاخص‌ها را ثبت کن.</p>;
  const width = 600, height = 160, x = (i: number) => days.length === 1 ? width / 2 : (i / (days.length - 1)) * width, y = (v: number) => height - (v / 100) * height;
  return <svg viewBox={`0 0 ${width} ${height + 10}`} className="w-full" role="img" aria-label="نمودار روند پیشرفت روزانه">{plan.metrics.map((metric) => { const points = days.map((day, i) => [day, i, metrics[String(day)]?.[metric.key]] as const).filter(([, , value]) => typeof value === "number"); return <polyline key={metric.key} fill="none" stroke={metric.color} strokeWidth="2.5" points={points.map(([, i, value]) => `${x(i)},${y(value as number)}`).join(" ")} />; })}</svg>;
}

function ProgressTrendChart({ completed, mode }: { completed: number[]; mode: "completed" | "percent" }) {
  const width = 640, height = 190, max = mode === "percent" ? 100 : TOTAL_DAYS;
  const done = new Set(completed);
  let running = 0;
  const actual = Array.from({ length: TOTAL_DAYS }, (_, index) => { if (done.has(index + 1)) running += 1; return mode === "percent" ? running / TOTAL_DAYS * 100 : running; });
  const x = (index: number) => index / (TOTAL_DAYS - 1) * width;
  const y = (value: number) => height - value / max * height;
  const actualPoints = actual.map((value, index) => `${x(index)},${y(value)}`).join(" ");
  const idealPoints = `${x(0)},${y(0)} ${x(TOTAL_DAYS - 1)},${y(max)}`;
  const current = Math.max(0, Math.min(TOTAL_DAYS - 1, completed.length));
  return <div><svg viewBox={`0 0 ${width} ${height + 24}`} className="w-full" role="img" aria-label={mode === "percent" ? "نمودار درصد پیشرفت تجمعی" : "نمودار تعداد روزهای تکمیل‌شده"}>
    {[0, .25, .5, .75, 1].map((fraction) => <g key={fraction}><line x1="0" x2={width} y1={y(max * fraction)} y2={y(max * fraction)} stroke="currentColor" opacity=".12" /><text x="4" y={y(max * fraction) - 4} fontSize="10" fill="currentColor" opacity=".65">{Math.round(max * fraction)}{mode === "percent" ? "%" : ""}</text></g>)}
    <polyline points={idealPoints} fill="none" stroke="currentColor" opacity=".5" strokeDasharray="6 5" strokeWidth="2" />
    <polyline points={actualPoints} fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
    <circle cx={x(current)} cy={y(actual[current] || 0)} r="4" fill="var(--primary)" />
    <text x="0" y={height + 18} fontSize="11" fill="currentColor">روز ۱</text><text x={width} y={height + 18} textAnchor="end" fontSize="11" fill="currentColor">روز ۷۲۰</text>
  </svg><p className="mt-1 text-[11px] text-muted-foreground">خط پیوسته: پیشرفت ثبت‌شده · خط‌چین: مسیر ایده‌آل تکمیل یک روز در هر روز</p></div>;
}

export function PlanPage() {
  const { state, update, saveError } = usePlan();
  const [phaseIdx, setPhaseIdx] = useState(phaseFor(nextDay(state)) - 1);
  const [query, setQuery] = useState("");
  const [dayFilter, setDayFilter] = useState<"all" | "incomplete" | "complete" | "available">("all");
  const [trendMode, setTrendMode] = useState<"completed" | "percent">("completed");
  const [expanded, setExpanded] = useState<number[]>([phaseFor(nextDay(state))]);
  const [copied, setCopied] = useState(false);
  const programStartDate = getProgramStartDate(state, plan.days[0]?.date);
  const dateForDay = (dayNumber: number) => programStartDate ? addDaysISO(programStartDate, dayNumber - 1) : plan.days[dayNumber - 1]?.date || "";
  const current = nextDay(state);
  const noteDayIds = useMemo(() => new Set(state.dayNotes.map((note) => note.dayId)), [state.dayNotes]);
  useEffect(() => { const activePhase = phaseFor(current); setPhaseIdx(activePhase - 1); setExpanded((old) => old.includes(activePhase) ? old : [activePhase]); }, [current]);
  const scrollToDayList = () => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(DAY_LIST_ANCHOR)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };
  const phase = plan.phases[phaseIdx];
  const phaseDays = (start: number, end: number) => Array.from({ length: end - start + 1 }, (_, index) => plan.days[start + index - 1]).filter((day): day is PlanDay => !!day && matchesFilter(day));
  const today = plan.days[current - 1];
  const pomodoroLogs = (Array.isArray(state.journal["pomodoro"]) ? state.journal["pomodoro"] : []) as PomodoroLog[];
  const savePomodoroLog = (entry: PomodoroLog) => update((s) => ({ ...s, journal: { ...s.journal, pomodoro: [...((Array.isArray(s.journal["pomodoro"]) ? s.journal["pomodoro"] : []) as PomodoroLog[]), entry].slice(-100) } }));
  const matchesFilter = (day: PlanDay) => dayFilter === "all" || (dayFilter === "complete" ? state.completed.includes(day.day) : dayFilter === "available" ? isUnlocked(state, day.day) && !state.completed.includes(day.day) : !state.completed.includes(day.day));
  const avg = useMemo(() => plan.metrics.map((metric) => { const values = Object.values(state.metrics).map((v) => v?.[metric.key]).filter((v): v is number => typeof v === "number"); return { ...metric, value: values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null }; }), [state.metrics]);
  const schedule = useMemo(() => {
    if (!programStartDate) return null;
    const elapsed = dateDiff(programStartDate, localISO(new Date())) + 1;
    const target = Math.max(1, Math.min(TOTAL_DAYS, elapsed));
    const delta = state.completed.length - target;
    return { target, delta, elapsed };
  }, [programStartDate, state.completed.length]);
  const streak = useMemo(() => {
    const active = new Set((Object.values(state.doneAt) as string[]).map((v) => localISO(new Date(v))).filter((v) => v !== "Invalid Date"));
    const cursor = new Date(); if (!active.has(localISO(cursor))) cursor.setDate(cursor.getDate() - 1);
    let count = 0; while (active.has(localISO(cursor))) { count++; cursor.setDate(cursor.getDate() - 1); }
    return count;
  }, [state.doneAt]);
  const matches = query.trim() ? plan.days.filter((day) => `${day.day} ${day.title} ${day.phaseTitle} ${day.weekTitle} ${dateForDay(day.day)}`.toLowerCase().includes(query.trim().toLowerCase()) && matchesFilter(day)).slice(0, 40) : [];
  const togglePhase = (n: number) => setExpanded((old) => old.includes(n) ? old.filter((x) => x !== n) : [...old, n]);
  const expandAll = () => setExpanded(plan.phases.map((_, i) => i + 1));
  const collapseAll = () => setExpanded([]);
  const copyPrompt = async () => { try { await navigator.clipboard.writeText(plan.coachPrompt); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { setCopied(false); } };
  return <AppShell title="نقشه راه جامع انگلیسی" subtitle={`${fa(state.completed.length)} از ${fa(TOTAL_DAYS)} روز تکمیل شده · مرحله ${fa(phaseFor(current))}`} actions={<Button variant="glass" asChild><Link to="/tools"><Download /> پشتیبان کامل</Link></Button>}>
    {saveError ? <p className="mb-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{saveError}</p> : null}
    <div className="grid gap-3 lg:grid-cols-[1.2fr_.8fr]">
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-bold text-primary">{current <= TOTAL_DAYS ? `برنامه بعدی · روز ${fa(current)}` : "مسیر ۷۲۰ روزه تکمیل شده است"}</span><span className="rounded-full bg-success-soft px-3 py-1 text-xs font-bold text-success">{fa(Math.round(state.completed.length / TOTAL_DAYS * 100))}٪ پیشرفت</span></div>
        <h2 className="mt-2 text-xl font-black">{today ? dayLabel(today) : "تبریک! تمام ۷۲۰ روز این نقشه راه را تکمیل کرده‌ای."}</h2>
        <p className="mt-1 text-xs text-muted-foreground">{today ? `${today.phaseTitle} · ${today.weekTitle}` : "اکنون نمونه‌های نهایی را با خط پایه مقایسه کن و برنامه نگهداری مهارت را ادامه بده."}</p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-foreground/10"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${state.completed.length / TOTAL_DAYS * 100}%` }} /></div>
        <div className="mt-3 grid gap-2">
          <Button variant="glass" className="w-full" onClick={scrollToDayList}><CalendarDays /> فهرست روزها</Button>
          <div className="flex gap-2 [&>*]:flex-1 [&>*]:justify-center">{current <= TOTAL_DAYS ? <Button asChild><Link to="/plan/$day" params={{ day: String(current) }}>ادامه از روز {fa(current)} <ArrowLeft /></Link></Button> : <span className="rounded-xl bg-success-soft px-3 py-2 text-sm font-bold text-success">پایان نقشه راه</span>}{schedule && schedule.elapsed >= 1 && schedule.elapsed <= TOTAL_DAYS && schedule.target !== current && current <= TOTAL_DAYS ? <Button variant="soft" asChild><Link to="/plan/$day" params={{ day: String(schedule.target) }}>روز امروز برنامه ({fa(schedule.target)})</Link></Button> : null}</div>
        </div>
      </section>
      <Pomodoro logs={pomodoroLogs} onSave={savePomodoroLog} />
    </div>

    <section className={`${card} mt-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><CalendarDays className="size-5 text-primary"/><h2 className="font-bold">زمان‌بندی و ریتم مطالعه</h2></div><span className="text-xs text-muted-foreground">برنامه ۷۲۰ روزه</span></div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"><label className="text-xs font-semibold">تاریخ شروع برنامه<input type="date" className="mt-1 h-11 w-full rounded-xl border bg-background px-3 text-sm" value={programStartDate ?? ""} onChange={(e) => update((s) => ({ ...s, startDate: e.target.value || null }))} /></label><div className="flex flex-wrap gap-2"><Button variant="soft" onClick={() => update((s) => ({ ...s, startDate: localISO(new Date()) }))}>شروع از امروز</Button>{state.startDate ? <Button variant="glass" onClick={() => update((s) => ({ ...s, startDate: null }))}>بازگشت به تاریخ اصلی</Button> : null}</div></div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="rounded-xl bg-glass-strong p-3"><p className="text-[11px] text-muted-foreground">روزهای تکمیل‌شده</p><p className="mt-1 text-xl font-black">{fa(state.completed.length)}</p></div><div className="rounded-xl bg-glass-strong p-3"><p className="text-[11px] text-muted-foreground">روزهای پیاپی</p><p className="mt-1 text-xl font-black">{fa(streak)}</p></div><div className="rounded-xl bg-glass-strong p-3"><p className="text-[11px] text-muted-foreground">روز برنامه امروز</p><p className="mt-1 text-xl font-black">{schedule ? schedule.elapsed > TOTAL_DAYS ? "پایان" : schedule.elapsed < 1 ? "شروع نشده" : fa(schedule.target) : "—"}</p></div><div className="rounded-xl bg-glass-strong p-3"><p className="text-[11px] text-muted-foreground">وضعیت نسبت به برنامه</p><p className="mt-1 text-xl font-black">{schedule ? schedule.elapsed > TOTAL_DAYS ? "زمان برنامه تمام شده" : schedule.elapsed < 1 ? "شروع برنامه در آینده" : schedule.delta === 0 ? "طبق برنامه" : schedule.delta > 0 ? `${fa(schedule.delta)} روز جلو` : `${fa(-schedule.delta)} روز عقب` : "تاریخ تعیین نشده"}</p></div></div>
    </section>

    <section className={`${card} mt-3`}>
      <h2 className="font-bold">{plan.guidance.title}</h2>
      <p className="mt-2 text-sm leading-7">{plan.guidance.dailyTime}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl bg-glass-strong p-3"><p className="text-xs font-bold text-primary">اولویت‌ها</p><p className="mt-1 text-sm leading-6">{plan.guidance.primaryPriorities.join(" · ")}</p><p className="mt-2 text-xs leading-6 text-muted-foreground">{plan.guidance.dailyBalance}</p></div>
        <div className="rounded-xl bg-glass-strong p-3"><p className="text-xs font-bold text-primary">هدف تلفظ</p><p className="mt-1 text-sm leading-6">{plan.guidance.accentGoal}</p></div>
      </div>
      <h3 className="mt-4 font-bold">تقسیم پیشنهادی زمان روزانه (سهم هر فعالیت)</h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{plan.guidance.dailySchedule.map((item) => <div key={item.name} className="rounded-xl bg-glass-strong p-3"><div className="flex items-center justify-between gap-2"><b className="text-sm">{item.name}</b><span className="text-xs font-bold text-primary">{fa(item.share)}٪</span></div><p className="mt-1 text-xs leading-6 text-muted-foreground">{item.detail}</p></div>)}</div>
      <h3 className="mt-4 font-bold">روتین اختصاصی روانی گفتار و اتصال کلمات</h3>
      <ol className="mt-2 list-decimal space-y-1 pr-5 text-sm leading-7">{plan.guidance.fluencyRoutine.map((step, index) => <li key={index}>{step}</li>)}</ol>
      <h3 className="mt-4 font-bold">مسیر سطح‌بندی و هدف هر بازه</h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{plan.guidance.levelRoadmap.map((item) => <div key={item.range} className="rounded-xl border p-3"><div className="flex items-center justify-between gap-2"><b className="text-sm">{item.level}</b><span className="text-xs text-muted-foreground">{item.range}</span></div><p className="mt-1 text-xs leading-6 text-muted-foreground">{item.goal}</p></div>)}</div>
      <h3 className="mt-4 font-bold">منابع پیشنهادی بر اساس سطح</h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">{plan.guidance.resources.map((resource) => <div key={resource.name} className="rounded-xl bg-glass-strong p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{resource.url ? <a className="text-primary underline underline-offset-4" href={resource.url} target="_blank" rel="noopener noreferrer">{resource.name}</a> : resource.name}</b><span className="text-[11px] text-muted-foreground">{resource.phases}</span></div><p className="mt-1 text-xs leading-6 text-muted-foreground">{resource.use}</p></div>)}</div>
      <h3 className="mt-4 font-bold">ارزیابی، تخصص و آزمون</h3>
      <p className="mt-1 text-sm leading-7">{plan.guidance.assessment}</p>
      <p className="mt-1 text-sm leading-7">{plan.guidance.professionalTrack}</p>
      <p className="mt-1 text-sm leading-7">{plan.guidance.ielts}</p>
      <details className="mt-3 rounded-xl border p-3"><summary className="cursor-pointer text-sm font-bold">قواعد اجرای روزانه</summary><ul className="mt-2 list-disc space-y-1 pr-5 text-sm leading-7">{plan.guidance.useRules.map((rule, index) => <li key={index}>{rule}</li>)}</ul></details>
    </section>

    <section className={`${card} mt-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold">داشبورد هفتگی · Weekly Review</h2><p className="mt-1 text-xs text-muted-foreground">جمع‌بندی فعالیت‌ها، تمرین و ارزیابی در هفت روز اخیر</p></div><span className="rounded-full bg-primary-soft px-2.5 py-1 text-xs font-bold text-primary">۷ روز اخیر</span></div>
      {(() => {
        const now = new Date();
        const dates = Array.from({ length: 7 }, (_, index) => { const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - index)); const key = localISO(date); const dayNumber = programStartDate ? dateDiff(programStartDate, key) + 1 : 0; const doneDays = Object.entries(state.doneAt).filter(([, value]) => typeof value === "string" && !Number.isNaN(new Date(value).getTime()) && localISO(new Date(value)) === key).map(([day]) => Number(day)); const day = dayNumber >= 1 && dayNumber <= TOTAL_DAYS ? dayNumber : (doneDays[0] || 0); const tasks = day ? (state.tasks[String(day)] || {}) : {}; const taskTotal = day ? ((plan.days[day - 1]?.tasks.length || 0) + 1) : 0; const taskDone = Object.values(tasks).filter(Boolean).length; const focusSessions = pomodoroLogs.filter((entry) => typeof entry.date === "string" && !Number.isNaN(new Date(entry.date).getTime()) && localISO(new Date(entry.date)) === key && entry.phase === "focus").length; const reflection = (state.tools.dayReflection as Record<string, string> | undefined)?.[String(day)] || ""; const metricValues = day ? Object.values(state.metrics[String(day)] || {}).filter((value): value is number => typeof value === "number") : []; const average = metricValues.length ? Math.round(metricValues.reduce((sum, value) => sum + value, 0) / metricValues.length) : null; const completed = doneDays.length > 0; const active = completed || taskDone > 0 || focusSessions > 0 || !!reflection.trim() || metricValues.length > 0; return { key, label: date.toLocaleDateString("fa-IR", { weekday: "short" }), dateLabel: date.toLocaleDateString("fa-IR", { day: "numeric", month: "short" }), day, completed, active, taskDone, taskTotal, focusSessions, hasReflection: !!reflection.trim(), average }; });
        const activeDays = dates.filter((date) => date.active).length; const total = dates.filter((date) => date.completed).length; const focusTotal = dates.reduce((sum, date) => sum + date.focusSessions, 0); const taskDone = dates.reduce((sum, date) => sum + date.taskDone, 0); const taskTotal = dates.reduce((sum, date) => sum + date.taskTotal, 0); const reflectionTotal = dates.filter((date) => date.hasReflection).length; const scored = dates.filter((date) => date.average !== null); const weeklyAverage = scored.length ? Math.round(scored.reduce((sum, date) => sum + (date.average || 0), 0) / scored.length) : null;
        const last14 = (Object.values(state.doneAt) as string[]).filter((value) => typeof value === "string" && !Number.isNaN(new Date(value).getTime()) && Date.now() - new Date(value).getTime() >= 0 && Date.now() - new Date(value).getTime() <= 14 * 86400000).length; const remaining = TOTAL_DAYS - state.completed.length; const eta = last14 ? Math.ceil(remaining / (last14 / 14)) : null;
        return <>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl bg-glass-strong p-3"><small className="text-muted-foreground">روزهای فعال</small><b className="mt-1 block text-xl">{fa(activeDays)} / ۷</b></div>
            <div className="rounded-xl bg-glass-strong p-3"><small className="text-muted-foreground">روزهای تکمیل‌شده</small><b className="mt-1 block text-xl">{fa(total)}</b></div>
            <div className="rounded-xl bg-glass-strong p-3"><small className="text-muted-foreground">جلسات تمرکز پومودورو</small><b className="mt-1 block text-xl">{fa(focusTotal)} <span className="text-xs font-medium">({fa(focusTotal * 25)} دقیقه)</span></b></div>
            <div className="rounded-xl bg-glass-strong p-3"><small className="text-muted-foreground">میانگین ارزیابی</small><b className="mt-1 block text-xl">{weeklyAverage === null ? "—" : `${fa(weeklyAverage)} / ۱۰۰`}</b></div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-xl border p-3"><small className="text-muted-foreground">تمرین‌های تیک‌خورده</small><b className="mt-1 block text-lg">{fa(taskDone)}{taskTotal ? <span className="text-xs font-medium text-muted-foreground"> / {fa(taskTotal)}</span> : null}</b></div>
            <div className="rounded-xl border p-3"><small className="text-muted-foreground">بازتاب‌های روزانه</small><b className="mt-1 block text-lg">{fa(reflectionTotal)} روز</b></div>
            <div className="rounded-xl border p-3"><small className="text-muted-foreground">ریتم تکمیل ۱۴ روزه</small><b className="mt-1 block text-lg">{fa(last14)} روز</b></div>
          </div>
          <div className="mt-4 space-y-2">
            <h3 className="text-sm font-bold">جزئیات روزبه‌روز</h3>
            {dates.map((date) => <div key={date.key} className="flex items-center gap-2 rounded-xl bg-glass-strong p-2.5">
              <div className="w-14 shrink-0 text-center"><b className="block text-xs">{date.label}</b><small className="text-[11px] text-muted-foreground">{date.dateLabel}</small></div>
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground"><span className={date.completed ? "font-bold text-success" : ""}>{date.completed ? "روز تکمیل شد" : date.active ? "فعالیت ثبت شد" : "بدون فعالیت"}</span>{date.taskTotal ? <span>تمرین {fa(date.taskDone)}/{fa(date.taskTotal)}</span> : null}{date.focusSessions ? <span>{fa(date.focusSessions)} دور تمرکز</span> : null}{date.average !== null ? <span>ارزیابی {fa(date.average)}</span> : null}{date.hasReflection ? <span>بازتاب ثبت شد</span> : null}</div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-foreground/10"><div className="h-full rounded-full bg-primary" style={{ width: `${date.taskTotal ? Math.min(100, date.taskDone / date.taskTotal * 100) : date.completed ? 100 : date.active ? 12 : 0}%` }} /></div></div>
              {date.day ? <Button size="sm" variant="ghost" className="h-8 shrink-0 px-2 text-xs" asChild><Link to="/plan/$day" params={{ day: String(date.day) }}>روز {fa(date.day)}</Link></Button> : <span className="px-2 text-[11px] text-muted-foreground">—</span>}
            </div>)}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>پیش‌بینی پایان برنامه: {eta ? `حدود ${fa(eta)} روز دیگر` : "پس از ثبت فعالیت کافی"}</span><span>فقط داده‌های ثبت‌شده در برنامه محاسبه می‌شوند.</span></div>
        </>;
      })()}
    </section>

    <section className={`${card} mt-3`}>
      <h2 className="font-bold">میانگین شاخص‌های ارزیابی</h2>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{avg.map((metric) => <div key={metric.key} className="rounded-xl bg-glass-strong p-3"><p className="text-xs" style={{ color: metric.color }}>{metric.label}</p><p className="font-display text-2xl font-black">{metric.value ?? "—"}</p></div>)}</div>
      <div className="mt-4"><MetricsChart metrics={state.metrics} /></div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">روند تکمیل برنامه</h3><select aria-label="نوع نمودار پیشرفت" className="h-9 rounded-lg border bg-background px-2 text-xs" value={trendMode} onChange={(event) => setTrendMode(event.target.value as "completed" | "percent")}><option value="completed">تعداد روزهای تکمیل‌شده</option><option value="percent">درصد پیشرفت تجمعی</option></select></div>
      <div className="mt-3"><ProgressTrendChart completed={state.completed} mode={trendMode} /></div>
    </section>

    <section id={DAY_LIST_ANCHOR} className={`${card} mt-3 scroll-mt-24`}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">جست‌وجو و فهرست روزها</h2><div className="flex gap-2"><Button size="sm" variant="soft" onClick={expandAll}>باز کردن همه مراحل</Button><Button size="sm" variant="glass" onClick={collapseAll}>بستن مراحل</Button></div></div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]"><SearchField value={query} onChange={(e) => setQuery(e.target.value)} placeholder="شماره روز، عنوان، مرحله یا موضوع را جست‌وجو کن…" /><select aria-label="فیلتر وضعیت روزها" className="h-10 rounded-xl border bg-background px-3 text-sm" value={dayFilter} onChange={(e) => setDayFilter(e.target.value as typeof dayFilter)}><option value="all">همه روزها</option><option value="incomplete">تکمیل‌نشده‌ها</option><option value="complete">تکمیل‌شده‌ها</option><option value="available">روزهای قابل انجام</option></select></div>
      {query.trim() ? <div className="mt-3 space-y-2">{matches.map((day) => <Link key={day.day} to="/plan/$day" params={{ day: String(day.day) }} className="flex items-center justify-between gap-3 rounded-xl bg-glass-strong p-3"><span><b>روز {fa(day.day)}</b><span className="mr-2 text-sm">{dayLabel(day)}</span><small className="block text-xs text-muted-foreground">{day.phaseTitle}</small></span><ArrowLeft className="size-4 shrink-0" /></Link>)}{!matches.length ? <EmptyState title="نتیجه‌ای پیدا نشد" text="عبارت دیگری جست‌وجو کن." /> : null}</div> : <div className="mt-3 space-y-2">{plan.phases.map((p, i) => { const number = i + 1, isOpen = expanded.includes(number); return <section key={p.name} className="overflow-hidden rounded-xl border bg-glass-strong"><button type="button" className="flex w-full items-center justify-between gap-3 p-3 text-right" onClick={() => { setPhaseIdx(i); togglePhase(number); }} aria-expanded={isOpen}><span><b>{p.name}</b><small className="mt-1 block text-xs text-muted-foreground">روزهای {fa(p.start)} تا {fa(p.end)} · {fa(state.completed.filter((d) => d >= p.start && d <= p.end).length)} تکمیل‌شده</small></span><ChevronDown className={`size-4 transition-transform ${isOpen ? "rotate-180" : ""}`} /></button>{isOpen ? <div className="grid grid-cols-6 gap-2 border-t p-3 sm:grid-cols-10">{phaseDays(p.start, p.end).map((day) => { const d = day.day, done = state.completed.includes(d), unlocked = isUnlocked(state, d), checkpoint = plan.checkpoints.some((c) => c.day === d), isToday = !!schedule && schedule.elapsed >= 1 && schedule.elapsed <= TOTAL_DAYS && schedule.target === d; return <Link key={d} to="/plan/$day" params={{ day: String(d) }} title={day.title} className={`relative grid aspect-square place-items-center rounded-lg text-xs font-bold ring-1 ring-border ${done ? "bg-success text-success-foreground" : unlocked ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground"} ${checkpoint ? "outline outline-2 outline-offset-1 outline-accent" : ""}`}>{done ? <Check className="size-4" /> : unlocked ? fa(d) : <Lock className="size-3" />}{isToday ? <i className="absolute -right-1 -top-1 size-2.5 rounded-full bg-amber-500 ring-2 ring-background" title="امروز" /> : null}{noteDayIds.has(planDayId(d)) ? <i className="absolute -bottom-1 -left-1 size-2.5 rounded-full bg-sky-500 ring-2 ring-background" title="یادداشت ثبت شده" /> : null}</Link>; })}{phaseDays(p.start, p.end).length === 0 ? <p className="col-span-full text-xs text-muted-foreground">در این مرحله روزی با این فیلتر وجود ندارد.</p> : null}</div> : null}</section>; })}</div>}
    </section>

    <SavedResources state={state} update={update} />

    <section className={`${card} mt-3`}><h2 className="font-bold">نقاط ارزیابی کلیدی</h2><div className="mt-3 grid gap-2 sm:grid-cols-2">{plan.checkpoints.map((checkpoint) => <Link key={checkpoint.day} to="/plan/$day" params={{ day: String(checkpoint.day) }} className="rounded-xl bg-glass-strong p-3 ring-1 ring-border"><b>روز {fa(checkpoint.day)}: {checkpoint.title}</b><p className="mt-1 text-xs leading-6 text-muted-foreground">{checkpoint.focus}</p></Link>)}</div></section>
    <section className={card}><div className="flex items-center justify-between gap-2"><h2 className="font-bold">پرامپت مربی مکالمه هوش مصنوعی</h2><Button size="sm" variant="soft" onClick={copyPrompt}><Copy /> {copied ? "کپی شد" : "کپی"}</Button></div><p className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{plan.coachPrompt}</p></section>
  </AppShell>;
}

export function PlanDayPage({ dayParam }: { dayParam: string }) {
  const day = Number(dayParam);
  const { state, update, saveError } = usePlan();
  const base = plan.days[day - 1];
  const edit = (state.dayEdits[String(day)] || {}) as Partial<PlanDay>;
  const item = base ? { ...base, ...edit, tasks: Array.isArray(edit.tasks) ? edit.tasks : base.tasks } : undefined;
  const programStartDate = getProgramStartDate(state, plan.days[0]?.date);
  const displayDate = programStartDate ? addDaysISO(programStartDate, day - 1) : item?.date;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [phrase, setPhrase] = useState("");
  const [correction, setCorrection] = useState("");
  const [recording, setRecording] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<BlobPart[]>([]);
  const [audioStatus, setAudioStatus] = useState("");
  const [promptIndex, setPromptIndex] = useState<number | null>(null);
  const [viewer, setViewer] = useState<"day" | null>(null);
  const viewerHistoryRef = useRef(false);
  useEffect(() => {
    if (!viewer) {
      if (viewerHistoryRef.current) { viewerHistoryRef.current = false; window.history.back(); }
      return;
    }
    if (!viewerHistoryRef.current) {
      viewerHistoryRef.current = true;
      window.history.pushState({ ...(window.history.state || {}), englishPassportDayViewer: true }, "", window.location.href);
    }
    const handlePopState = (event: PopStateEvent) => {
      // A nested player closes first; returning to the viewer's own history entry
      // must not also dismiss the day-content window.
      if (viewerHistoryRef.current && event.state?.englishPassportDayViewer !== true) {
        viewerHistoryRef.current = false;
        setViewer(null);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [viewer]);
  const [noteDialogOpen, setNoteDialogOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState<DayNoteDraft | null>(null);
  const [noteDraftPreview, setNoteDraftPreview] = useState(false);
  const [previewDayNote, setPreviewDayNote] = useState<PlanDayNote | null>(null);
  const [noteSearch, setNoteSearch] = useState("");
  const [noteSort, setNoteSort] = useState<"updated" | "created" | "title">("updated");
  const recordingKey = `speaking-day-${day}`;
  useEffect(() => {
    let active = true; let objectUrl: string | null = null;
    void getRecording(recordingKey).then((blob) => { if (blob && active) { objectUrl = URL.createObjectURL(blob); setAudioUrl(objectUrl); setAudioStatus("ضبط قبلی از حافظه محلی بازیابی شد."); } }).catch(() => setAudioStatus("ذخیره‌سازی صوتی در این مرورگر در دسترس نیست."));
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [recordingKey]);
  useEffect(() => () => {
    if (recorder.current?.state === "recording") recorder.current.stop();
    recorder.current?.stream.getTracks().forEach((track) => track.stop());
  }, []);
  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);
  if (!item) return <AppShell title="روز پیدا نشد"><EmptyState title="این روز وجود ندارد" text={`روزها از ۱ تا ${TOTAL_DAYS} هستند.`} /></AppShell>;
  const key = String(day), dayId = planDayId(day), unlocked = isUnlocked(state, day), done = state.completed.includes(day);
  const currentDayNotes = state.dayNotes.filter((note) => note.dayId === dayId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const normalizedNoteSearch = noteSearch.trim().toLocaleLowerCase();
  const visibleDayNotes = currentDayNotes.filter((note) => !normalizedNoteSearch || `${note.title} ${note.content}`.toLocaleLowerCase().includes(normalizedNoteSearch)).sort((a, b) => noteSort === "title" ? a.title.localeCompare(b.title, "fa") : noteSort === "created" ? b.createdAt.localeCompare(a.createdAt) : b.updatedAt.localeCompare(a.updatedAt));
  const pomodoroLogs = (Array.isArray(state.journal["pomodoro"]) ? state.journal["pomodoro"] : []) as PomodoroLog[];
  const savePomodoroLog = (entry: PomodoroLog) => update((s) => ({ ...s, journal: { ...s.journal, pomodoro: [...((Array.isArray(s.journal["pomodoro"]) ? s.journal["pomodoro"] : []) as PomodoroLog[]), entry].slice(-100) } }));
  const checkpoint = plan.checkpoints.find((c) => c.day === day);
  const level = promptLevelForDay(day);
  const prompts = plan.speakingPrompts[level];
  const prompt = prompts[promptIndex ?? ((day - 1) % prompts.length)]!;
  const toggleTask = (index: number) => update((s) => ({ ...s, tasks: { ...s.tasks, [key]: { ...s.tasks[key], [index]: !s.tasks[key]?.[index] } } }));
  const toggleOutput = () => update((s) => ({ ...s, tasks: { ...s.tasks, [key]: { ...s.tasks[key], output: !s.tasks[key]?.["output"] } } }));
  const setMetric = (metric: "listening" | "speaking" | "naturalness" | "ielts", value: string) => update((s) => {
    const dayMetrics = { ...(s.metrics[key] || {}) };
    if (value === "") delete dayMetrics[metric];
    else dayMetrics[metric] = Math.max(0, Math.min(100, Number(value)));
    return { ...s, metrics: { ...s.metrics, [key]: dayMetrics } };
  });
  const complete = () => update((s) => { if (done) { const doneAt = { ...s.doneAt }; Object.keys(doneAt).forEach((k) => { if (Number(k) >= day) delete doneAt[k]; }); return { ...s, completed: s.completed.filter((n) => n < day), doneAt }; } return { ...s, completed: [...s.completed, day].sort((a, b) => a - b), doneAt: { ...s.doneAt, [key]: new Date().toISOString() } }; });
  const catchUpThroughDay = () => {
    if (!unlocked || done || day <= 1) return;
    const missing = day - state.completed.length;
    if (missing <= 0) return;
    if (!window.confirm(`این کار روزهای ۱ تا ${fa(day)} را تکمیل‌شده علامت می‌زند. فقط تاریخ فعالیت امروز ثبت می‌شود و برای روزهای قبلی سابقهٔ ساختگی ایجاد نمی‌شود. ادامه می‌دهی؟`)) return;
    update((s) => ({ ...s, completed: Array.from({ length: day }, (_, index) => index + 1), doneAt: { ...s.doneAt, [key]: new Date().toISOString() } }));
  };
  const saveEdit = () => {
    try {
      const parsed = JSON.parse(draft) as Partial<PlanDay>;
      if (!parsed || typeof parsed !== "object" || (parsed.tasks !== undefined && (!Array.isArray(parsed.tasks) || parsed.tasks.some((x) => typeof x !== "string")))) throw new Error("ساختار نامعتبر");
      update((s) => ({ ...s, dayEdits: { ...s.dayEdits, [key]: { ...parsed, day } } })); setEditing(false);
    } catch { window.alert("JSON معتبر نیست. ساختار عنوان، هدف، tasks و output را بررسی کن."); }
  };
  const addNotebookItem = (type: "phrase" | "error") => {
    if (!phrase.trim()) return;
    const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, day, type, text: phrase.trim(), correction: correction.trim(), createdAt: new Date().toISOString() };
    update((s) => ({ ...s, tools: { ...s.tools, notebook: [...((s.tools["notebook"] as typeof entry[]) || []), entry] } })); setPhrase(""); setCorrection("");
  };
  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { window.alert("ضبط صدا در این مرورگر پشتیبانی نمی‌شود."); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); chunks.current = [];
      const media = new MediaRecorder(stream); recorder.current = media;
      media.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
      media.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunks.current, { type: media.mimeType || "audio/webm" });
        void saveRecording(recordingKey, blob).then(() => { setAudioUrl(URL.createObjectURL(blob)); setAudioStatus("ضبط با موفقیت در حافظه محلی ذخیره شد."); }).catch(() => { setAudioUrl(URL.createObjectURL(blob)); setAudioStatus("ضبط فقط تا زمان بسته بودن این صفحه در دسترس است؛ ذخیره پایدار ناموفق بود."); });
      };
      media.start(); setRecording(true); setAudioStatus("در حال ضبط…");
    } catch { window.alert("دسترسی میکروفون داده نشد. مجوز سایت و اتصال امن HTTPS را بررسی کن."); }
  };
  const stopRecording = () => { recorder.current?.stop(); setRecording(false); };
  const randomizePrompt = () => {
    if (prompts.length <= 1) return;
    const currentIndex = promptIndex ?? ((day - 1) % prompts.length);
    let next = currentIndex;
    while (next === currentIndex) next = Math.floor(Math.random() * prompts.length);
    setPromptIndex(next);
  };
  const copySpeakingPrompt = async () => {
    const text = [prompt.en, prompt.fa, prompt.starter].filter(Boolean).join("\n");
    try { await navigator.clipboard.writeText(text); window.alert("موضوع Speaking کپی شد."); }
    catch { window.alert("کپی خودکار در دسترس نیست؛ متن موضوع را دستی انتخاب کن."); }
  };
  const copyDaySummary = async () => {
    const rawSource = state.dayContent[key]?.trim() || dayMarkdown;
    let source = rawSource;
    try {
      const structured = JSON.parse(rawSource) as { type?: unknown; title?: unknown; content?: { markdown?: unknown }; objectives?: unknown; schedule?: unknown };
      if (structured?.type === "english_lesson" && typeof structured.content?.markdown === "string") {
        const objectives = Array.isArray(structured.objectives) ? structured.objectives.filter((item): item is string => typeof item === "string") : [];
        const schedule = Array.isArray(structured.schedule) ? structured.schedule.map((item) => {
          if (!item || typeof item !== "object") return "";
          const entry = item as { title?: unknown; minutes?: unknown };
          return typeof entry.title === "string" ? `${entry.title}${typeof entry.minutes === "number" ? ` (${entry.minutes} min)` : ""}` : "";
        }).filter(Boolean) : [];
        source = [typeof structured.title === "string" ? `# ${structured.title}` : "", "## اهداف امروز", ...objectives.map((item) => `- ${item}`), "## برنامه زمانی", ...schedule.map((item) => `- ${item}`), structured.content.markdown].filter(Boolean).join("\n\n");
      }
    } catch { /* Legacy Markdown remains supported without migration. */ }
    const plain = source
      .replace(/```[\s\S]*?```/g, " [کد] ")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/^\s{0,3}#{1,6}\s*/gm, "")
      .replace(/^\s*>\s?/gm, "")
      .replace(/^\s*[-*+]\s+/gm, "• ")
      .replace(/^\s*\d+[.)]\s+/gm, "• ")
      .replace(/\|/g, " ")
      .replace(/[*_~`]/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    const summaryChars = Array.from(plain);
    const concise = summaryChars.slice(0, 1200).join("") + (summaryChars.length > 1200 ? "…" : "");
    const summary = [`خلاصه روز ${day}: ${dayLabel(item)}`, displayDate ? `تاریخ: ${displayDate}` : "", item.phaseTitle, item.weekTitle, concise].filter(Boolean).join("\n\n");
    try { await navigator.clipboard.writeText(summary); window.alert("خلاصه روز کپی شد."); }
    catch { window.alert("کپی خودکار در دسترس نیست؛ متن را می‌توانی از محتوای روز برداری."); }
  };
  const openNewDayNote = () => {
    setNoteDraft({ noteId: null, title: "", content: "", createdAt: new Date().toISOString() });
    setNoteDraftPreview(false);
    setNoteDialogOpen(true);
  };
  const openEditDayNote = (note: PlanDayNote) => {
    setNoteDraft({ noteId: note.noteId, title: note.title, content: note.content, createdAt: note.createdAt });
    setNoteDraftPreview(false);
    setNoteDialogOpen(true);
  };
  const saveDayNote = () => {
    if (!noteDraft) return;
    const title = noteDraft.title.trim();
    if (!title) { window.alert("برای یادداشت یک عنوان وارد کن."); return; }
    const now = new Date().toISOString();
    const noteId = noteDraft.noteId || (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `day-note-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    const saved = update((s) => {
      const existing = s.dayNotes.find((note) => note.noteId === noteId);
      const nextNote: PlanDayNote = { noteId, dayId, day, title, content: noteDraft.content, createdAt: existing?.createdAt || noteDraft.createdAt || now, updatedAt: now, ...(existing?.legacySource ? { legacySource: existing.legacySource } : {}) };
      const notes = { ...s.notes };
      const journal = { ...s.journal };
      if (existing?.legacySource === "legacy" || existing?.legacySource === "both" || existing?.legacySource === "notes") notes[key] = noteDraft.content;
      if (existing?.legacySource === "legacy" || existing?.legacySource === "both" || existing?.legacySource === "journal") journal[key] = noteDraft.content;
      return { ...s, dayNotes: upsertPlanDayNote(s.dayNotes, nextNote), notes, journal };
    });
    if (!saved) return;
    setNoteDialogOpen(false);
    setNoteDraft(null);
  };
  const requestCloseDayNote = () => {
    if (!noteDraft) { setNoteDialogOpen(false); return; }
    const existing = noteDraft.noteId ? currentDayNotes.find((note) => note.noteId === noteDraft.noteId) : undefined;
    const dirty = existing ? (existing.title !== noteDraft.title || existing.content !== noteDraft.content) : !!(noteDraft.title.trim() || noteDraft.content.trim());
    if (dirty) {
      if (window.confirm("تغییرات ذخیره نشده‌اند. ابتدا ذخیره شوند؟")) { saveDayNote(); return; }
      if (!window.confirm("بدون ذخیره بسته شود؟ متن واردشده از بین می‌رود.")) return;
    }
    setNoteDialogOpen(false);
    setNoteDraft(null);
  };
  const deleteDayNote = (note: PlanDayNote) => {
    if (!window.confirm(`یادداشت «${note.title}» حذف شود؟ این کار قابل بازگشت نیست.`)) return;
    if (previewDayNote?.noteId === note.noteId) setPreviewDayNote(null);
    update((s) => {
      const notes = { ...s.notes };
      const journal = { ...s.journal };
      if (note.legacySource === "legacy" || note.legacySource === "both" || note.legacySource === "notes") delete notes[String(day)];
      if (note.legacySource === "legacy" || note.legacySource === "both" || note.legacySource === "journal") delete journal[String(day)];
      return { ...s, dayNotes: removePlanDayNote(s.dayNotes, note.noteId), notes, journal };
    });
  };
  const dayMarkdown = [
    `## هدف امروز`, item.phaseGoal, "",
    `## تمرین‌های امروز`, ...item.tasks.map((task, index) => `${index + 1}. ${task}`), "",
    `## خروجی مورد انتظار`, item.output,
  ].join("\n");
  const modernNotebook = (state.tools["notebook"] as Array<{ id: string; day: number; type: string; text: string; correction: string }> | undefined) || [];
  const classicNotebook = (state.tools["nb"] as Array<{ id: string | number; day: number; t: string; a: string; b: string }> | undefined) || [];
  const savedNotebook = [...modernNotebook, ...classicNotebook.map((entry) => ({ id: String(entry.id), day: entry.day, type: entry.t === "err" ? "error" : "phrase", text: entry.a, correction: entry.b }))];
  const currentNotebook = savedNotebook.filter((entry) => entry.day === day);
  const copyNotebook = async () => { const text = "You are my English coach. Create 8 short drills from these phrases and mistakes, one at a time, and wait for my answer after each.\n\n" + savedNotebook.slice(-20).map((entry) => `${entry.type === "error" ? "MISTAKE" : "PHRASE"}: ${entry.text}${entry.correction ? ` => ${entry.correction}` : ""}`).join("\n"); try { await navigator.clipboard.writeText(text); window.alert("دفترچه برای مربی مکالمه کپی شد."); } catch { window.alert("کپی انجام نشد."); } };
  const exportNotebook = () => { const quote = (value: string) => `"${String(value).replace(/"/g, '""')}"`; const csv = "\uFEFFtype,day,text,correction\n" + savedNotebook.map((entry) => [entry.type, entry.day, quote(entry.text), quote(entry.correction)].join(",")).join("\n"); const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = "english-passport-notebook.csv"; anchor.click(); URL.revokeObjectURL(url); };
  return <AppShell title={`روز ${fa(day)}: ${dayLabel(item)}`} subtitle={`${item.phaseTitle} · ${item.weekTitle}`} actions={<div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:min-w-[22rem]">
      <Button size="sm" variant="soft" className={`${dayActionButton} col-span-2`} onClick={() => setViewer("day")}><Maximize2 /> نمایش کامل روز</Button>
      <Button size="sm" variant="glass" className={dayActionButton} onClick={() => void copyDaySummary()}><Copy /> کپی خلاصه روز</Button>
      <Button size="sm" variant="glass" className={dayActionButton} onClick={() => { setDraft(JSON.stringify(item, null, 2)); setEditing((v) => !v); }}><FilePenLine /> {editing ? "بستن ویرایش" : "ویرایش محتوا"}</Button>
    </div>}>
    {!unlocked ? <div className="mb-3 rounded-xl bg-primary-soft p-3 text-sm"><Lock className="ml-1 inline size-4" /> این روز هنوز قفل است؛ ابتدا روز {fa(day - 1)} را کامل کن. محتوای آموزشی قابل مشاهده است.</div> : null}
    {checkpoint ? <div className="mb-3 rounded-xl bg-accent/20 p-3 text-sm"><b>نقطه ارزیابی: {checkpoint.title}</b><p className="mt-1">{checkpoint.focus}</p></div> : null}
    {editing ? <section className={`${card} mb-3`}><h2 className="font-bold">ویرایش کامل محتوای روز {fa(day)}</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">ساختار JSON را تغییر بده. عنوان، هدف، تمرین‌ها و خروجی مورد انتظار قابل ویرایش‌اند. نسخه اصلی فایل آموزشی تغییر نمی‌کند و هر زمان می‌توانی ویرایش را حذف کنی.</p><Textarea className="mt-3 min-h-72 font-mono text-xs" value={draft} onChange={(e) => setDraft(e.target.value)} /><div className="mt-2 flex flex-wrap gap-2"><Button onClick={saveEdit}><Check /> ذخیره تغییرات</Button><Button variant="glass" onClick={() => { update((s) => { const dayEdits = { ...s.dayEdits }; delete dayEdits[key]; return { ...s, dayEdits }; }); setEditing(false); }}>بازگردانی محتوای اصلی</Button></div></section> : null}
    {saveError ? <p className="mb-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{saveError}</p> : null}
    <div className="grid gap-3 lg:grid-cols-[1fr_.65fr]">
      <section className={card}>
        <div className="mb-3 flex flex-wrap gap-2"><span className="rounded-full bg-primary-soft px-2.5 py-1 text-xs font-bold text-primary">هدف سطح: {item.level || promptLevelForDay(day)}</span>{item.estimatedMinutes ? <span className="rounded-full bg-glass-strong px-2.5 py-1 text-xs">حدود {fa(item.estimatedMinutes)} دقیقه</span> : null}</div>
        <h2 className="font-bold">هدف امروز</h2><p className="mt-2 text-sm leading-7">{item.phaseGoal}</p>
        {item.grammarFocus ? <div className="mt-3 rounded-xl bg-glass-strong p-3"><p className="text-xs font-bold text-primary">ساختار زبانی امروز</p><p className="mt-1 text-sm">{item.grammarFocus}</p></div> : null}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">تمرین‌های امروز</h2><span className="text-xs text-muted-foreground">{fa(Object.values(state.tasks[key] || {}).filter(Boolean).length)} از {fa(item.tasks.length + 1)} مورد انجام‌شده</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-foreground/10"><div className="h-full rounded-full bg-success transition-all" style={{ width: `${(item.tasks.length + 1) ? (Object.values(state.tasks[key] || {}).filter(Boolean).length / (item.tasks.length + 1)) * 100 : 0}%` }} /></div>
        <div className="mt-2 flex gap-2"><Button size="sm" variant="soft" disabled={!unlocked} onClick={() => update((s) => ({ ...s, tasks: { ...s.tasks, [key]: { ...Object.fromEntries(item.tasks.map((_, index) => [String(index), true])), output: true } } }))}>تکمیل همه</Button><Button size="sm" variant="glass" disabled={!unlocked} onClick={() => update((s) => { const tasks = { ...s.tasks }; delete tasks[key]; return { ...s, tasks }; })}>پاک‌کردن تیک‌ها</Button></div>
        <div className="mt-2 space-y-2">{item.tasks.map((task, index) => <label key={`${index}-${task.slice(0, 20)}`} className={`flex cursor-pointer gap-3 rounded-xl bg-glass-strong p-3 text-sm leading-7 ring-1 ring-border ${state.tasks[key]?.[index] ? "opacity-70" : ""}`}><input type="checkbox" className="mt-1.5 size-4 shrink-0 accent-current" disabled={!unlocked} checked={!!state.tasks[key]?.[index]} onChange={() => toggleTask(index)} /><span className={state.tasks[key]?.[index] ? "line-through" : ""}>{task}</span></label>)}</div>
        <h2 className="mt-5 font-bold">خروجی مورد انتظار</h2><label className={`mt-2 flex cursor-pointer gap-3 rounded-xl bg-primary-soft p-3 text-sm leading-7 ring-1 ring-border ${state.tasks[key]?.["output"] ? "opacity-80" : ""}`}><input type="checkbox" className="mt-1.5 size-4 shrink-0 accent-current" disabled={!unlocked} checked={!!state.tasks[key]?.["output"]} onChange={toggleOutput} /><span className={state.tasks[key]?.["output"] ? "line-through" : ""}>{item.output}</span></label>
        <section className="mt-5 rounded-2xl border border-border bg-glass-strong p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="font-bold">یادداشت‌های من</h2><p className="mt-1 text-xs text-muted-foreground">روز {fa(day)} · {fa(currentDayNotes.length)} یادداشت مستقل</p></div>
            <Button size="sm" onClick={openNewDayNote}><Plus /> افزودن یادداشت جدید</Button>
          </div>
          {currentDayNotes.length ? <>
            <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
              <Input value={noteSearch} onChange={(event) => setNoteSearch(event.target.value)} placeholder="جست‌وجو در عنوان و متن یادداشت‌ها…" aria-label="جست‌وجو در یادداشت‌های روز" />
              <select className="h-10 rounded-xl border bg-background px-3 text-sm" value={noteSort} onChange={(event) => setNoteSort(event.target.value as typeof noteSort)} aria-label="مرتب‌سازی یادداشت‌ها"><option value="updated">آخرین ویرایش</option><option value="created">تاریخ ایجاد</option><option value="title">عنوان</option></select>
            </div>
            {visibleDayNotes.length ? <ul className="mt-3 space-y-2">{visibleDayNotes.map((note) => <li key={note.noteId} className="min-w-0 rounded-xl border border-border bg-background/70 p-3">
              <div className="flex min-w-0 items-start justify-between gap-2"><div className="min-w-0 flex-1"><h3 className="break-words font-bold">{note.title}</h3><p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{markdownNoteExcerpt(note.content)}</p><p className="mt-2 text-[11px] leading-5 text-muted-foreground">ایجاد: {formatNoteDate(note.createdAt)} · آخرین ویرایش: {formatNoteDate(note.updatedAt)}</p></div></div>
              <div className="mt-2 grid grid-cols-3 gap-1.5"><Button className="min-w-0 px-2 text-xs sm:text-sm" size="sm" variant="glass" onClick={() => setPreviewDayNote(note)}><Eye className="size-3.5 shrink-0" /> پیش‌نمایش</Button><Button className="min-w-0 px-2 text-xs sm:text-sm" size="sm" variant="soft" onClick={() => openEditDayNote(note)}><FilePenLine className="size-3.5 shrink-0" /> ویرایش</Button><Button className="min-w-0 px-2 text-xs sm:text-sm" size="sm" variant="destructive" onClick={() => deleteDayNote(note)}><Trash2 className="size-3.5 shrink-0" /> حذف</Button></div>
            </li>)}</ul> : <p className="mt-3 text-center text-xs text-muted-foreground">یادداشتی با این جست‌وجو پیدا نشد.</p>}
          </> : <p className="mt-3 rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">هنوز یادداشتی برای این روز ثبت نکرده‌ای. می‌توانی برای Listening، Speaking، لغات و گرامر یادداشت‌های جداگانه بسازی.</p>}
          <p className="mt-3 text-[11px] leading-5 text-muted-foreground">یادداشت‌ها با شناسه مستقل و شناسه پایدار همین روز ذخیره می‌شوند و در بکاپ کامل برنامه قرار می‌گیرند.</p>
        </section>
        <div className="mt-4 grid grid-cols-2 gap-2"><Button className="min-w-0 px-2 text-xs sm:text-sm" disabled={!unlocked} variant={done ? "success" : "default"} onClick={complete}>{done ? <><CheckCircle2 /> لغو تکمیل روز</> : <><Check /> ثبت پایان روز</>}</Button>{day < TOTAL_DAYS ? <Button className="min-w-0 px-2 text-xs sm:text-sm" variant="soft" asChild><Link to="/plan/$day" params={{ day: String(day + 1) }}>روز بعد <ArrowLeft /></Link></Button> : <span />}</div>
        {day > 1 && !done && unlocked ? <Button className="mt-2 w-full" variant="soft" onClick={catchUpThroughDay}>تکمیل جبرانی تا روز {fa(day)} (ثبت روزهای قبل)</Button> : null}
        {day > 1 ? <div className="mt-2"><Button className="w-full" variant="glass" asChild><Link to="/plan/$day" params={{ day: String(day - 1) }}>روز قبل</Link></Button></div> : null}
      </section>
      <aside className="space-y-3">
        <section className={card}><h2 className="font-bold">نمره‌های امروز (۰ تا ۱۰۰)</h2><div className="mt-3 grid grid-cols-2 gap-2">{plan.metrics.map((metric) => <label key={metric.key} className="text-xs font-bold" style={{ color: metric.color }}>{metric.label}<Input type="number" min={0} max={100} className="mt-1" value={state.metrics[key]?.[metric.key] ?? ""} onChange={(e) => setMetric(metric.key, e.target.value)} /></label>)}</div></section>
        <DayReflection day={day} value={typeof (state.tools.dayReflection as Record<string, string> | undefined)?.[key] === "string" ? (state.tools.dayReflection as Record<string, string>)[key] : ""} onChange={(value) => update((s) => ({ ...s, tools: { ...s.tools, dayReflection: { ...((s.tools.dayReflection as Record<string, string> | undefined) || {}), [key]: value } } }))} />
        <DayLinks day={day} links={dayLinks(state, day)} update={update} />
        <section className={card}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">تمرین Speaking</h2><div className="flex flex-wrap gap-1"><Button size="sm" variant="glass" onClick={randomizePrompt}><Dices /> موضوع جدید</Button><Button size="sm" variant="glass" onClick={() => void copySpeakingPrompt()}><Copy /> کپی موضوع</Button></div></div><p dir="ltr" className="mt-3 text-left font-semibold">{prompt.en}</p><p className="mt-1 text-sm">{prompt.fa}</p><p dir="ltr" className="mt-2 text-left text-xs text-muted-foreground">{prompt.starter}</p><div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant={recording ? "destructive" : "default"} onClick={recording ? stopRecording : startRecording}>{recording ? <><Pause /> توقف ضبط</> : <><Mic /> ضبط Speaking</>}</Button>{audioUrl ? <a className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold" href={audioUrl} download={`english-passport-day-${day}-speaking.webm`}><Volume2 /> دریافت فایل</a> : null}{audioUrl ? <Button size="sm" variant="destructive" onClick={() => { void deleteRecording(recordingKey).then(() => { if (audioUrl) URL.revokeObjectURL(audioUrl); setAudioUrl(null); setAudioStatus("ضبط حذف شد."); }); }}>حذف ضبط</Button> : null}</div>{audioUrl ? <audio className="mt-3 w-full" controls src={audioUrl} /> : null}<p className="mt-2 text-[11px] leading-5 text-muted-foreground">{audioStatus || "ضبط صدا نیازمند مجوز میکروفون و اتصال امن HTTPS است. فایل ضبط‌شده در حافظه محلی مرورگر ذخیره می‌شود."}</p></section>
        <section className={card}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">دفترچه خطاها و عبارت‌ها</h2><div className="flex gap-1"><Button size="sm" variant="glass" onClick={() => void copyNotebook()}><Copy /> کپی برای مربی</Button><Button size="sm" variant="glass" onClick={exportNotebook}><Download /> CSV</Button></div></div><div className="mt-3 space-y-2"><Textarea value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="عبارت یا جمله‌ای که یاد گرفتی / اشتباهت…" disabled={!unlocked} /><Textarea value={correction} onChange={(e) => setCorrection(e.target.value)} placeholder="اصلاح یا ترجمه (اختیاری)…" disabled={!unlocked} /><div className="grid grid-cols-2 gap-2"><Button size="sm" onClick={() => addNotebookItem("phrase")} disabled={!unlocked || !phrase.trim()}>ثبت عبارت</Button><Button size="sm" variant="soft" onClick={() => addNotebookItem("error")} disabled={!unlocked || !phrase.trim()}>ثبت خطا</Button></div></div>{currentNotebook.length ? <ul className="mt-3 space-y-2">{currentNotebook.map((entry) => <li key={entry.id} className="rounded-xl bg-glass-strong p-3 text-sm"><b>{entry.type === "error" ? "خطا" : "عبارت"}</b><p dir="ltr" className="mt-1 text-left">{entry.text}</p>{entry.correction ? <p className="mt-1 text-muted-foreground">{entry.correction}</p> : null}<button className="mt-1 text-xs text-destructive" onClick={() => update((s) => ({ ...s, tools: { ...s.tools, notebook: modernNotebook.filter((x) => x.id !== entry.id), nb: classicNotebook.filter((x) => String(x.id) !== entry.id) } }))}><Trash2 className="ml-1 inline size-3" /> حذف</button></li>)}</ul> : null}</section>
        <Pomodoro logs={pomodoroLogs} onSave={savePomodoroLog} />
      </aside>
    </div>
    <Dialog open={noteDialogOpen} onOpenChange={(open) => { if (open) setNoteDialogOpen(true); else requestCloseDayNote(); }}>
      <DialogContent dir="ltr" className="content-viewer" onEscapeKeyDown={(event) => { event.preventDefault(); requestCloseDayNote(); }} onInteractOutside={(event) => event.preventDefault()}>
      {/* The dialog element itself must be LTR: react-remove-scroll reads its direction to interpret horizontal
              scroll gestures, and an RTL lock root cancels every swipe/wheel on LTR scroll areas such as wide tables
              and code blocks. The RTL layout lives on an inner display:contents wrapper instead. */}
      <div dir="rtl" className="contents">
        <header className="flex shrink-0 flex-col gap-2 border-b border-border bg-background/95 px-3 py-3 backdrop-blur sm:px-5">
          <div className="flex min-w-0 items-start gap-2"><div className="min-w-0 flex-1"><DialogTitle className="text-base font-black sm:text-lg">{noteDraft?.noteId ? "ویرایش یادداشت" : "یادداشت جدید"} · روز {fa(day)}</DialogTitle><DialogDescription className="text-xs">عنوان و محتوای Markdown را جداگانه ذخیره کن.</DialogDescription></div><Button size="sm" variant="glass" onClick={requestCloseDayNote}>بستن</Button></div>
          <div className="flex flex-wrap items-center gap-2"><Button size="sm" variant={noteDraftPreview ? "glass" : "default"} onClick={() => setNoteDraftPreview(false)}>ویرایش</Button><Button size="sm" variant={noteDraftPreview ? "default" : "glass"} onClick={() => setNoteDraftPreview(true)}>پیش‌نمایش Markdown</Button></div>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-5">
          <label className="block text-sm font-bold">عنوان یادداشت<Input className="mt-1" value={noteDraft?.title ?? ""} onChange={(event) => setNoteDraft((current) => current ? { ...current, title: event.target.value } : current)} placeholder="مثلاً نکات مهم Listening" maxLength={140} /></label>
          {noteDraftPreview ? <div className="min-h-48 rounded-xl border bg-glass-strong p-3">{noteDraft?.content.trim() ? <MarkdownPreview value={noteDraft.content} asteriskLists /> : <p className="py-8 text-center text-sm text-muted-foreground">محتوایی برای پیش‌نمایش وجود ندارد.</p>}</div> : <label className="block text-sm font-bold">محتوا (Markdown)<Textarea dir="auto" className="mt-1 h-[42dvh] min-h-48 max-h-[58dvh] resize-y overflow-y-auto bg-glass-strong font-mono text-base leading-7 sm:text-sm" value={noteDraft?.content ?? ""} onChange={(event) => setNoteDraft((current) => current ? { ...current, content: event.target.value } : current)} placeholder={'نکات را اینجا بنویس…\n\n## نکته مهم\n- مورد اول\n- مورد دوم'} /></label>}
          {noteDraft?.createdAt ? <p className="text-[11px] text-muted-foreground">تاریخ ایجاد: {formatNoteDate(noteDraft.createdAt)}</p> : null}
        </div>
        <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border bg-background/95 p-3 sm:px-5"><Button variant="glass" onClick={requestCloseDayNote}>انصراف</Button><Button variant="success" onClick={saveDayNote} disabled={!noteDraft?.title.trim()}><Check /> ذخیره یادداشت</Button></footer>
      </div>
      </DialogContent>
    </Dialog>
    <ContentViewerDialog
      open={Boolean(previewDayNote)}
      onOpenChange={(open) => { if (!open) setPreviewDayNote(null); }}
      title={previewDayNote?.title || "پیش‌نمایش یادداشت"}
      subtitle={previewDayNote ? `روز ${fa(previewDayNote.day)} · ایجاد: ${formatNoteDate(previewDayNote.createdAt)} · ویرایش: ${formatNoteDate(previewDayNote.updatedAt)}` : ""}
      value={previewDayNote?.content ?? ""}
      startMode="preview"
      asteriskLists
    />
    <DayAudioPlayer day={day} lessonSource={state.dayContent[key] ?? dayMarkdown} controlsVisible={viewer === "day"} />
    <ContentViewerDialog open={viewer === "day"} onOpenChange={(open) => setViewer(open ? "day" : null)} title={`محتوای کامل روز ${fa(day)}: ${dayLabel(item)}`} value={state.dayContent[key] ?? dayMarkdown} onSave={(content) => { update((s) => ({ ...s, dayContent: { ...s.dayContent, [key]: content } })); }} startMode="preview" variant="lesson" placeholder="محتوای کامل روز را به‌صورت JSON با type: english_lesson یا Markdown وارد کن…"
      before={<><div className="mb-3 flex flex-wrap gap-1.5 text-[11px]"><span className="rounded-full bg-primary-soft px-2 py-0.5 font-bold text-primary">{item.phaseTitle}</span><span className="rounded-full bg-foreground/5 px-2 py-0.5">{item.weekTitle}</span>{displayDate ? <span className="rounded-full bg-foreground/5 px-2 py-0.5" dir="ltr">{displayDate}</span> : null}</div>{dayLinks(state, day).length ? <><h3 className="mt-4 mb-2 font-bold">لینک‌ها و منابع</h3><ul className="space-y-1 text-sm">{dayLinks(state, day).map((l) => <li key={l.id}><a className="break-all text-primary underline" href={l.url} target="_blank" rel="noopener noreferrer">{l.title || l.url}</a>{l.note ? <span className="text-muted-foreground"> — {l.note}</span> : null}</li>)}</ul></> : null}</>} />
  </AppShell>;
}

function DayReflection({ day, value, onChange }: { day: number; value: string; onChange: (value: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const prompts = ["امروز چه چیزی را بهتر از قبل فهمیدم؟", "کدام جمله یا عبارت را بدون نگاه‌کردن می‌توانم بگویم؟", "هنوز در Listening یا Speaking کجا مشکل دارم؟", "فردا چه چیزی را باید ۵ دقیقه مرور کنم؟"];
  return <section className={card}>
    <button type="button" className="flex w-full items-center justify-between gap-2 text-right" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}><span><b>مرور و ارزیابی پایان روز</b><small className="mt-1 block text-xs font-normal text-muted-foreground">ثبت آموخته‌ها، دشواری‌ها و هدف مرور فردا · روز {fa(day)}</small></span><ChevronDown className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`} /></button>
    {expanded ? <div className="mt-3 space-y-3"><div className="rounded-xl bg-glass-strong p-3"><b className="text-xs">پرسش‌های مرور</b><ol className="mt-2 list-decimal space-y-1.5 pr-5 text-xs leading-6">{prompts.map((prompt) => <li key={prompt}>{prompt}</li>)}</ol></div><label className="block text-xs font-bold">پاسخ‌ها و نکته‌ای که باید فردا مرور کنم<textarea value={value} onChange={(event) => onChange(event.target.value)} rows={5} maxLength={4000} placeholder="مثلاً امروز تفاوت ... را یاد گرفتم؛ هنوز در تلفظ ... مشکل دارم." className="mt-2 min-h-28 w-full rounded-xl border bg-background p-3 text-sm leading-7" /></label><p className="text-[11px] text-muted-foreground">این یادداشت به‌صورت خودکار در اطلاعات پیشرفت برنامه و بکاپ ذخیره می‌شود.</p></div> : null}
  </section>;
}

function setLinks(update: (fn: (s: PlanState) => PlanState) => void, fn: (links: DayLink[]) => DayLink[]) {
  update((s) => ({ ...s, tools: { ...s.tools, links: fn(allLinks(s)) } }));
}
const hostOf = (href: string) => { try { return new URL(href).hostname.replace(/^www\./, ""); } catch { return href; } };

function LinkItem({ link, update, showDay }: { link: DayLink; update: (fn: (s: PlanState) => PlanState) => void; showDay?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(link.title);
  const [note, setNote] = useState(link.note);
  const [kind, setKind] = useState<LinkKind>(link.kind ?? guessLinkKind(link.url));
  const save = () => { setLinks(update, (list) => list.map((l) => (l.id === link.id ? { ...l, title: title.trim(), note: note.trim(), kind, updatedAt: new Date().toISOString() } : l))); setEditing(false); };
  const shownKind = link.kind ?? guessLinkKind(link.url);
  return <li className="rounded-xl bg-glass-strong p-3 text-sm">
    {editing ? <div className="space-y-2">
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان" aria-label="عنوان لینک" />
      <select className="h-10 w-full rounded-xl border bg-background px-3 text-sm" value={kind} onChange={(e) => setKind(e.target.value as LinkKind)} aria-label="نوع منبع">{(Object.keys(LINK_KINDS) as LinkKind[]).map((k) => <option key={k} value={k}>{LINK_KINDS[k]}</option>)}</select>
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="یادداشت اختصاصی دربارهٔ این منبع…" className="min-h-20" aria-label="یادداشت لینک" />
      <div className="flex gap-2"><Button size="sm" onClick={save}>ذخیره</Button><Button size="sm" variant="soft" onClick={() => { setEditing(false); setTitle(link.title); setNote(link.note); setKind(shownKind); }}>انصراف</Button></div>
    </div> : <>
      <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-bold text-primary">{LINK_KINDS[shownKind]}</span>{showDay ? <Link to="/plan/$day" params={{ day: String(link.day) }} className="rounded-full bg-foreground/5 px-2 py-0.5 text-[11px] font-bold">روز {fa(link.day)}</Link> : null}</div>
      <a href={link.url} target="_blank" rel="noopener noreferrer" className="mt-1 flex items-start gap-2 font-semibold text-primary hover:underline"><ExternalLink className="mt-0.5 size-4 shrink-0" /><span className="break-all">{link.title || hostOf(link.url)}</span></a>
      {link.title ? <p dir="ltr" className="mt-1 break-all text-left text-[11px] text-muted-foreground">{hostOf(link.url)}</p> : null}
      {link.note ? <p className="mt-1 whitespace-pre-wrap leading-6">{link.note}</p> : null}
      <div className="mt-1 flex gap-3 text-xs"><button type="button" className="text-muted-foreground" onClick={() => { void navigator.clipboard?.writeText(link.url); }}><Copy className="ml-1 inline size-3" /> کپی</button><button type="button" className="text-muted-foreground" onClick={() => setEditing(true)}><FilePenLine className="ml-1 inline size-3" /> ویرایش</button><button type="button" className="text-destructive" onClick={() => { if (window.confirm("این لینک حذف شود؟")) setLinks(update, (list) => list.filter((l) => l.id !== link.id)); }}><Trash2 className="ml-1 inline size-3" /> حذف</button></div>
    </>}
  </li>;
}

function DayLinks({ day, links, update }: { day: number; links: DayLink[]; update: (fn: (s: PlanState) => PlanState) => void }) {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [kind, setKind] = useState<LinkKind | "auto">("auto");
  const [error, setError] = useState("");
  const save = () => {
    const href = normalizeLinkUrl(url);
    if (!href) { setError("این آدرس معتبر نیست؛ مثلاً youtube.com/watch?v=… را وارد کن."); return; }
    if (allLinks({ tools: { links } } as unknown as PlanState).some((l) => l.url === href)) { setError("این لینک قبلاً برای همین روز ذخیره شده است."); return; }
    const entry: DayLink = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, day, url: href, title: title.trim(), note: note.trim(), createdAt: new Date().toISOString(), kind: kind === "auto" ? guessLinkKind(href) : kind };
    setLinks(update, (list) => [...list, entry]);
    setUrl(""); setTitle(""); setNote(""); setKind("auto"); setError("");
  };
  return <section className={card}>
    <h2 className="flex items-center gap-2 font-bold"><Link2 className="size-4" /> لینک‌ها و منابع آموزشی این روز</h2>
    <p className="mt-1 text-xs leading-6 text-muted-foreground">ویدیو، مقاله، پادکست، کتاب یا ابزار مرتبط با این روز را همراه یادداشت اختصاصی نگه دار. همه در بکاپ کامل ذخیره می‌شوند.</p>
    <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Input dir="ltr" inputMode="url" className="text-left" value={url} onChange={(e) => { setUrl(e.target.value); setError(""); }} placeholder="https://…" aria-label="آدرس لینک" />
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان (اختیاری)" aria-label="عنوان لینک" />
      <select className="h-10 w-full rounded-xl border bg-background px-3 text-sm" value={kind} onChange={(e) => setKind(e.target.value as LinkKind | "auto")} aria-label="نوع منبع"><option value="auto">نوع منبع: تشخیص خودکار</option>{(Object.keys(LINK_KINDS) as LinkKind[]).map((k) => <option key={k} value={k}>{LINK_KINDS[k]}</option>)}</select>
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="یادداشت اختصاصی دربارهٔ این منبع (اختیاری)…" className="min-h-16" aria-label="یادداشت لینک" />
      {error ? <p className="text-xs text-destructive" role="alert">{error}</p> : null}
      <Button type="submit" size="sm" className="w-full" disabled={!url.trim()}><Plus /> ذخیره منبع</Button>
    </form>
    {links.length ? <ul className="mt-3 space-y-2">{links.map((l) => <LinkItem key={l.id} link={l} update={update} />)}</ul> : <p className="mt-3 text-xs text-muted-foreground">هنوز منبعی برای این روز ذخیره نشده.</p>}
  </section>;
}

/** All saved links across the 720 days, searchable and filterable by type. */
export function SavedResources({ state, update }: { state: PlanState; update: (fn: (s: PlanState) => PlanState) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<LinkKind | "all">("all");
  const links = allLinks(state);
  const q = query.trim().toLowerCase();
  const shown = links.filter((l) => (kind === "all" || (l.kind ?? guessLinkKind(l.url)) === kind) && (!q || `${l.title} ${l.note} ${l.url} روز ${l.day}`.toLowerCase().includes(q))).sort((a, b) => a.day - b.day || a.createdAt.localeCompare(b.createdAt));
  return <section className={`${card} mt-3`}>
    <button type="button" className="flex w-full items-center justify-between gap-2 text-right" aria-expanded={open} onClick={() => setOpen((v) => !v)}><h2 className="flex items-center gap-2 font-bold"><Link2 className="size-4" /> منابع و لینک‌های ذخیره‌شده <span className="rounded-full bg-primary-soft px-2 text-xs text-primary">{fa(links.length)}</span></h2><ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} /></button>
    {open ? <div className="mt-3 space-y-3">
      {links.length ? <>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]"><SearchField value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جست‌وجو در عنوان، یادداشت یا آدرس…" /><select className="h-11 rounded-xl border bg-background px-3 text-sm" value={kind} onChange={(e) => setKind(e.target.value as LinkKind | "all")} aria-label="فیلتر نوع منبع"><option value="all">همهٔ انواع</option>{(Object.keys(LINK_KINDS) as LinkKind[]).map((k) => <option key={k} value={k}>{LINK_KINDS[k]}</option>)}</select></div>
        {shown.length ? <ul className="space-y-2">{shown.map((l) => <LinkItem key={l.id} link={l} update={update} showDay />)}</ul> : <p className="text-xs text-muted-foreground">موردی با این جست‌وجو پیدا نشد.</p>}
      </> : <p className="text-sm text-muted-foreground">هنوز منبعی ذخیره نکرده‌ای. از صفحهٔ هر روز، بخش «لینک‌ها و منابع آموزشی» را پر کن.</p>}
    </div> : null}
  </section>;
}
