import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft, ArrowLeftRight, AudioLines, Flame, Puzzle, BookOpen, Bookmark, Check, CheckCircle2, ChevronLeft, ChevronDown, ChevronRight, CircleHelp,
  Clock3, Download, FileJson, FilePenLine, FileText, Folder, GraduationCap, Headphones,
  LibraryBig, Maximize2, Plus, FolderPlus, RotateCcw, Search, Shuffle, Sparkles, Trash2, Trophy, Upload, Volume2,
} from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { ClipboardEvent, ReactNode } from "react";

import { AppShell, EmptyState, SearchField } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StudyMode } from "@/components/study-mode";
import { MarkdownPreview, SubtitleTablePreview } from "@/components/markdown-preview";
import { ContentViewerDialog } from "@/components/content-viewer";
import { ReviewQueues } from "@/components/review-queues";
import { SyncPanel } from "@/components/backup-center";
import { InstallAppCard } from "@/components/install-app-card";
import { ClassicPreviewSection } from "@/components/classic-preview";
import { ClientOnly } from "@tanstack/react-router";
import { dictionaryEntries, finalReview, lessons, quizQuestions } from "@/lib/course-data";
import { canonicalLibraryId, dedupeGrammarItems, dedupeNoteItems, defaultCourseState, makeId, STORE_KEY, type CourseState, type GrammarItem, type NoteItem, useCourseStore } from "@/lib/course-store";
import { getAllReviewCards, getCardKey, getLegacyDueCards, getLegacyReviewStats, getLegacyReviewDiagnostics, getLegacySchedule, getReviewCard, rateLegacyCard, updateLegacyReviewSettings, type LegacyReviewCard } from "@/lib/legacy-fsrs";
import { addToLeitner } from "@/lib/leitner-store";
import { downloadBackup, lastBackupReport, lastRestoreReport, restoreBackupText } from "@/lib/backup";
import { clearRecordings } from "@/lib/audio-storage";
import { readPositions, saveReversePosition } from "@/lib/card-tools";
import { defaultAppState, readRawAppState, writeRawAppState } from "@/lib/app-state";
import { freshPlan, usePlan } from "@/lib/plan-store";

const card = "glass-panel p-4 sm:p-5";
const inputClass = "bg-glass-strong";
const speakEnglish = (value: string) => {
  if (!("speechSynthesis" in window) || !value.trim()) return;
  const utterance = new SpeechSynthesisUtterance(value);
  utterance.lang = "en-US";
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
};

export function SessionsPage() {
  const { state } = useCourseStore();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "done" | "next">("all");
  const visible = lessons.filter((lesson) => {
    const matches = `${lesson.title} ${lesson.topic} ${lesson.summary}`.toLowerCase().includes(query.toLowerCase());
    return matches && (filter === "all" || (filter === "done" ? state.completedLessons.includes(lesson.id) : !state.completedLessons.includes(lesson.id)));
  });
  return <AppShell title="جلسات دوره" subtitle={`${state.completedLessons.length} جلسه از ۴۶ جلسه کامل شده`} actions={<Button asChild><Link to="/sessions/$sessionId" params={{ sessionId: String(state.currentLesson) }}>ادامه مطالعه <ArrowLeft /></Link></Button>}>
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]"><SearchField value={query} onChange={(event) => setQuery(event.target.value)} placeholder="جست‌وجوی موضوع یا جلسه…" /><div className="grid grid-cols-3 gap-2 sm:flex">{([['all','همه'],['done','تمام‌شده'],['next','باقی‌مانده']] as const).map(([value,label]) => <Button key={value} variant={filter === value ? "default" : "glass"} onClick={() => setFilter(value)}>{label}</Button>)}</div></div>
    {visible.length ? <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{visible.map((lesson) => { const done = state.completedLessons.includes(lesson.id); const active = state.currentLesson === lesson.id; return <Link key={lesson.id} to="/sessions/$sessionId" params={{ sessionId: String(lesson.id) }} className={`session-card ${active ? "session-card-active" : ""}`}>
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${done ? "bg-success-soft text-success" : "bg-primary-soft text-primary"}`}>{done ? <Check className="size-5" /> : <BookOpen className="size-5" />}</span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5"><b className="shrink-0 text-sm font-extrabold">جلسه {lesson.legacyId}</b>{active ? <small className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">فعال</small> : null}{done ? <small className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-bold text-success">کامل</small> : null}</span>
        <span dir="ltr" className="mt-1 block truncate text-left font-display text-sm font-bold">{lesson.topic}</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{lesson.subtitleFa}</span>
        <span className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground"><Clock3 className="size-3 shrink-0" /> {lesson.sections.reduce((n, sec) => n + sec.items.length, 0)} جمله · {lesson.vocabulary.length} واژه</span>
      </span>
    </Link>; })}</div> : <div className="mt-4"><EmptyState title="جلسه‌ای پیدا نشد" text="عبارت جست‌وجو یا فیلتر را تغییر بده." /></div>}
  </AppShell>;
}

export function LessonPage({ sessionId }: { sessionId: string }) {
  const { state, update, ready } = useCourseStore();
  const navigate = useNavigate();
  const base = lessons.find((item) => item.id === Number(sessionId));
  // Opening a session makes it the active one (dashboard, quiz and "continue" follow it). Wait for saved data first so nothing is overwritten.
  const baseId = base?.id;
  const activated = useRef<number | null>(null);
  useEffect(() => {
    if (!ready || !baseId || activated.current === baseId) return;
    activated.current = baseId;
    update((current) => (current.currentLesson === baseId ? current : { ...current, currentLesson: baseId }));
  }, [ready, baseId, update]);
  const lesson = base ? state.sessionEdits[String(base.id)] || base : undefined;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [view, setView] = useState<"study" | "list">("study");
  if (!lesson || !base) return <AppShell title="جلسه پیدا نشد"><EmptyState title="این جلسه وجود ندارد" text="از فهرست جلسات یک مورد را انتخاب کنید." /></AppShell>;
  const done = state.completedLessons.includes(lesson.id);
  const complete = () => update((current) => ({ ...current, completedLessons: [...new Set([...current.completedLessons, lesson.id])], currentLesson: Math.min(lessons.length, lesson.id + 1) }));
  const saveEdit = () => {
    try {
      const parsed = JSON.parse(draft) as typeof lesson;
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.sections) || parsed.sections.some((section) => !section || typeof section.name !== "string" || !Array.isArray(section.items))) throw new Error("invalid lesson");
      update((current) => ({ ...current, sessionEdits: { ...current.sessionEdits, [String(lesson.id)]: { ...parsed, id: lesson.id, legacyId: lesson.legacyId, vocabulary: lesson.vocabulary } } }));
      setEditing(false);
    } catch { window.alert("ساختار JSON درس معتبر نیست. وجود sections و items را بررسی کن."); }
  };
  return <AppShell title={`جلسه ${lesson.legacyId}: ${lesson.topic}`} subtitle={`${lesson.title} · ${lesson.subtitleFa}`} actions={<div className="flex flex-wrap gap-2"><Button variant="glass" onClick={() => { setDraft(JSON.stringify(lesson, null, 2)); setEditing((value) => !value); }}><FilePenLine /> {editing ? "بستن ویرایش" : "ویرایش کامل درس"}</Button><Button variant="glass" asChild><Link to="/sessions"><ChevronLeft /> همه جلسات</Link></Button></div>}>
    {editing ? <section className={`${card} mb-4`}><h2 className="font-bold">ویرایش محتوای کامل جلسه {lesson.legacyId}</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">عنوان، موضوع، توضیح، ضرب‌المثل، گرامر و تمام جمله‌ها و ترجمه‌ها قابل ویرایش‌اند. تغییرات فقط در مرورگر ذخیره می‌شوند و با پشتیبان کامل منتقل خواهند شد.</p><Textarea className="mt-3 min-h-80 font-mono text-xs" value={draft} onChange={(event) => setDraft(event.target.value)} /><div className="mt-2 flex flex-wrap gap-2"><Button onClick={saveEdit}><Check /> ذخیره و نمایش تغییرات</Button><Button variant="glass" onClick={() => { update((current) => { const sessionEdits = { ...current.sessionEdits }; delete sessionEdits[String(lesson.id)]; return { ...current, sessionEdits }; }); setEditing(false); }}>بازگردانی محتوای اصلی</Button></div></section> : null}
    <div className="mb-4 flex gap-2"><Button variant={view === "study" ? "default" : "glass"} onClick={() => setView("study")}>حالت کارت</Button><Button variant={view === "list" ? "default" : "glass"} onClick={() => setView("list")}>نمای کامل درس</Button><Button className="mr-auto" variant={done ? "success" : "soft"} onClick={complete}>{done ? <><CheckCircle2 /> جلسه کامل شده</> : <><Check /> ثبت پایان جلسه</>}</Button></div>
    {view === "study" ? <ClientOnly fallback={<div className={`${card} min-h-72`} />}><StudyMode source={{ sid: String(lesson.legacyId), title: lesson.title, topic: lesson.topic, subtitleFa: lesson.subtitleFa, proverbEn: lesson.proverbEn, proverbFa: lesson.proverbFa, overview: lesson.overview, sections: lesson.sections, baseSections: base.sections, switcher: lessons.map((l) => ({ id: l.id, legacyId: l.legacyId, label: `${l.legacyId}`, done: state.completedLessons.includes(l.id) })) }} /></ClientOnly> : <div className="grid gap-5 lg:grid-cols-[1fr_.55fr]"><article className={card}>
      <div className="flex items-center gap-2 text-sm font-bold text-primary"><GraduationCap className="size-5" /> هدف این جلسه</div><p className="mt-3 whitespace-pre-wrap leading-8">{lesson.overview || lesson.summary}</p>
      <div className="mt-4 rounded-xl bg-primary-soft p-3"><p dir="ltr" className="text-left font-display font-bold">{lesson.proverbEn}</p><p className="mt-1 text-sm">{lesson.proverbFa}</p></div>
      {lesson.sections.map((section, sectionIndex) => <section key={`${section.name}-${sectionIndex}`} className="mt-6"><h2 className="font-display text-lg font-extrabold">{section.name}</h2>{section.grammar ? <p className="mt-2 text-sm leading-7 text-muted-foreground">{section.grammar}</p> : null}<div className="mt-3 space-y-2">{section.items.map((item, i) => <div key={`${i}-${item.en.slice(0, 18)}`} className="rounded-xl bg-foreground/[0.04] p-3"><div className="flex items-start justify-between gap-2"><p dir="ltr" className="min-w-0 flex-1 text-left font-semibold">{item.en}{item.reply ? <span className="block text-muted-foreground">— {item.reply}</span> : null}</p><Button size="icon" variant="glass" aria-label="شنیدن جمله" onClick={() => speakEnglish(`${item.en}${item.reply ? ` ${item.reply}` : ""}`)}><Volume2 /></Button></div><p className="mt-1 text-sm">{item.fa}</p>{item.note ? <p className="mt-1 text-xs text-muted-foreground">{item.note}</p> : null}</div>)}</div></section>)}
      <Button className="mt-6 w-full" variant={done ? "success" : "default"} onClick={complete}>{done ? <><CheckCircle2 /> جلسه کامل شده</> : <><Check /> ثبت پایان جلسه</>}</Button>
      {lesson.id < 46 ? <Button className="mt-2 w-full" variant="soft" onClick={() => navigate({ to: "/sessions/$sessionId", params: { sessionId: String(lesson.id + 1) } })}>جلسه بعد <ArrowLeft /></Button> : null}
    </article><aside className={card}><h2 className="font-display font-extrabold">واژگان جلسه</h2><div className="mt-3 space-y-3">{lesson.vocabulary.map((item) => <div key={item.word} className="rounded-xl bg-glass-strong p-3 ring-1 ring-border"><div className="flex justify-between"><b dir="ltr" className="font-display">{item.word}</b><span className="text-sm">{item.meaning}</span></div><p dir="ltr" className="mt-2 text-left text-xs text-muted-foreground">{item.example}</p><Button className="mt-2" size="sm" variant={state.reviewWords.includes(item.word) ? "success" : "soft"} onClick={() => update((current) => ({ ...current, reviewWords: current.reviewWords.includes(item.word) ? current.reviewWords.filter((word) => word !== item.word) : [...current.reviewWords, item.word] }))}><Sparkles /> مرور</Button></div>)}</div></aside></div>}
  </AppShell>;
}


export function FinalReviewPage() {
  const { state, update } = useCourseStore();
  const currentReview = state.finalReviewEdit || finalReview;
  const [query, setQuery] = useState("");
  const [frView, setFrView] = useState<"study" | "list">("study");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const sections = currentReview.sections.map((section) => ({
    ...section,
    items: section.items.filter((item) => !query.trim() || `${item.en} ${item.fa} ${item.note || ""}`.toLowerCase().includes(query.trim().toLowerCase())),
  })).filter((section) => section.items.length);
  const saveEdit = () => {
    try {
      const parsed = JSON.parse(draft) as typeof currentReview;
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.sections) || parsed.sections.some((section) => !section || typeof section.name !== "string" || !Array.isArray(section.items) || section.items.some((item) => !item || typeof item.en !== "string"))) throw new Error("invalid final review");
      update((current) => ({ ...current, finalReviewEdit: { ...parsed, sections: parsed.sections.map((section) => ({ ...section, items: section.items.map((item) => ({ ...item })) })) } }));
      setEditing(false);
    } catch { window.alert("ساختار JSON معتبر نیست. وجود sections، نام هر بخش و فهرست items را بررسی کن."); }
  };
  return <AppShell title="مرور نهایی" subtitle="مرور یکپارچه جمله‌ها، ساختارها و نکات دوره" actions={<div className="flex flex-wrap gap-2"><Button variant="glass" onClick={() => { setDraft(JSON.stringify(currentReview, null, 2)); setEditing((value) => !value); }}><FilePenLine /> {editing ? "بستن ویرایش" : "ویرایش کامل محتوا"}</Button><Button variant="glass" asChild><Link to="/sessions"><BookOpen /> جلسات دوره</Link></Button></div>}>
    {editing ? <section className={`${card} mb-4`}><h2 className="font-bold">ویرایش کامل محتوای مرور نهایی</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">عنوان، توضیحات، ضرب‌المثل، نام بخش‌ها، نکات گرامری، جمله‌ها و ترجمه‌ها قابل ویرایش‌اند. تغییرات در داده‌های برنامه ذخیره و در بکاپ کامل نگهداری می‌شوند.</p><Textarea className="mt-3 min-h-80 font-mono text-xs" value={draft} onChange={(event) => setDraft(event.target.value)} /><div className="mt-2 flex flex-wrap gap-2"><Button onClick={saveEdit}><Check /> ذخیره و نمایش تغییرات</Button><Button variant="glass" onClick={() => { try { const legacy = JSON.parse(localStorage.getItem("englishPassportFullSessionEdits_v1") || "{}"); if (legacy && typeof legacy === "object") { delete legacy.final; localStorage.setItem("englishPassportFullSessionEdits_v1", JSON.stringify(legacy)); } } catch { /* ignore invalid legacy edit cache */ } update((current) => ({ ...current, finalReviewEdit: null })); setEditing(false); }}>بازگردانی محتوای اصلی</Button></div></section> : null}
    <div className="mb-4 flex gap-2"><Button variant={frView === "study" ? "default" : "glass"} onClick={() => setFrView("study")}>حالت کارت</Button><Button variant={frView === "list" ? "default" : "glass"} onClick={() => setFrView("list")}>فهرست و جست‌وجو</Button></div>
    {frView === "study" ? <ClientOnly fallback={<div className={`${card} min-h-72`} />}><StudyMode source={{ sid: "final", title: currentReview.title, topic: currentReview.topic, subtitleFa: currentReview.subtitleFa, proverbEn: currentReview.proverbEn, proverbFa: currentReview.proverbFa, overview: currentReview.overview, sections: currentReview.sections, baseSections: finalReview.sections }} /></ClientOnly> : <>
    <SearchField value={query} onChange={(event) => setQuery(event.target.value)} placeholder="جست‌وجو در جمله‌های انگلیسی و ترجمه‌ها…" />
    <section className={`${card} mt-4`}><h2 className="font-bold">هدف مرور نهایی</h2><p className="mt-2 text-sm leading-7">{currentReview.overview || "ساختارها و جمله‌های آموخته‌شده را با تمرکز بر کاربرد فعال مرور کن."}</p><div className="mt-3 rounded-xl bg-primary-soft p-3"><p dir="ltr" className="text-left font-semibold">{currentReview.proverbEn}</p><p className="mt-1 text-sm">{currentReview.proverbFa}</p></div></section>
    <div className="mt-4 space-y-3">{sections.map((section, sectionIndex) => <details key={`${section.name}-${sectionIndex}`} className={`${card} group`} open={sectionIndex === 0}><summary className="cursor-pointer list-none font-bold"><span className="flex items-center justify-between gap-3">{section.name}<span className="text-xs text-muted-foreground">{section.items.length} مورد</span></span></summary>{section.grammar ? <p className="mt-3 text-sm leading-7 text-muted-foreground">{section.grammar}</p> : null}<div className="mt-3 space-y-2">{section.items.map((item, index) => { const key = `final::${section.name}::${index}`; const saved = state.reviewWords.includes(item.en); return <article key={key} className="rounded-xl bg-glass-strong p-3"><div className="flex items-start justify-between gap-2"><p dir="ltr" className="min-w-0 flex-1 text-left font-semibold">{item.en}</p><Button size="icon" variant="glass" aria-label="شنیدن جمله" onClick={() => speakEnglish(`${item.en}${item.reply ? ` ${item.reply}` : ""}`)}><Volume2 /></Button></div>{item.reply ? <p dir="ltr" className="mt-1 text-left text-sm text-muted-foreground">{item.reply}</p> : null}<p className="mt-1 text-sm">{item.fa}</p>{item.note ? <p className="mt-1 text-xs text-muted-foreground">{item.note}</p> : null}<Button className="mt-2" size="sm" variant={saved ? "success" : "soft"} onClick={() => update((current) => ({ ...current, reviewWords: saved ? current.reviewWords.filter((word) => word !== item.en) : [...current.reviewWords, item.en] }))}><Sparkles /> {saved ? "در صف مرور" : "افزودن به مرور"}</Button></article>; })}</div></details>)}</div>
    {!sections.length ? <EmptyState title="نتیجه‌ای پیدا نشد" text="عبارت دیگری جست‌وجو کن." /> : null}
    </>}
  </AppShell>;
}


export function ReverseTranslationPage() {
  const { state, update } = useCourseStore();
  const cards = useMemo(() => {
    const sessionCards = lessons.flatMap((base) => {
      const lesson = state.sessionEdits[String(base.id)] || base;
      return lesson.sections.flatMap((section, sectionIndex) => section.items.map((item, itemIndex) => ({
        id: `${lesson.id}-${sectionIndex}-${itemIndex}`, lessonId: lesson.id, sessionNumber: lesson.legacyId, topic: lesson.topic, en: item.en, fa: item.fa,
        sectionIndex, itemIndex, reply: item.reply || "", note: item.note || "",
      })));
    });
    const review = state.finalReviewEdit || finalReview;
    const reviewCards = review.sections.flatMap((section, sectionIndex) => section.items.map((item, itemIndex) => ({
      id: `final-${sectionIndex}-${itemIndex}`, lessonId: 0, sessionNumber: "final", topic: review.topic || "مرور و تمرین نهایی", en: item.en, fa: item.fa,
      sectionIndex, itemIndex, reply: item.reply || "", note: item.note || "",
    })));
    return [...sessionCards, ...reviewCards];
  }, [state.sessionEdits, state.finalReviewEdit]);
  // Saved position/direction/known cards are read after mount (see effect below) so the server HTML matches.
  const [index, setIndex] = useState(0);
  const [restored, setRestored] = useState(false);
  const [lessonFilter, setLessonFilter] = useState("all");
  const [revealed, setRevealed] = useState(false);
  const [direction, setDirection] = useState<"fa-en" | "en-fa">("fa-en");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [draftEn, setDraftEn] = useState(""); const [draftFa, setDraftFa] = useState("");
  const [known, setKnown] = useState<string[]>([]);
  useEffect(() => {
    try { const saved = localStorage.getItem("englishPassportReverseIndex_v1"); if (saved !== null) setIndex(Math.max(0, Number(saved) || 0)); else { const positions = readPositions(); const lessonNumber = positions.rl || "1"; const target = positions.r[lessonNumber]?.p ?? 0; const first = cards.findIndex((item) => String(item.sessionNumber) === String(lessonNumber)); setIndex(first >= 0 ? first + target : 0); } } catch { /* keep 0 */ }
    try { if (localStorage.getItem("englishPassportReverseDirection_v1") === "en-fa") setDirection("en-fa"); } catch { /* keep default */ }
    try { const value = JSON.parse(localStorage.getItem("englishPassportReverseTranslationState_v1") || "[]"); if (Array.isArray(value)) setKnown(value.filter((x) => typeof x === "string")); } catch { /* keep empty */ }
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const visible = useMemo(() => cards.filter((item) => (lessonFilter === "all" || String(item.sessionNumber) === lessonFilter) && (!query.trim() || `${item.sessionNumber} ${item.topic} ${item.en} ${item.fa}`.toLowerCase().includes(query.trim().toLowerCase()))), [cards, query, lessonFilter]);
  const safeIndex = Math.min(index, Math.max(0, visible.length - 1));
  const item = visible[safeIndex];
  useEffect(() => { if (index !== safeIndex) setIndex(safeIndex); }, [index, safeIndex]);
  useEffect(() => { if (!restored) return; try { localStorage.setItem("englishPassportReverseIndex_v1", String(safeIndex)); if (item) { const withinLesson = cards.filter((entry) => entry.sessionNumber === item.sessionNumber).findIndex((entry) => entry.id === item.id); saveReversePosition(String(item.sessionNumber), Math.max(0, withinLesson)); } } catch { /* storage may be unavailable */ } }, [restored, safeIndex, item, cards]);
  const saveKnown = (next: string[]) => { setKnown(next); localStorage.setItem("englishPassportReverseTranslationState_v1", JSON.stringify(next)); };
  const go = (next: number) => { setIndex(Math.max(0, Math.min(next, visible.length - 1))); setRevealed(false); setEditing(false); };
  const nextCard = () => go(safeIndex + 1 >= visible.length ? 0 : safeIndex + 1);
  const previousCard = () => go(safeIndex - 1 < 0 ? visible.length - 1 : safeIndex - 1);
  const randomCard = () => { if (visible.length > 1) go(Math.floor(Math.random() * visible.length)); };
  const saveEdit = () => {
    if (!item) return;
    update((current) => {
      if (item.lessonId === 0) {
        const review = current.finalReviewEdit || finalReview;
        const sections = review.sections.map((section, si) => si !== item.sectionIndex ? section : ({ ...section, items: section.items.map((entry, ii) => ii !== item.itemIndex ? entry : ({ ...entry, en: draftEn, fa: draftFa })) }));
        return { ...current, finalReviewEdit: { ...review, sections } };
      }
      const base = lessons.find((lesson) => lesson.id === item.lessonId);
      if (!base) return current;
      const lesson = current.sessionEdits[String(base.id)] || base;
      const sections = lesson.sections.map((section, si) => si !== item.sectionIndex ? section : ({ ...section, items: section.items.map((entry, ii) => ii !== item.itemIndex ? entry : ({ ...entry, en: draftEn, fa: draftFa })) }));
      return { ...current, sessionEdits: { ...current.sessionEdits, [String(base.id)]: { ...lesson, sections } } };
    });
    setEditing(false); setRevealed(true);
  };
  if (!item) return <AppShell title="ترجمه معکوس"><EmptyState title="جمله‌ای پیدا نشد" text="عبارت دیگری جست‌وجو کن." /></AppShell>;
  const front = direction === "fa-en" ? item.fa : item.en;
  const back = direction === "fa-en" ? item.en : item.fa;
  const isKnown = known.includes(item.id);
  return <AppShell title="تمرین ترجمه معکوس" subtitle="تمرین دوطرفه، ویرایش جمله‌ها و ادامه از آخرین موقعیت" actions={<Button variant="glass" asChild><Link to="/sessions"><BookOpen /> جلسات</Link></Button>}>
    <div className="mx-auto max-w-2xl space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex gap-2"><Button size="sm" variant={direction === "fa-en" ? "default" : "soft"} onClick={() => { setDirection("fa-en"); localStorage.setItem("englishPassportReverseDirection_v1", "fa-en"); setRevealed(false); }}>فارسی ← انگلیسی</Button><Button size="sm" variant={direction === "en-fa" ? "default" : "soft"} onClick={() => { setDirection("en-fa"); localStorage.setItem("englishPassportReverseDirection_v1", "en-fa"); setRevealed(false); }}>انگلیسی ← فارسی</Button></div><span className="text-xs text-muted-foreground">{known.length} جمله از {cards.length} مرورشده</span></div>
      <div className="grid gap-2 sm:grid-cols-[.4fr_1fr]"><select className="h-11 rounded-lg border bg-background px-3 text-sm" value={lessonFilter} onChange={(event) => { setLessonFilter(event.target.value); setIndex(0); setRevealed(false); }}><option value="all">همه جلسات و مرور نهایی</option>{[...new Set(cards.map((entry) => entry.sessionNumber))].map((number) => <option key={String(number)} value={String(number)}>{number === "final" ? "مرور و تمرین نهایی" : `جلسه ${String(number).padStart(2, "0")}`}</option>)}</select><SearchField value={query} onChange={(event) => { setQuery(event.target.value); setIndex(0); setRevealed(false); }} placeholder="جست‌وجو در جمله‌ها…" /></div>
      <section className={`${card} min-h-72 text-center`}><div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span>{item.sessionNumber === "final" ? "مرور و تمرین نهایی" : `جلسه ${String(item.sessionNumber).padStart(2, "0")}`} · {item.topic}</span><span>{safeIndex + 1} / {visible.length}</span></div>
        {editing ? <div className="mt-6 space-y-3"><Textarea dir="ltr" className="min-h-24 text-left" value={draftEn} onChange={(event) => setDraftEn(event.target.value)} /><Textarea className="min-h-24" value={draftFa} onChange={(event) => setDraftFa(event.target.value)} /><div className="flex justify-center gap-2"><Button onClick={saveEdit}><Check /> ذخیره جمله</Button><Button variant="soft" onClick={() => setEditing(false)}>انصراف</Button></div></div> : <button type="button" className="mt-8 min-h-36 w-full" onClick={() => setRevealed((value) => !value)}><p dir={direction === "fa-en" ? "rtl" : "ltr"} className={`text-2xl font-black leading-[2] ${direction === "en-fa" ? "font-display" : ""}`}>{revealed ? back : front}</p><p className="mt-5 text-xs text-muted-foreground">{revealed ? "برای پنهان‌کردن پاسخ لمس کن" : "پاسخ را در ذهن یا با صدای بلند بساز؛ سپس لمس کن"}</p></button>}
        {revealed && direction === "fa-en" && !editing ? <Button size="sm" variant="soft" onClick={() => speakEnglish(item.en)}><Volume2 /> شنیدن پاسخ انگلیسی</Button> : null}
      </section>
      <div className="grid grid-cols-3 gap-2"><Button variant="soft" onClick={previousCard}><ChevronLeft /> قبلی</Button><Button variant="soft" onClick={nextCard}>بعدی <ArrowLeft /></Button><Button variant="glass" onClick={randomCard}><Shuffle /> تصادفی</Button></div>
      <div className="grid grid-cols-2 gap-2"><Button variant="glass" onClick={() => { setDraftEn(item.en); setDraftFa(item.fa); setEditing(true); setRevealed(false); }}><FilePenLine /> ویرایش جمله</Button>{revealed ? <Button variant={isKnown ? "success" : "default"} onClick={() => { saveKnown(isKnown ? known.filter((id) => id !== item.id) : [...known, item.id]); nextCard(); }}><CheckCircle2 /> {isKnown ? "ثبت شده" : "مسلط شدم"}</Button> : <Button variant={isKnown ? "success" : "soft"} onClick={() => saveKnown(isKnown ? known.filter((id) => id !== item.id) : [...known, item.id])}><CheckCircle2 /> {isKnown ? "حذف تسلط" : "علامت‌گذاری مسلط"}</Button>}</div>
    </div>
  </AppShell>;
}

function DictionaryReviewPanel({ onBack }: { onBack: () => void }) {
  const { state } = useCourseStore();
  const [revision, setRevision] = useState(0); const [revealed, setRevealed] = useState(false); const [index, setIndex] = useState(() => { try { return Math.max(0, Number(localStorage.getItem("englishPassportDictionaryReviewPosition_v1")) || 0); } catch { return 0; } });
  const [dailyLimit, setDailyLimit] = useState(() => { try { const value = (readRawAppState()?.["settings"] as { newCardsDailyLimit?: number } | undefined)?.newCardsDailyLimit; return value === undefined ? 10 : Math.max(0, Math.min(50, Number(value) || 0)); } catch { return 10; } });
  const todayDate = new Date(); const today = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, "0")}-${String(todayDate.getDate()).padStart(2, "0")}`;
  const [dailyNew, setDailyNew] = useState(() => { try { const data = (readRawAppState()?.["activity"] as { days?: Record<string, { newCards?: number }> } | undefined)?.days?.[today]; return Number(data?.newCards) || 0; } catch { return 0; } });
  const dictionaryWords = [...new Set([...state.reviewWords, ...getLegacyDueCards().filter((card) => card.key.startsWith("dict::")).map((card) => card.key.slice(6))])];
  const queue = dictionaryWords.map((word) => getReviewCard(`dict::${word}`)).filter((card): card is LegacyReviewCard => Boolean(card)).filter((card) => {
    const isNew = !card.review.reps && !card.review.lastReviewAt && !card.review.stability;
    return isNew ? dailyNew < dailyLimit : !card.review.due || card.review.due <= Date.now() || card.review.learning === true || card.review.state === "learning" || card.review.state === "relearning";
  }).sort((a, b) => (a.review.due || 0) - (b.review.due || 0));
  const safeIndex = Math.min(index, Math.max(0, queue.length - 1));
  const item = queue[safeIndex];
  useEffect(() => { try { localStorage.setItem("englishPassportDictionaryReviewPosition_v1", String(safeIndex)); } catch { /* ignore */ } }, [safeIndex]);
  const stats = getLegacyReviewStats();
  const dictionaryEntry = item ? dictionaryEntries.find((entry) => entry.word === item.en) : undefined;
  const rate = (rating: "again" | "hard" | "good" | "easy") => {
    if (!item) return;
    const isNew = !item.review.reps && !item.review.lastReviewAt && !item.review.stability;
    rateLegacyCard(item, rating);
    if (isNew) setDailyNew((count) => count + 1);
    setRevision((value) => value + 1); setIndex(0); setRevealed(false);
  };
  void revision;
  return <AppShell title="مرور اختصاصی دیکشنری" subtitle="مرور فاصله‌دار FSRS با زمان‌بندی مشترک با سیستم مرور برنامه" actions={<Button variant="glass" onClick={onBack}><ChevronLeft /> بازگشت به دیکشنری</Button>}>
    <div className="mx-auto max-w-2xl space-y-3"><div className="grid grid-cols-3 gap-2"><div className={card}><small className="text-muted-foreground">کلمات انتخاب‌شده</small><b className="mt-1 block text-2xl">{dictionaryWords.length}</b></div><div className={card}><small className="text-muted-foreground">آماده مرور</small><b className="mt-1 block text-2xl">{queue.length}</b></div><div className={card}><small className="text-muted-foreground">مرورهای ثبت‌شده</small><b className="mt-1 block text-2xl">{stats.reviewCount}</b></div></div>
      <section className={card}><div className="flex flex-wrap items-center justify-between gap-2"><b>هدف کلمات جدید روزانه</b><label className="flex items-center gap-2 text-sm"><span>{dailyLimit}</span><input type="range" min="1" max="50" value={dailyLimit} onChange={(event) => { const value = Number(event.target.value); setDailyLimit(value); updateLegacyReviewSettings({ newCardsDailyLimit: value }); }} /></label></div><p className="mt-1 text-xs text-muted-foreground">امروز {dailyNew} از {dailyLimit} کلمه جدید · گام‌های یادگیری FSRS: {stats.learningSteps}</p></section>
      {!item ? <EmptyState title="کلمه‌ای برای مرور آماده نیست" text={state.reviewWords.length ? "کلمات جدید امروز به سقف تعیین‌شده رسیده‌اند یا همه کلمات در انتظار موعد بعدی هستند." : "ابتدا از دیکشنری کلمات را به صف مرور اضافه کن."} /> : <section className={`${card} min-h-72 text-center`}><div className="flex items-center justify-between text-xs text-muted-foreground"><span>کارت {safeIndex + 1} از {queue.length}</span><span>{item.review.reps ? `${item.review.reps} مرور` : "کلمه جدید"}</span></div><button type="button" className="mt-8 min-h-36 w-full" onClick={() => setRevealed((value) => !value)}><p dir="ltr" className="font-display text-3xl font-black">{item.en}</p>{revealed ? <div className="mt-5 border-t pt-4"><p className="text-xl font-bold">{item.fa || dictionaryEntry?.meaning || "معنی ثبت نشده"}</p>{dictionaryEntry?.pron ? <p dir="ltr" className="mt-2 text-sm text-muted-foreground">Pronunciation: {dictionaryEntry.pron}</p> : null}{dictionaryEntry?.example ? <p dir="ltr" className="mt-3 whitespace-pre-wrap text-left text-sm text-muted-foreground">{dictionaryEntry.example}</p> : item.note ? <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{item.note}</p> : null}</div> : <p className="mt-5 text-xs text-muted-foreground">برای دیدن معنی، تلفظ و مثال لمس کن.</p>}</button><div className="mt-3 flex justify-center gap-2"><Button size="sm" variant="soft" disabled={safeIndex <= 0} onClick={() => { setIndex((value) => Math.max(0, value - 1)); setRevealed(false); }}>قبلی</Button><Button size="sm" variant="soft" disabled={safeIndex >= queue.length - 1} onClick={() => { setIndex((value) => Math.min(queue.length - 1, value + 1)); setRevealed(false); }}>بعدی</Button></div>{revealed ? <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">{(["again", "hard", "good", "easy"] as const).map((rating) => { const schedule = getLegacySchedule(item); const labels = { again: "دوباره", hard: "سخت", good: "خوب", easy: "آسان" }; return <Button key={rating} variant={rating === "again" ? "destructive" : rating === "easy" ? "success" : rating === "good" ? "default" : "soft"} onClick={() => rate(rating)}>{labels[rating]}<small className="mr-1 text-[11px] opacity-80">{schedule[rating]}</small></Button>; })}</div> : null}</section>}
    </div>
  </AppShell>;
}

export function DictionaryPage() {
  const { state, update } = useCourseStore(); const [query, setQuery] = useState(""); const [limit, setLimit] = useState(120); const [reviewMode, setReviewMode] = useState(false);
  const entries = dictionaryEntries.filter((entry) => `${entry.word} ${entry.meaning} ${entry.example}`.toLowerCase().includes(query.toLowerCase()));
  const shownEntries = entries.slice(0, limit);
  if (reviewMode) return <DictionaryReviewPanel onBack={() => setReviewMode(false)} />;
  return <AppShell title="دیکشنری دوره" subtitle="واژه‌ها را جست‌وجو، نشان و به مرور اضافه کنید" actions={<Button onClick={() => setReviewMode(true)}><Sparkles /> مرور اختصاصی دیکشنری</Button>}><SearchField autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="English یا فارسی…" />
    <div className="mt-4 grid gap-3 sm:grid-cols-2">{shownEntries.map((entry) => { const saved = state.bookmarkedWords.includes(entry.word); const queued = state.reviewWords.includes(entry.word); return <article key={entry.word} className={card}><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h2 dir="ltr" className="text-left font-display text-xl font-black">{entry.word}</h2><p className="mt-1 text-sm">{entry.meaning || "معنی ثبت نشده"}</p>{entry.pron ? <p dir="ltr" className="mt-1 text-left text-xs text-muted-foreground">{entry.pron}</p> : null}</div><div className="flex shrink-0 gap-1"><Button size="icon" variant="glass" aria-label="شنیدن تلفظ" onClick={() => speakEnglish(entry.word)}><Volume2 /></Button><Button size="icon" variant={saved ? "default" : "glass"} aria-label="نشان کردن" onClick={() => update((current) => ({ ...current, bookmarkedWords: saved ? current.bookmarkedWords.filter((word) => word !== entry.word) : [...current.bookmarkedWords, entry.word] }))}><Bookmark className={saved ? "fill-current" : ""} /></Button></div></div><p dir="ltr" className="mt-4 border-t pt-3 text-left text-sm text-muted-foreground">{entry.example}</p>{entry.syn ? <p className="mt-2 text-xs"><b>Synonyms:</b> <span dir="ltr">{entry.syn}</span></p> : null}{entry.ant ? <p className="mt-1 text-xs"><b>Antonyms:</b> <span dir="ltr">{entry.ant}</span></p> : null}<div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant={queued ? "success" : "soft"} onClick={() => update((current) => ({ ...current, reviewWords: queued ? current.reviewWords.filter((word) => word !== entry.word) : [...current.reviewWords, entry.word] }))}><Sparkles /> {queued ? "در صف مرور" : "افزودن به مرور"}</Button><Button size="sm" variant="glass" onClick={() => { const added = addToLeitner({ en: entry.word, fa: entry.meaning || "", note: [entry.pron ? `تلفظ: ${entry.pron}` : "", entry.example].filter(Boolean).join("\n") }, { source: "دیکشنری" }); window.alert(added ? "به جعبه لایتنر اضافه شد." : "این واژه قبلاً در لایتنر وجود دارد."); }}>افزودن به لایتنر</Button></div></article>; })}</div>
    {entries.length > limit ? <Button className="mt-4 w-full" variant="soft" onClick={() => setLimit((v) => v + 120)}>نمایش بیشتر ({entries.length - limit} مدخل دیگر)</Button> : <p className="mt-4 text-center text-xs text-muted-foreground">{entries.length} مدخل</p>}
  </AppShell>;
}

const FsrsInsightsPanel = memo(function FsrsInsightsPanel({ refreshKey }: { refreshKey: number }) {
  void refreshKey;
  const raw = readRawAppState() || {};
  const reviews = raw["reviews"] && typeof raw["reviews"] === "object" ? Object.values(raw["reviews"] as Record<string, { reviewLog?: Array<{ t: number; g: number }>; lapses?: number; difficulty?: number; due?: number; reps?: number }>) : [];
  const logs = reviews.flatMap((review) => Array.isArray(review.reviewLog) ? review.reviewLog : []).sort((a, b) => b.t - a.t).slice(0, 5000);
  const n = logs.length; const grades = [1, 2, 3, 4].map((grade) => logs.filter((entry) => entry.g === grade).length);
  const againPct = n ? grades[0] / n : 0; const hardPct = n ? grades[1] / n : 0; const successPct = n ? (grades[2] + grades[3]) / n : 0;
  const stats = getLegacyReviewStats(); const currentRetention = stats.retention / 100; let recommended = currentRetention; let reason = "تنظیم فعلی با داده‌های موجود سازگار است.";
  if (n >= 100) {
    if (againPct >= .25) { recommended = Math.max(.82, Math.min(.90, currentRetention - .03)); reason = "نرخ Again بالاست؛ کاهش جزئی Retention هدف می‌تواند فشار مرور را کمتر کند."; }
    else if (againPct <= .08 && successPct >= .88) { recommended = Math.min(.95, Math.max(.88, currentRetention + .02)); reason = "موفقیت مرورها بالاست و Again کم است؛ افزایش جزئی Retention هدف قابل بررسی است."; }
    else if (hardPct >= .35) { recommended = Math.max(.84, Math.min(.91, currentRetention - .01)); reason = "سهم Hard بالاست؛ پیش از افزایش فشار مرور، تثبیت یادگیری پیشنهاد می‌شود."; }
  }
  const app = raw as { progress?: Record<string, { attempts?: number; correct?: number; incorrect?: number }>; recall?: Record<string, { attempts?: number; remembered?: number }>; settings?: { newCardsDailyLimit?: number; learningSteps?: string }; activity?: { days?: Record<string, { reviews?: number; newCards?: number }> } };
  const all = getAllReviewCards(); const allByKey = new Map(all.map((item) => [item.key, item])); const diagnostics = getLegacyReviewDiagnostics(); const now = Date.now();
  const priority = all.map((item) => {
    const progress = app.progress?.[item.key] || {}; const recall = app.recall?.[item.key] || {}; const due = item.review.due ? Math.max(0, now - item.review.due) / 86400000 : 0;
    const recallFail = Math.max(0, (recall.attempts || 0) - (recall.remembered || 0)); const quizFail = Math.max(0, (progress.attempts || 0) - (progress.correct || 0));
    const isNew = !item.review.reps && !item.review.learning && !item.review.due;
    const score = due * 5 + (item.review.lapses || 0) * 4 + recallFail * 3 + quizFail * 2 + (item.review.difficulty || 0) / 5 + (isNew ? 1 : 0);
    return { ...item, score, dueDays: due };
  }).sort((a, b) => b.score - a.score).slice(0, 5);
  const hotspots = all.map((item) => {
    const progress = app.progress?.[item.key] || {}; const recall = app.recall?.[item.key] || {}; const recallFail = Math.max(0, (recall.attempts || 0) - (recall.remembered || 0));
    const due = item.review.due && item.review.due <= now ? 1 : 0; const attempts = progress.attempts || 0; const accuracyFail = attempts >= 3 && (progress.correct || 0) / attempts < .6 ? 3 : 0;
    const score = (progress.incorrect || 0) * 3 + recallFail * 3 + (item.review.lapses || 0) * 3 + (item.review.difficulty || 0) / 10 + due * 2 + accuracyFail;
    return { ...item, score };
  }).filter((item) => item.score >= 5).sort((a, b) => b.score - a.score).slice(0, 5);
  const today = new Date(); const dayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const todayActivity = app.activity?.days?.[dayKey] || {}; const newLimit = app.settings?.newCardsDailyLimit === undefined ? 10 : Math.max(0, Number(app.settings.newCardsDailyLimit) || 0); const newRemaining = Math.max(0, newLimit - (Number(todayActivity.newCards) || 0));
  const dueCount = getLegacyDueCards().length; const reviewRemaining = Math.max(0, stats.dailyLimit - (Number(todayActivity.reviews) || 0)); const reviewSlots = Math.min(dueCount, reviewRemaining);
  const learningSteps = String(app.settings?.learningSteps || stats.learningSteps);
  const lessonRows = lessons.map((lesson) => {
    let total = 0; let score = 0;
    lesson.sections.forEach((section) => section.items.forEach((_item, index) => {
      const key = getCardKey(String(lesson.legacyId), section.name, index); const progress = app.progress?.[key] || {}; const recall = app.recall?.[key] || {}; const review = allByKey.get(key)?.review;
      const quiz = progress.attempts ? Math.min(1, (progress.correct || 0) / progress.attempts) : 0; const recallRate = recall.attempts ? Math.min(1, (recall.remembered || 0) / recall.attempts) : 0; const reviewRate = (review?.reps || 0) >= 2 ? 1 : (review?.reps || 0) > 0 ? .5 : 0; const viewed = raw["seen"] && (raw["seen"] as Record<string, boolean>)[key] ? 1 : 0;
      score += viewed * .1 + quiz * .25 + recallRate * .3 + reviewRate * .35; total++;
    }));
    return { lesson, score: total ? Math.round(score / total * 100) : 0 };
  });
  const nextLesson = lessonRows.find((row) => row.score < 80) || lessonRows[lessonRows.length - 1];
  const recommendation = !nextLesson ? "مسیر یادگیری آماده است." : nextLesson.score < 20 ? `شروع جلسه ${nextLesson.lesson.legacyId}: چند کارت را ببین، سپس Recall را بدون نگاه‌کردن انجام بده.` : nextLesson.score < 50 ? `تقویت جلسه ${nextLesson.lesson.legacyId}: تمرکز را روی Recall بگذار؛ دیدن کارت‌ها به‌تنهایی کافی نیست.` : nextLesson.score < 80 ? `آزمون جلسه ${nextLesson.lesson.legacyId}: آزمون را انجام بده و خطاها را در Recall تمرین کن.` : "ابتدا کارت‌های Due را مرور کن و سپس جلسه بعدی را شروع کن.";
  return <section className={`${card} mb-4 space-y-4`}><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold">تحلیل شخصی FSRS و برنامه مطالعه روزانه</h2><p className="mt-1 text-xs text-muted-foreground">تحلیل تاریخچه واقعی مرورها؛ تنظیمات بدون اجازه تو تغییر نمی‌کنند.</p></div><span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold">{n >= 100 ? "داده کافی" : `${Math.max(0, 100 - n)} مرور تا تحلیل پایدار`}</span></div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["مرورهای تحلیل‌شده", n], ["Again", `${Math.round(againPct * 100)}٪`], ["Hard", `${Math.round(hardPct * 100)}٪`], ["Good + Easy", `${Math.round(successPct * 100)}٪`]].map(([label, value]) => <div key={String(label)} className="rounded-xl bg-glass-strong p-3"><small className="text-muted-foreground">{label}</small><b className="mt-1 block text-xl">{value}</b></div>)}</div>
    <details className="rounded-xl border border-border/70 p-3"><summary className="cursor-pointer text-sm font-bold">سلامت داده‌های مرور و بکاپ</summary><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{[["رکوردهای بکاپ", diagnostics.total], ["کارت‌های شناسایی‌شده", diagnostics.uniqueCards], ["کارت‌های سررسید", diagnostics.due], ["کارت‌های یادگیری", diagnostics.learning], ["کارت‌های جدید", diagnostics.newCards], ["کلیدهای ناشناخته", diagnostics.unmatched], ["رکوردهای ناسالم", diagnostics.malformed]].map(([label, value]) => <div key={String(label)} className="rounded-lg bg-glass-strong p-2"><small className="text-muted-foreground">{label}</small><b className="block text-lg">{value}</b></div>)}</div><p className="mt-2 text-xs leading-6 text-muted-foreground">این گزارش فقط‌خواندنی است؛ اطلاعات بکاپ را تغییر نمی‌دهد. کلیدهای ناشناخته ممکن است مربوط به محتوای حذف‌شده یا نسخه قدیمی دوره باشند.</p></details>
    <div className="rounded-xl bg-primary/5 p-3"><b>Retention پیشنهادی برای بررسی: {Math.round(recommended * 100)}٪</b><p className="mt-1 text-sm leading-7">{n >= 100 ? reason : "پس از ثبت حداقل ۱۰۰ مرور، الگوی Again / Hard / Good / Easy برای پیشنهاد شخصی بررسی می‌شود."}</p></div>
    <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-glass-strong p-3"><b>برنامه مطالعه امروز</b><div className="mt-2 flex justify-between text-sm"><span>کارت‌های سررسید</span><b>{dueCount}</b></div><div className="mt-1 flex justify-between text-sm"><span>ظرفیت مرور امروز</span><b>{reviewSlots}</b></div><div className="mt-1 flex justify-between text-sm"><span>کارت جدید مجاز</span><b>{newRemaining}</b></div><div className="mt-1 text-xs text-muted-foreground">Learning Steps: {learningSteps}</div></div><div className="rounded-xl bg-glass-strong p-3"><b>پیشنهاد مسیر یادگیری</b><p className="mt-2 text-sm leading-7">{recommendation}</p><p className="mt-1 text-xs text-muted-foreground">عمق یادگیری با مشاهده، آزمون، Recall و سابقه مرور محاسبه می‌شود؛ مشاهده تنها سهم محدودی دارد.</p></div></div>
    {hotspots.length ? <div><b className="text-sm">نقاط ضعف بر اساس خطا، Recall و دشواری</b><div className="mt-2 space-y-1">{hotspots.map((item, index) => <div key={item.key} className="flex items-center justify-between gap-2 rounded-lg bg-foreground/[0.04] p-2 text-sm"><span className="min-w-0 flex-1 truncate" dir="auto">{index + 1}. {item.en}</span><b>{Math.round(item.score)}</b></div>)}</div></div> : null}
    {priority.length ? <div><b className="text-sm">اولویت‌های مرور و کارت‌های عقب‌افتاده</b><div className="mt-2 space-y-1">{priority.map((item, index) => <div key={item.key} className="flex items-center justify-between gap-2 rounded-lg bg-foreground/[0.04] p-2 text-sm"><span className="min-w-0 flex-1 truncate" dir="auto">{index + 1}. {item.en}</span><span className="text-xs text-muted-foreground">{item.dueDays > 0 ? `${Math.round(item.dueDays)} روز تأخیر` : "اولویت تمرین"}</span><b>{Math.round(item.score)}</b></div>)}</div></div> : null}
  </section>;
});

export function ReviewPage() {
  const { state, update } = useCourseStore();
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [reviewRefreshKey, setReviewRefreshKey] = useState(0);
  // Saved review data lives in the browser only, so it is read after the page opens.
  const [legacyQueue, setLegacyQueue] = useState<LegacyReviewCard[]>([]);
  const [retention, setRetention] = useState(0.9);
  const [steps, setSteps] = useState("");
  const [dailyLimit, setDailyLimit] = useState(0);
  const [newCardsLimit, setNewCardsLimit] = useState(10);
  const [legacyStats, setLegacyStats] = useState<ReturnType<typeof getLegacyReviewStats> | null>(null);
  useEffect(() => {
    const stats = getLegacyReviewStats();
    setLegacyQueue(getLegacyDueCards()); setRetention(stats.retention / 100); setSteps(stats.learningSteps); setDailyLimit(stats.dailyLimit); setNewCardsLimit((readRawAppState()?.["settings"] as { newCardsDailyLimit?: number } | undefined)?.newCardsDailyLimit === undefined ? 10 : Number((readRawAppState()?.["settings"] as { newCardsDailyLimit?: number } | undefined)?.newCardsDailyLimit) || 0); setLegacyStats(stats);
  }, []);
  useEffect(() => { if (legacyStats) setLegacyStats(getLegacyReviewStats()); }, [legacyQueue]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showQueues, setShowQueues] = useState(false);
  const legacyCard = legacyQueue[0];
  const rateCurrentLegacyCard = (rating: "again" | "hard" | "good" | "easy") => {
    if (!legacyCard) return;
    rateLegacyCard(legacyCard, rating);
    setLegacyQueue(getLegacyDueCards());
    setReviewRefreshKey((value) => value + 1);
    setRevealed(false);
  };
  if (showQueues) return <AppShell title="صف‌های مرور" subtitle="سررسید، سخت، اشتباه‌ها، نشان‌شده و جدید" actions={<Button variant="glass" onClick={() => setShowQueues(false)}>بازگشت</Button>}><ClientOnly fallback={<div className="min-h-64" />}><ReviewQueues /></ClientOnly></AppShell>;
  const legacySchedule = legacyCard ? getLegacySchedule(legacyCard) : null;
  if (legacyCard) return <AppShell title="مرور هوشمند FSRS" subtitle={`${legacyQueue.length} کارت قدیمی آماده مرور · داده‌های زمان‌بندی قبلی حفظ شده‌اند`} actions={<Button variant="glass" onClick={() => setShowQueues(true)}>صف‌های سخت / اشتباه / نشان‌شده</Button>}>
    <ClientOnly fallback={<div className="glass-panel min-h-48" />}><FsrsInsightsPanel refreshKey={reviewRefreshKey} /></ClientOnly>
    <div className="mx-auto max-w-2xl space-y-3">
      <section className={card}><div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-full bg-success-soft px-3 py-1 text-xs font-bold text-success">مرور زمان‌بندی‌شده نسخه قبلی</span><span className="text-xs text-muted-foreground">{(legacyStats?.active ?? 0)} کارت زمان‌بندی‌شده · {(legacyStats?.reviewCount ?? 0)} مرور ثبت‌شده</span></div>
        <button type="button" className="mt-4 grid min-h-64 w-full place-items-center rounded-2xl bg-glass-strong p-6 text-center ring-1 ring-border" onClick={() => setRevealed((value) => !value)}><div><p className="text-xs font-bold text-primary">{revealed ? "پاسخ" : "کارت انگلیسی · برای نمایش پاسخ لمس کن"}</p><p dir="ltr" className="mt-4 text-left font-display text-2xl font-black">{legacyCard.en}</p>{revealed ? <div className="mt-5 border-t pt-4"><p className="text-lg font-bold">{legacyCard.fa}</p>{legacyCard.reply ? <p dir="ltr" className="mt-2 text-left text-sm text-muted-foreground">{legacyCard.reply}</p> : null}{legacyCard.note ? <p className="mt-2 text-xs text-muted-foreground">{legacyCard.note}</p> : null}</div> : <p className="mt-5 text-xs text-muted-foreground">ترجمه و پاسخ را در ذهن بساز و سپس کارت را برگردان.</p>}</div></button>
        {revealed && legacySchedule ? <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"><Button variant="destructive" onClick={() => rateCurrentLegacyCard("again")}>دوباره <small className="block">{legacySchedule.again}</small></Button><Button variant="soft" onClick={() => rateCurrentLegacyCard("hard")}>سخت <small className="block">{legacySchedule.hard}</small></Button><Button onClick={() => rateCurrentLegacyCard("good")}>خوب <small className="block">{legacySchedule.good}</small></Button><Button variant="success" onClick={() => rateCurrentLegacyCard("easy")}>آسان <small className="block">{legacySchedule.easy}</small></Button></div> : null}
      </section>
      <details className={card}><summary className="cursor-pointer font-bold">تنظیمات زمان‌بندی FSRS</summary><p className="mt-2 text-xs leading-6 text-muted-foreground">این تنظیمات روی مرورهای قدیمی که با الگوریتم FSRS ذخیره شده‌اند اعمال می‌شوند.</p><div className="mt-3 grid gap-3 sm:grid-cols-3"><label className="text-xs font-semibold">Desired Retention<input className="mt-1 h-10 w-full rounded-lg border bg-background px-2" type="number" min="0.7" max="0.97" step="0.01" value={retention} onChange={(e) => setRetention(Number(e.target.value))} /></label><label className="text-xs font-semibold">Learning Steps<input className="mt-1 h-10 w-full rounded-lg border bg-background px-2" value={steps} onChange={(e) => setSteps(e.target.value)} /></label><label className="text-xs font-semibold">حد مرور روزانه<input className="mt-1 h-10 w-full rounded-lg border bg-background px-2" type="number" min="5" max="50" value={dailyLimit} onChange={(e) => setDailyLimit(Number(e.target.value))} /></label><label className="text-xs font-semibold">کارت جدید روزانه<input className="mt-1 h-10 w-full rounded-lg border bg-background px-2" type="number" min="0" max="50" value={newCardsLimit} onChange={(e) => setNewCardsLimit(Number(e.target.value))} /></label></div><Button className="mt-3" size="sm" onClick={() => { updateLegacyReviewSettings({ desiredRetention: retention, learningSteps: steps, reviewDailyLimit: dailyLimit, newCardsDailyLimit: newCardsLimit }); setLegacyQueue(getLegacyDueCards()); }}>ذخیره تنظیمات</Button></details>
    </div>
  </AppShell>;
  const queue = state.reviewWords.length ? dictionaryEntries.filter((entry) => state.reviewWords.includes(entry.word)) : [];
  const item = queue[index % Math.max(1, queue.length)];
  if (!item) return <AppShell title="مرور هوشمند" actions={<div className="flex gap-2"><Button variant="glass" onClick={() => setShowQueues(true)}>صف‌های مرور</Button><Button variant="glass" asChild><Link to="/dictionary"><Search /> دیکشنری</Link></Button></div>}><ClientOnly fallback={<div className="glass-panel min-h-48" />}><FsrsInsightsPanel refreshKey={reviewRefreshKey} /></ClientOnly><EmptyState title="کارت آماده مرور نداری" text={legacyStats?.active ? `${(legacyStats?.active ?? 0)} کارت با سابقه FSRS در حافظه محفوظ است؛ وقتی موعد مرورشان برسد در همین بخش نمایش داده می‌شوند. از دیکشنری هم می‌توانی واژه به صف مرور اضافه کنی.` : "از دیکشنری واژه‌ای به مرور اضافه کن یا از جعبه لایتنر کارت بساز."} />{legacyStats?.active ? <section className={`${card} mx-auto mt-4 max-w-2xl`}><h2 className="font-bold">وضعیت FSRS نسخه قبلی</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">{(legacyStats?.active ?? 0)} کارت زمان‌بندی‌شده · {(legacyStats?.reviewCount ?? 0)} مرور ثبت‌شده · هدف ماندگاری {(legacyStats?.retention ?? 0)}٪. در حال حاضر کارتی سررسید نشده است.</p><div className="mt-3 grid gap-2 sm:grid-cols-3"><label className="text-xs font-semibold">Desired Retention<input className="mt-1 h-10 w-full rounded-lg border bg-background px-2" type="number" min="0.7" max="0.97" step="0.01" value={retention} onChange={(e) => setRetention(Number(e.target.value))} /></label><label className="text-xs font-semibold">Learning Steps<input className="mt-1 h-10 w-full rounded-lg border bg-background px-2" value={steps} onChange={(e) => setSteps(e.target.value)} /></label><label className="text-xs font-semibold">حد مرور روزانه<input className="mt-1 h-10 w-full rounded-lg border bg-background px-2" type="number" min="5" max="50" value={dailyLimit} onChange={(e) => setDailyLimit(Number(e.target.value))} /></label><label className="text-xs font-semibold">کارت جدید روزانه<input className="mt-1 h-10 w-full rounded-lg border bg-background px-2" type="number" min="0" max="50" value={newCardsLimit} onChange={(e) => setNewCardsLimit(Number(e.target.value))} /></label></div><div className="mt-3 flex gap-2"><Button size="sm" onClick={() => updateLegacyReviewSettings({ desiredRetention: retention, learningSteps: steps, reviewDailyLimit: dailyLimit, newCardsDailyLimit: newCardsLimit })}>ذخیره تنظیمات</Button><Button size="sm" variant="soft" onClick={() => setLegacyQueue(getLegacyDueCards())}>بررسی دوباره صف</Button></div></section> : null}</AppShell>;
  const next = () => { setIndex((value) => value + 1); setRevealed(false); };
  return <AppShell title="مرور هوشمند" subtitle={`${queue.length} کارت شخصی در صف · ${(legacyStats?.active ?? 0)} کارت FSRS قدیمی`} actions={<Button variant="glass" asChild><Link to="/quiz"><Trophy /> آزمون</Link></Button>}>
    <ClientOnly fallback={<div className="glass-panel min-h-48" />}><FsrsInsightsPanel refreshKey={reviewRefreshKey} /></ClientOnly>
    <div className="mx-auto max-w-2xl"><section className={`${card} min-h-80 text-center`}><p className="text-xs font-bold text-success">کارت {queue.length ? index % queue.length + 1 : 0} از {queue.length}</p><h2 dir="ltr" className="mt-10 font-display text-4xl font-black">{item.word}</h2>{revealed ? <div className="mt-8"><p className="text-lg font-bold">{item.meaning}</p><p dir="ltr" className="mt-4 text-left text-sm text-muted-foreground">{item.example}</p></div> : <Button className="mt-16" onClick={() => setRevealed(true)}>نمایش پاسخ</Button>}</section>
      {revealed ? <div className="mt-3 grid grid-cols-3 gap-2"><Button variant="soft" onClick={next}>بعداً</Button><Button variant="default" onClick={next}>سخت بود</Button><Button variant="success" onClick={() => { update((current) => ({ ...current, reviewWords: current.reviewWords.filter((word) => word !== item.word) })); next(); }}>می‌دانم</Button></div> : null}
      {legacyStats?.active ? <section className={`${card} mt-3`}><h2 className="font-bold">مرورهای زمان‌بندی‌شده نسخه قبلی</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">{(legacyStats?.active ?? 0)} کارت دارای سابقه FSRS و {(legacyStats?.reviewCount ?? 0)} مرور قبلی در حافظه نگهداری شده‌اند. {(legacyStats?.retention ?? 0)}٪ Desired Retention · مراحل یادگیری {legacyStats?.learningSteps}.</p><Button className="mt-2" variant="soft" onClick={() => setLegacyQueue(getLegacyDueCards())}>تازه‌سازی صف مرور FSRS</Button></section> : null}
    </div>
  </AppShell>;
}

export function QuizPage() {
  const { state, update } = useCourseStore(); const lessonQs = quizQuestions.filter((q) => q.lessonId === state.currentLesson); const pool = lessonQs.length ? lessonQs : quizQuestions.slice(0, 10); const [index, setIndex] = useState(0); const [selected, setSelected] = useState<number | null>(null); const [score, setScore] = useState(0); const done = index >= pool.length;
  if (done) { const percent = Math.round(score / pool.length * 100); return <AppShell title="نتیجه آزمون"><div className="mx-auto max-w-xl text-center"><section className={card}><Trophy className="mx-auto size-12 text-primary" /><p className="mt-4 font-display text-5xl font-black">{percent}٪</p><p className="mt-2 text-muted-foreground">{score} پاسخ درست از {pool.length}</p><Button className="mt-6" onClick={() => { update((current) => ({ ...current, quizBest: Math.max(current.quizBest, percent) })); setIndex(0); setScore(0); setSelected(null); }}><RotateCcw /> تلاش دوباره</Button></section></div></AppShell>; }
  const question = pool[index] ?? pool[0];
  if (!question) return <AppShell title="آزمون"><EmptyState title="سؤالی موجود نیست" text="آزمون آماده نشده است." /></AppShell>;
  return <AppShell title="آزمون دوره" subtitle={`بهترین نتیجه: ${state.quizBest}٪`}><div className="mx-auto max-w-2xl"><div className="mb-3 h-2 overflow-hidden rounded-full bg-foreground/10"><div className="h-full bg-primary" style={{ width: `${(index / pool.length) * 100}%` }} /></div><section className={card}><p className="text-xs text-muted-foreground">سؤال {index + 1} از {pool.length}</p><h2 className="mt-4 text-lg font-extrabold" dir={question.question.match(/[آ-ی]/) ? "rtl" : "ltr"}>{question.question}</h2><div className="mt-5 grid gap-2">{question.options.map((option, optionIndex) => { const answered = selected !== null; const variant = answered && optionIndex === question.answer ? "success" : answered && optionIndex === selected ? "destructive" : "outline"; return <Button key={option} className="h-auto min-h-12 justify-start whitespace-normal text-start" variant={variant} disabled={answered} onClick={() => { setSelected(optionIndex); if (optionIndex === question.answer) setScore((value) => value + 1); }}>{option}</Button>; })}</div>{selected !== null ? <div className="mt-4 rounded-xl bg-primary-soft p-3 text-sm leading-7"><b>{selected === question.answer ? "درست بود!" : "پاسخ درست مشخص شد."}</b><p>{question.note}</p><Button className="mt-3" onClick={() => { setIndex((value) => value + 1); setSelected(null); }}>سؤال بعد <ArrowLeft /></Button></div> : null}</section></div></AppShell>;
}

function pasteHtmlTableAsMarkdown(event: ClipboardEvent<HTMLTextAreaElement>, value: string, setValue: (next: string) => void) {
  const html = event.clipboardData.getData("text/html");
  if (!html || !/<table[\s>]/i.test(html)) return;
  const documentValue = new DOMParser().parseFromString(html, "text/html");
  const rows = [...documentValue.querySelectorAll("tr")].map((row) => [...row.querySelectorAll("th,td")].map((cell) => (cell.textContent || "").replace(/\s+/g, " ").trim()));
  if (!rows.length || !rows[0]?.length) return;
  event.preventDefault();
  const width = Math.max(...rows.map((row) => row.length));
  const clean = rows.map((row) => Array.from({ length: width }, (_, index) => (row[index] || "").replace(/\|/g, "\\|").replace(/\n/g, " ")));
  const markdown = [clean[0], Array.from({ length: width }, () => "---"), ...clean.slice(1)].map((row) => `| ${row.join(" | ")} |`).join("\n");
  const target = event.currentTarget; const start = target.selectionStart; const end = target.selectionEnd;
  setValue(`${value.slice(0, start)}${markdown}${value.slice(end)}`);
}

function parseAsciiTree(value: string) {
  const roots: Array<{ title: string; depth: number }> = [];
  for (const raw of value.split(/\r?\n/)) {
    const match = raw.match(/^((?:(?:[│┃] {3})|(?: {4}))*|[ \t]*)(?:(├──|└──|\+--|\\--|\|-|[-*+]\s+)\s*)?(.+?)\s*$/);
    if (!match || !match[3]) continue;
    const prefix = match[1].replace(/\t/g, "    ");
    const branch = Boolean(match[2]);
    const depth = Math.floor(prefix.length / 4) + (branch ? 1 : 0);
    roots.push({ title: match[3].trim(), depth });
  }
  return roots;
}

function isDescendant<T extends { id: string; parentId?: string | null }>(items: T[], candidateId: string, nodeId: string): boolean {
  let cursor = items.find((item) => item.id === candidateId);
  const visited = new Set<string>();
  while (cursor?.parentId) {
    if (cursor.parentId === nodeId) return true;
    if (visited.has(cursor.parentId)) return true;
    visited.add(cursor.parentId);
    cursor = items.find((item) => item.id === cursor?.parentId);
  }
  return false;
}

function sortedGrammarSiblings(items: Array<{ id: string; title?: string; type?: string; order?: number; parentId?: string | null }>, parentId: string | null) {
  // The classic index.html navigates between siblings in the current folder,
  // including folder nodes. It does not flatten the entire tree.
  return items.filter((item) => (item.parentId ?? null) === parentId)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.title ?? "").localeCompare(b.title ?? "", "fa"));
}

export function GrammarPage() {
  const { state, update } = useCourseStore();
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(state.grammar.find((item) => item.type !== "folder")?.id ?? state.grammar[0]?.id ?? "");
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState<string[]>(() => { try { const value = JSON.parse(localStorage.getItem("englishPassportGrammarExpanded_v1") || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } });
  useEffect(() => { try { localStorage.setItem("englishPassportGrammarExpanded_v1", JSON.stringify(expanded)); } catch { /* ignore */ } }, [expanded]);
  const [preview, setPreview] = useState(true);
  const [studyMode, setStudyMode] = useState(true);
  const [undoStack, setUndoStack] = useState<GrammarItem[][]>([]);
  const [asciiOpen, setAsciiOpen] = useState(false);
  const [ascii, setAscii] = useState("");
  const selected = state.grammar.find((item) => item.id === selectedId);
  const studyItems = sortedGrammarSiblings(state.grammar, selected?.parentId ?? null);
  const studyIndex = studyItems.findIndex((item) => item.id === selectedId);
  const selectStudy = (direction: -1 | 1) => {
    if (studyIndex < 0) return;
    const target = studyItems[studyIndex + direction];
    if (target) { setSelectedId(target.id); setEditing(false); setPreview(true); setStudyMode(true); }
  };
  useEffect(() => { if (state.grammar.length && !state.grammar.some((item) => item.id === selectedId)) setSelectedId(state.grammar.find((item) => item.type !== "folder")?.id ?? state.grammar[0].id); }, [state.grammar, selectedId]);
  const sorted = [...state.grammar].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const matches = (item: typeof sorted[number]) => !query.trim() || `${item.title} ${item.category} ${item.content}`.toLowerCase().includes(query.toLowerCase());
  const childOf = (parentId: string | null) => sorted.filter((item) => (item.parentId ?? null) === parentId && (matches(item) || sorted.some((child) => child.parentId === item.id && matches(child))));
  const addNode = (type: "folder" | "grammar", parentId: string | null = null) => {
    const id = makeId(type === "folder" ? "grammar-folder" : "grammar");
    const baseTitle = type === "folder" ? "پوشه جدید" : "مبحث جدید";
    const siblingTitles = new Set(sorted.filter((x) => (x.parentId ?? null) === parentId).map((x) => x.title.trim().toLocaleLowerCase()));
    let title = baseTitle; let suffix = 2; while (siblingTitles.has(title.toLocaleLowerCase())) title = `${baseTitle} (${suffix++})`;
    const item = { id, title, category: "گرامر", content: type === "folder" ? "" : `# ${title}\n\nمحتوای مبحث را بنویسید.`, parentId, type, order: sorted.filter((x) => (x.parentId ?? null) === parentId).length } as const;
    update((current) => ({ ...current, grammar: [...current.grammar, item] }));
    setSelectedId(id); setEditing(true); if (parentId) setExpanded((old) => [...new Set([...old, parentId])]);
  };
  const rememberOrder = () => setUndoStack((old) => [...old.slice(-19), state.grammar]);
  const undoOrder = () => { const previous = undoStack[undoStack.length - 1]; if (!previous) return; update((current) => ({ ...current, grammar: previous })); setUndoStack((old) => old.slice(0, -1)); };
  const moveNode = (id: string, parentId: string | null) => {
    if (id === parentId || (parentId && isDescendant(state.grammar, parentId, id))) return;
    rememberOrder();
    update((current) => ({ ...current, grammar: current.grammar.map((item) => item.id === id ? { ...item, parentId, order: current.grammar.filter((x) => (x.parentId ?? null) === parentId).length } : item) }));
  };
  const moveRelativeNode = (id: string, targetId: string, after: boolean) => {
    if (id === targetId) return;
    rememberOrder();
    update((current) => {
      const source = current.grammar.find((item) => item.id === id); const target = current.grammar.find((item) => item.id === targetId); if (!source || !target) return current;
      const parentId = target.parentId ?? null; if (parentId && isDescendant(current.grammar, parentId, id)) return current;
      const siblings = current.grammar.filter((item) => (item.parentId ?? null) === parentId && item.id !== id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const targetIndex = siblings.findIndex((item) => item.id === targetId); if (targetIndex < 0) return current;
      siblings.splice(targetIndex + (after ? 1 : 0), 0, { ...source, parentId }); const positions = new Map(siblings.map((item, order) => [item.id, order]));
      return { ...current, grammar: current.grammar.map((item) => positions.has(item.id) ? { ...item, parentId, order: positions.get(item.id) ?? 0 } : item) };
    });
  };
  const reorderNode = (id: string, direction: -1 | 1) => { rememberOrder(); return update((current) => {
    const node = current.grammar.find((item) => item.id === id); if (!node) return current;
    const siblings = current.grammar.filter((item) => (item.parentId ?? null) === (node.parentId ?? null)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const index = siblings.findIndex((item) => item.id === id); const target = index + direction; if (target < 0 || target >= siblings.length) return current;
    [siblings[index], siblings[target]] = [siblings[target], siblings[index]];
    const positions = new Map(siblings.map((item, order) => [item.id, order]));
    return { ...current, grammar: current.grammar.map((item) => positions.has(item.id) ? { ...item, order: positions.get(item.id) ?? 0 } : item) };
  }); };
  const save = (title: string, category: string, content: string, parentId: string | null) => update((current) => ({ ...current, grammar: current.grammar.map((item) => item.id === selectedId ? { ...item, title, category, content, parentId, updatedAt: Date.now() } : item) }));
  const importTree = () => {
    const parsed = parseAsciiTree(ascii);
    if (!parsed.length) { window.alert("ساختار درختی قابل تشخیصی پیدا نشد."); return; }
    const created: typeof state.grammar = [];
    const stack: Array<{ depth: number; id: string }> = [];
    parsed.forEach((node, index) => {
      while (stack.length && stack[stack.length - 1].depth >= node.depth) stack.pop();
      const parentId = stack.length ? stack[stack.length - 1].id : null;
      const id = makeId("grammar-import");
      const hasChildren = parsed[index + 1]?.depth > node.depth;
      created.push({ id, title: node.title, category: "ساختار واردشده", content: hasChildren ? "" : "# " + node.title + "\n\nمحتوای این مبحث را وارد کنید.", parentId, type: hasChildren ? "folder" : "grammar", order: index });
      stack.push({ depth: node.depth, id });
    });
    update((current) => ({ ...current, grammar: dedupeGrammarItems([...current.grammar, ...created]) }));
    setExpanded(created.map((item) => item.id)); setSelectedId(created[0]?.id ?? ""); setPreview(true); setStudyMode(true); setEditing(false); setAsciiOpen(false); setAscii("");
  };
  const importGrammarJson = async (file?: File) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()); const rawNodes = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.nodes) ? parsed.nodes : null;
      if (!rawNodes) throw new Error("ساختار فایل معتبر نیست.");
      const idMap = new Map<string, string>();
      rawNodes.forEach((raw: Record<string, unknown>) => { if (raw && raw["id"] != null) idMap.set(String(raw["id"]), makeId("grammar-import")); });
      const imported = rawNodes.filter((raw: unknown) => raw && typeof raw === "object").map((raw: Record<string, unknown>, index: number) => ({
        id: idMap.get(String(raw["id"])) || makeId("grammar-import"), title: String(raw["title"] || "بدون عنوان"), category: String(raw["category"] || "واردشده"), content: String(raw["content"] || ""),
        parentId: raw["parentId"] == null ? null : idMap.get(String(raw["parentId"])) || null, type: raw["type"] === "folder" ? "folder" as const : "grammar" as const,
        order: Number.isFinite(Number(raw["order"])) ? Number(raw["order"]) : index,
      }));
      update((current) => ({ ...current, grammar: dedupeGrammarItems([...current.grammar, ...imported]) }));
      if (imported[0]) { setSelectedId(imported[0].id); setExpanded(imported.filter((item: { type?: string }) => item.type === "folder").map((item: { id: string }) => item.id)); setPreview(true); setEditing(false); setStudyMode(true); }
      window.alert(`${imported.length} گره گرامر وارد شد.`);
    } catch (error) { window.alert(`ورود فایل انجام نشد: ${(error as Error).message}`); }
  };
  const renderTree = (parentId: string | null, depth = 0): ReactNode => childOf(parentId).map((item) => {
    const children = sorted.filter((x) => x.parentId === item.id);
    const open = expanded.includes(item.id) || Boolean(query && children.some(matches));
    return <div key={item.id} className="space-y-1" onDragOver={(event) => { if (item.type === "folder") event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); const dragged = event.dataTransfer.getData("text/grammar-node"); if (dragged) { if (item.type === "folder") moveNode(dragged, item.id); else moveRelativeNode(dragged, item.id, event.clientY > event.currentTarget.getBoundingClientRect().top + event.currentTarget.getBoundingClientRect().height / 2); } }}>
      <div className="flex items-center gap-1" style={{ paddingRight: depth * 12 }}>
        {item.type === "folder" ? <Button size="icon" variant="ghost" className="size-7" onClick={() => setExpanded((old) => open ? old.filter((id) => id !== item.id) : [...old, item.id])}>{open ? <ChevronDown /> : <ChevronRight />}</Button> : <span className="w-7" />}
        <Button draggable className="h-auto min-h-9 min-w-0 flex-1 justify-start whitespace-normal break-words py-2 text-right text-xs sm:text-sm" variant={item.id === selectedId ? "default" : "soft"} onDragStart={(event) => event.dataTransfer.setData("text/grammar-node", item.id)} onClick={() => { setSelectedId(item.id); setEditing(false); setPreview(true); setStudyMode(true); }}><span className="truncate">{item.type === "folder" ? <Folder className="ml-2 inline size-4" /> : <FileText className="ml-2 inline size-4" />}{item.title}</span></Button>
        <Button size="icon" variant="ghost" className="size-7" title="افزودن زیرمجموعه" onClick={() => addNode("grammar", item.type === "folder" ? item.id : item.parentId ?? null)}><Plus /></Button>
      </div>
      {item.type === "folder" && open ? <div>{renderTree(item.id, depth + 1)}</div> : null}
    </div>;
  });
  const breadcrumb: string[] = [];
  let cursor = selected;
  while (cursor) { breadcrumb.unshift(cursor.title); cursor = cursor.parentId ? state.grammar.find((item) => item.id === cursor?.parentId) : undefined; }
  return <AppShell title="کتابخانه گرامر" subtitle="کتابخانه درختی چندسطحی؛ جابه‌جایی با Drag & Drop و پشتیبانی از Markdown" actions={<div className="flex flex-wrap gap-2"><Button variant="glass" onClick={() => setAsciiOpen((v) => !v)}>ورود ساختار ASCII</Button><Button variant="glass" disabled={!undoStack.length} onClick={undoOrder}>بازگردانی ترتیب</Button><label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-glass-border bg-glass px-4 text-sm font-semibold shadow-sm transition-colors hover:bg-glass-strong [&_svg]:size-4"><Upload /> ورود JSON<input hidden type="file" accept=".json,application/json" onChange={(event) => { void importGrammarJson(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label><Button variant="glass" onClick={() => { const blob = new Blob([JSON.stringify({ version: 2, nodes: state.grammar }, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "grammar-tree.json"; a.click(); URL.revokeObjectURL(url); }}><Download /> خروجی JSON</Button><Button onClick={() => addNode("folder")}><FolderPlus /> پوشه اصلی</Button><Button onClick={() => addNode("grammar")}><Plus /> مبحث جدید</Button></div>}>
    {asciiOpen ? <section className={`${card} mb-4 space-y-2`}><b>ساختار پوشه را وارد کنید</b><p className="text-xs text-muted-foreground">نمونه: ریشه، سپس با ├── و └── زیرشاخه‌ها را مشخص کنید.</p><Textarea value={ascii} onChange={(event) => setAscii(event.target.value)} placeholder={'گرامر\n├── زمان‌ها\n│   ├── حال ساده\n│   └── گذشته ساده\n└── شرطی‌ها'} /><div className="flex gap-2"><Button onClick={importTree}>ایجاد ساختار</Button><Button variant="soft" onClick={() => setAsciiOpen(false)}>بستن</Button></div></section> : null}
    <div className="grid min-w-0 gap-3 sm:gap-4 lg:grid-cols-[minmax(15rem,.38fr)_minmax(0,1fr)]"><aside className={`${card} min-w-0 overflow-hidden`}><SearchField value={query} onChange={(event) => setQuery(event.target.value)} placeholder="جست‌وجوی عنوان و محتوا…" /><div className="mt-3 min-h-20 space-y-2" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const dragged = event.dataTransfer.getData("text/grammar-node"); if (dragged) moveNode(dragged, null); }}>{renderTree(null)}{!state.grammar.length ? <EmptyState title="کتابخانه خالی است" text="یک پوشه یا مبحث جدید بسازید." /> : null}</div></aside><section className={`${card} min-w-0 overflow-hidden`}>{selected ? <><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div className="text-xs text-muted-foreground">{breadcrumb.join(" / ")}</div><div className="flex flex-wrap gap-2"><Button size="sm" variant="glass" onClick={() => addNode("grammar", selected.type === "folder" ? selected.id : selected.parentId ?? null)}><Plus /> زیرمبحث</Button><Button size="sm" variant="glass" onClick={() => reorderNode(selected.id, -1)} title="انتقال به بالا">↑</Button><Button size="sm" variant="glass" onClick={() => reorderNode(selected.id, 1)} title="انتقال به پایین">↓</Button><Button size="sm" variant="glass" onClick={() => { setStudyMode((value) => !value); setPreview(true); setEditing(false); }}><BookOpen /> {studyMode ? "خروج از مطالعه" : "حالت مطالعه"}</Button><Button size="sm" variant="glass" onClick={() => setEditing((v) => !v)}><FilePenLine /> {editing ? "لغو ویرایش" : "ویرایش"}</Button><Button size="sm" variant="destructive" onClick={() => { const ids = new Set([selected.id]); let changed = true; while (changed) { changed = false; state.grammar.forEach((x) => { if (x.parentId && ids.has(x.parentId) && !ids.has(x.id)) { ids.add(x.id); changed = true; } }); } update((current) => ({ ...current, grammar: current.grammar.filter((x) => !ids.has(x.id)) })); setSelectedId(""); setEditing(false); }}><Trash2 /></Button></div></div>{editing ? <GrammarEditor item={{ title: selected.title, category: selected.category, content: selected.content }} onSave={(title, category, content) => { save(title, category, content, selected.parentId ?? null); setEditing(false); }} onCancel={() => setEditing(false)} /> : <><div className="flex items-center justify-between gap-2"><h2 className="font-display text-2xl font-black">{selected.title}</h2><Button size="sm" variant="soft" onClick={() => setPreview((v) => !v)}>{preview ? "نمایش متن خام" : "پیش‌نمایش Markdown"}</Button></div>{studyMode && studyIndex >= 0 ? <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-primary/5 p-2"><Button size="sm" variant="soft" disabled={studyIndex <= 0} onClick={() => selectStudy(-1)}><ChevronRight /> قبلی</Button><span className="text-xs text-muted-foreground">{studyIndex + 1} / {studyItems.length}</span><Button size="sm" variant="soft" disabled={studyIndex >= studyItems.length - 1} onClick={() => selectStudy(1)}>بعدی <ChevronLeft /></Button></div> : null}{selected.type === "folder" ? <article className="grammar-study-page mt-4 min-w-0 space-y-3">{selected.content.trim() ? <MarkdownPreview value={selected.content} preserveBlankLines /> : <p className="text-sm text-muted-foreground">این یک پوشه است. یکی از زیرمبحث‌های آن را انتخاب کنید.</p>}<section className="space-y-2"><h3 className="font-bold">مطالب این بخش</h3>{state.grammar.filter((child) => (child.parentId ?? null) === selected.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((child) => <Button key={child.id} variant="soft" className="h-auto min-h-10 w-full justify-start whitespace-normal text-right" onClick={() => { setSelectedId(child.id); setEditing(false); setPreview(true); setStudyMode(true); setExpanded((old) => [...new Set([...old, selected.id])]); }}>{child.type === "folder" ? <Folder className="ml-2 size-4" /> : <FileText className="ml-2 size-4" />}{child.title}</Button>)}</section></article> : preview ? <article className="grammar-study-page mt-4 min-w-0"><MarkdownPreview value={selected.content} preserveBlankLines />{state.grammar.some((child) => (child.parentId ?? null) === selected.id) ? <section className="mt-5 space-y-2"><h3 className="font-bold">مطالب این بخش</h3>{state.grammar.filter((child) => (child.parentId ?? null) === selected.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((child) => <Button key={child.id} variant="soft" className="h-auto min-h-10 w-full justify-start whitespace-normal text-right" onClick={() => { setSelectedId(child.id); setEditing(false); setPreview(true); setStudyMode(true); setExpanded((old) => [...new Set([...old, selected.id])]); }}>{child.type === "folder" ? <Folder className="ml-2 size-4" /> : <FileText className="ml-2 size-4" />}{child.title}</Button>)}</section> : null}</article> : <div className="mt-4 whitespace-pre-wrap leading-8" dir="auto">{selected.content}</div>}</>}</> : <EmptyState title="مبحثی انتخاب نشده" text="یک مبحث را از درخت انتخاب یا ایجاد کنید." />}</section></div>
  </AppShell>;
}

function GrammarEditor({ item, onSave, onCancel }: { item: { title: string; category: string; content: string }; onSave: (title: string, category: string, content: string) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(item.title); const [category, setCategory] = useState(item.category); const [content, setContent] = useState(item.content);
  return <div className="space-y-3"><Input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="عنوان" /><Textarea dir="auto" className="min-h-64 w-full max-w-full resize-y overflow-x-hidden bg-glass-strong text-[14px] leading-7 font-mono sm:min-h-72 sm:text-sm" value={content} onChange={(event) => setContent(event.target.value)} onPaste={(event) => pasteHtmlTableAsMarkdown(event, content, setContent)} placeholder="Markdown و نشانه‌های آموزشی…" /><p className="rounded-lg bg-foreground/[0.035] p-3 text-xs leading-6 text-muted-foreground">قواعد کامل: <code>#</code> تا <code>######</code> عنوان‌ها · <code>&gt;</code> قانون چندخطی · <code>&lt;</code>/<code>EXAMPLE:</code> مثال · <code>*</code> نکته · <code>!</code> نکته مهم · <code>ترجمه:</code> ترجمه · فهرست تو‌در‌تو و شماره‌دار · Bold/Italic/Code · جدول و بلوک کد.</p><div className="flex gap-2"><Button onClick={() => onSave(title, category, content)}><Check /> ذخیره</Button><Button variant="soft" onClick={onCancel}>انصراف</Button></div></div>;
}

function sortedTreeSiblings<T extends { id: string; title?: string; parentId?: string | null; order?: number }>(items: T[], parentId: string | null) {
  return items.filter((item) => (item.parentId ?? null) === parentId)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.title ?? "").localeCompare(b.title ?? "", "fa"));
}

export function NotesPage() {
  const { state, update } = useCourseStore();
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState(state.notes.find((note) => note.type !== "folder")?.id ?? state.notes[0]?.id ?? "");
  const [selectedLibrary, setSelectedLibrary] = useState(state.notes[0]?.libraryId ?? "englishPassportEnglishNotesDB");
  const [customLibraryConfigs, setCustomLibraryConfigs] = useState<Array<{ id: string; key: string; title: string; seeds?: Array<[string, string]> }>>([]);
  const [q, setQ] = useState("");
  useEffect(() => {
    try {
      const configs = JSON.parse(localStorage.getItem("englishPassportWorkspaceSections") || "[]");
      const unique = new Map<string, { id: string; key: string; title: string; seeds?: Array<[string, string]> }>();
      const titleToKey = new Map<string, string>(); const aliases: Record<string, string> = {};
      if (Array.isArray(configs)) for (const item of configs) {
        if (!item || typeof item.id !== "string" || typeof item.key !== "string") continue;
        const canonical = canonicalLibraryId(item.key);
        const titleKey = String(item.title || item.faTitle || "").normalize("NFKC").replace(/[\u200c\s]+/g, " ").trim().toLocaleLowerCase();
        const identity = canonical.startsWith("englishPassport") ? canonical : `${canonical}::${titleKey}`;
        const existingKey = titleToKey.get(identity) || canonical;
        aliases[item.key] = existingKey;
        if (!unique.has(existingKey)) unique.set(existingKey, { ...item, key: existingKey });
        if (titleKey) titleToKey.set(identity, existingKey);
      }
      const normalizedConfigs = [...unique.values()];
      setCustomLibraryConfigs(normalizedConfigs);
      if (Array.isArray(configs) && (normalizedConfigs.length !== configs.length || configs.some((item: { key?: string }) => item?.key && aliases[item.key] && aliases[item.key] !== item.key))) {
        localStorage.setItem("englishPassportWorkspaceSections", JSON.stringify(normalizedConfigs));
        update((current) => ({ ...current, notes: dedupeNoteItems(current.notes.map((note) => ({ ...note, libraryId: aliases[note.libraryId || ""] || canonicalLibraryId(note.libraryId) }))) }));
      }
    } catch { setCustomLibraryConfigs([]); }
  }, [update]);
  useEffect(() => {
    const preferredRaw = localStorage.getItem("englishPassportNotesLibrary_v1");
    const preferred = preferredRaw ? canonicalLibraryId(preferredRaw) : null;
    const available = new Set(["englishPassportEnglishNotesDB", "englishPassportBimNotesDB", "englishPassportSubtitleFilesDB", ...state.notes.map((note) => note.libraryId || "notes-main"), ...customLibraryConfigs.map((item) => item.key)]);
    const target = preferred && available.has(preferred) ? preferred : (state.notes.find((note) => note.libraryId)?.libraryId || "englishPassportEnglishNotesDB");
    setSelectedLibrary(target);
    const first = state.notes.find((note) => (note.libraryId || "notes-main") === target);
    const selectedNote = state.notes.find((note) => note.id === selectedId);
    if (first && (!selectedNote || (selectedNote.libraryId || "notes-main") !== target)) setSelectedId(first.id);
  }, [state.notes, selectedId, customLibraryConfigs]);
  useEffect(() => {
    const builtIns = [
      { key: "englishPassportEnglishNotesDB", title: "یادداشت‌های زبان انگلیسی", seeds: ["گرامر و نکات مرور", "برنامه درس‌های کلاس"] },
      { key: "englishPassportBimNotesDB", title: "کتابخانه BIM", seeds: ["Revit", "مدیریت سایت"] },
      ...customLibraryConfigs.map((item) => ({ key: item.key, title: item.title, seeds: (item.seeds || []).map((seed) => Array.isArray(seed) ? seed[0] : String(seed)) })),
    ];
    const additions: typeof state.notes = [];
    builtIns.forEach((library) => {
      const marker = `englishPassportNotesSeeded_${library.key}`;
      if (state.notes.some((note) => canonicalLibraryId(note.libraryId) === canonicalLibraryId(library.key)) || localStorage.getItem(marker) === "1" || !library.seeds.length) return;
      library.seeds.forEach((title, index) => additions.push({ id: makeId("note-seed"), title, content: "", folder: library.title, updatedAt: Date.now() + index, parentId: null, type: "folder", order: index, libraryId: library.key }));
      localStorage.setItem(marker, "1");
    });
    if (additions.length) update((current) => ({ ...current, notes: [...current.notes, ...additions] }));
  }, [state.notes, customLibraryConfigs, update]);
  const [expandedByLibrary, setExpandedByLibrary] = useState<Record<string, string[]>>(() => { try { const value = JSON.parse(localStorage.getItem("englishPassportNotesExpanded_v1") || "{}"); return value && typeof value === "object" ? value : {}; } catch { return {}; } });
  const expanded = expandedByLibrary[selectedLibrary] || [];
  const setExpanded = (next: string[] | ((previous: string[]) => string[])) => setExpandedByLibrary((current) => { const value = typeof next === "function" ? next(current[selectedLibrary] || []) : next; const updated = { ...current, [selectedLibrary]: value }; try { localStorage.setItem("englishPassportNotesExpanded_v1", JSON.stringify(updated)); } catch { /* ignore */ } return updated; });
  const [preview, setPreview] = useState(true);
  const [undoStack, setUndoStack] = useState<NoteItem[][]>([]);
  const [asciiOpen, setAsciiOpen] = useState(false);
  const [ascii, setAscii] = useState("");
  const selected = state.notes.find((note) => note.id === selectedId);
  const sorted = [...state.notes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const libraries = [...new Set(["englishPassportEnglishNotesDB", "englishPassportBimNotesDB", "englishPassportSubtitleFilesDB", ...sorted.map((note) => canonicalLibraryId(note.libraryId)), ...customLibraryConfigs.map((item) => canonicalLibraryId(item.key))])];
  const libraryNotes = sorted.filter((note) => canonicalLibraryId(note.libraryId) === canonicalLibraryId(selectedLibrary));
  const noteStudyItems = sortedTreeSiblings(libraryNotes, selected?.parentId ?? null);
  const noteStudyIndex = noteStudyItems.findIndex((note) => note.id === selectedId);
  const selectNoteStudy = (direction: -1 | 1) => { if (noteStudyIndex < 0) return; const target = noteStudyItems[noteStudyIndex + direction]; if (target) { setSelectedId(target.id); setPreview(true); } };

  const matches = (note: typeof sorted[number]) => !q.trim() || `${note.title} ${note.folder} ${note.content}`.toLowerCase().includes(q.toLowerCase());
  const childOf = (parentId: string | null) => libraryNotes.filter((note) => (note.parentId ?? null) === parentId && (matches(note) || libraryNotes.some((child) => child.parentId === note.id && matches(child))));
  const addNode = (type: "folder" | "note", parentId: string | null = null) => {
    const id = makeId(type === "folder" ? "note-folder" : "note");
    const baseTitle = type === "folder" ? "پوشه جدید" : "یادداشت جدید";
    const siblingTitles = new Set(libraryNotes.filter((x) => (x.parentId ?? null) === parentId).map((x) => x.title.trim().toLocaleLowerCase()));
    let title = baseTitle; let suffix = 2; while (siblingTitles.has(title.toLocaleLowerCase())) title = `${baseTitle} (${suffix++})`;
    const item = { id, title, content: "", folder: "یادداشت‌ها", updatedAt: Date.now(), parentId, type, order: libraryNotes.filter((x) => (x.parentId ?? null) === parentId).length, libraryId: selectedLibrary };
    update((current) => ({ ...current, notes: [...current.notes, item] })); setSelectedId(id); setPreview(false); if (parentId) setExpanded((old) => [...new Set([...old, parentId])]);
  };
  const rememberOrder = () => setUndoStack((old) => [...old.slice(-19), state.notes]);
  const undoOrder = () => { const previous = undoStack[undoStack.length - 1]; if (!previous) return; update((current) => ({ ...current, notes: previous })); setUndoStack((old) => old.slice(0, -1)); };
  const moveNode = (id: string, parentId: string | null) => {
    if (id === parentId || (parentId && isDescendant(state.notes, parentId, id))) return;
    rememberOrder();
    update((current) => ({ ...current, notes: current.notes.map((note) => note.id === id ? { ...note, parentId, updatedAt: Date.now() } : note) }));
  };
  const moveRelativeNode = (id: string, targetId: string, after: boolean) => {
    if (id === targetId) return; rememberOrder();
    update((current) => {
      const source = current.notes.find((note) => note.id === id); const target = current.notes.find((note) => note.id === targetId); if (!source || !target) return current;
      const parentId = target.parentId ?? null; if (parentId && isDescendant(current.notes, parentId, id)) return current; const siblings = current.notes.filter((note) => (note.libraryId || "notes-main") === (target.libraryId || "notes-main") && (note.parentId ?? null) === parentId && note.id !== id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const targetIndex = siblings.findIndex((note) => note.id === targetId); if (targetIndex < 0) return current;
      siblings.splice(targetIndex + (after ? 1 : 0), 0, { ...source, parentId, updatedAt: Date.now() }); const positions = new Map(siblings.map((note, order) => [note.id, order]));
      return { ...current, notes: current.notes.map((note) => positions.has(note.id) ? { ...note, parentId, order: positions.get(note.id) ?? 0, updatedAt: Date.now() } : note) };
    });
  };
  const reorderNode = (id: string, direction: -1 | 1) => { rememberOrder(); return update((current) => {
    const node = current.notes.find((note) => note.id === id); if (!node) return current;
    const siblings = current.notes.filter((note) => (note.libraryId || "notes-main") === (node.libraryId || "notes-main") && (note.parentId ?? null) === (node.parentId ?? null)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const index = siblings.findIndex((note) => note.id === id); const target = index + direction; if (target < 0 || target >= siblings.length) return current;
    [siblings[index], siblings[target]] = [siblings[target], siblings[index]];
    const positions = new Map(siblings.map((note, order) => [note.id, order]));
    return { ...current, notes: current.notes.map((note) => positions.has(note.id) ? { ...note, order: positions.get(note.id) ?? 0 } : note) };
  }); };
  const createLibrary = () => {
    const title = window.prompt("نام کتابخانه جدید را وارد کن:"); if (!title?.trim()) return;
    const normalizedTitle = title.trim().normalize("NFKC").replace(/[\u200c\s]+/g, " ").toLocaleLowerCase();
    const builtIn = [
      { key: "englishPassportEnglishNotesDB", title: "یادداشت‌های زبان انگلیسی" },
      { key: "englishPassportBimNotesDB", title: "کتابخانه BIM" },
      { key: "englishPassportSubtitleFilesDB", title: "کتابخانه فایل‌های زیرنویس" },
    ].find((item) => item.title.normalize("NFKC").replace(/[\u200c\s]+/g, " ").toLocaleLowerCase() === normalizedTitle);
    const existing = customLibraryConfigs.find((item) => item.title.trim().normalize("NFKC").replace(/[\u200c\s]+/g, " ").toLocaleLowerCase() === normalizedTitle);
    const existingRoot = state.notes.find((note) => note.type === "folder" && !note.parentId && note.title.trim().normalize("NFKC").replace(/[\u200c\s]+/g, " ").toLocaleLowerCase() === normalizedTitle);
    const existingKey = builtIn?.key || (existing ? canonicalLibraryId(existing.key) : existingRoot ? canonicalLibraryId(existingRoot.libraryId) : "");
    if (existingKey) { setSelectedLibrary(existingKey); localStorage.setItem("englishPassportNotesLibrary_v1", existingKey); const first = state.notes.find((note) => canonicalLibraryId(note.libraryId) === existingKey); if (first) setSelectedId(first.id); window.alert("کتابخانه‌ای با همین نام وجود دارد؛ همان کتابخانه باز شد و مورد تکراری ساخته نشد."); return; }
    const id = makeId("workspace"); const key = `englishPassport_${id}`;
    const folder = { id: makeId("note-folder"), title: title.trim(), content: "", folder: title.trim(), updatedAt: Date.now(), parentId: null, type: "folder" as const, order: 0, libraryId: key };
    const config = { id, key, title: title.trim(), faTitle: title.trim(), icon: "🗂️", tags: ["Custom", "Nested folders", "JSON"], description: "کتابخانه سفارشی با پوشه‌های تو در تو و یادداشت‌های قابل جابه‌جایی.", stamp: `${title.trim()} / Workspace`, seeds: [] };
    const configs = [...customLibraryConfigs.filter((item) => item.key !== key), config]; setCustomLibraryConfigs(configs); localStorage.setItem("englishPassportWorkspaceSections", JSON.stringify(configs));
    update((current) => ({ ...current, notes: [...current.notes, folder] })); setSelectedLibrary(key); setSelectedId(folder.id); localStorage.setItem("englishPassportNotesLibrary_v1", key);
    try { const pref = JSON.parse(localStorage.getItem("englishPassportModernDashboard_v1") || "{}"); pref.custom = [...(Array.isArray(pref.custom) ? pref.custom : []), { id, title: title.trim(), detail: config.description, icon: config.icon, libraryId: key }]; localStorage.setItem("englishPassportModernDashboard_v1", JSON.stringify(pref)); } catch { /* ignore */ }
  };
  const importNotesJson = async (file?: File) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()); const rawNodes = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.nodes) ? parsed.nodes : null;
      if (!rawNodes) throw new Error("ساختار فایل معتبر نیست.");
      const idMap = new Map<string, string>();
      rawNodes.forEach((raw: Record<string, unknown>) => { if (raw && raw["id"] != null) idMap.set(String(raw["id"]), makeId("note-import")); });
      const imported = rawNodes.filter((raw: unknown) => raw && typeof raw === "object").map((raw: Record<string, unknown>, index: number) => ({
        id: idMap.get(String(raw["id"])) || makeId("note-import"), title: String(raw["title"] || "یادداشت واردشده"), content: String(raw["content"] || ""), folder: String(raw["folder"] || "یادداشت‌ها"),
        updatedAt: Date.now(), parentId: raw["parentId"] == null ? null : idMap.get(String(raw["parentId"])) || null, type: raw["type"] === "folder" ? "folder" as const : "note" as const,
        order: Number.isFinite(Number(raw["order"])) ? Number(raw["order"]) : index, libraryId: canonicalLibraryId(raw["libraryId"] || selectedLibrary),
      }));
      update((current) => ({ ...current, notes: dedupeNoteItems([...current.notes, ...imported]) }));
      if (imported[0]) { setSelectedLibrary(imported[0].libraryId); localStorage.setItem("englishPassportNotesLibrary_v1", imported[0].libraryId); setSelectedId(imported[0].id); setExpanded(imported.filter((item: { type?: string }) => item.type === "folder").map((item: { id: string }) => item.id)); setPreview(true); }
      window.alert(`${imported.length} گره یادداشت وارد شد.`);
    } catch (error) { window.alert(`ورود فایل انجام نشد: ${(error as Error).message}`); }
  };
  const save = (field: "title" | "content", value: string) => update((current) => ({ ...current, notes: current.notes.map((note) => note.id === selectedId ? { ...note, [field]: value, updatedAt: Date.now() } : note) }));
  const [noteViewerOpen, setNoteViewerOpen] = useState(false);
  const openSubtitleNote = () => {
    if (!selected) return;
    const lines = selected.content.split(/\r?\n/).filter((line) => /^\s*\|.*\|\s*$/.test(line));
    const rows = lines.slice(2).map((line) => splitMarkdownTableRow(line)).filter((cells) => cells.length >= 5).map((cells) => ({ start: subtitleTimeToMs(cells[1]), end: subtitleTimeToMs(cells[2]), en: cells[3].replace(/<br\s*\/?>/gi, "\n"), fa: cells[4].replace(/<br\s*\/?>/gi, "\n"), enCount: 1, faCount: 1 })).filter((row) => Number.isFinite(row.start) && Number.isFinite(row.end));
    if (!rows.length) { window.alert("در این یادداشت جدول زمان‌دار قابل تشخیصی پیدا نشد. می‌توانی متن SRT/VTT را در ابزار زیرنویس وارد کنی."); return; }
    localStorage.setItem("englishPassportSubtitleToolDraft_v1", JSON.stringify({ title: selected.title, rows }));
    void navigate({ to: "/subtitles" });
  };
  const importNotesAscii = (source = ascii, rootParent: string | null = null) => {
    const parsed = parseAsciiTree(source); if (!parsed.length) { window.alert("ساختار درختی قابل تشخیصی پیدا نشد."); return; }
    const created: typeof state.notes = []; const stack: Array<{ depth: number; id: string }> = [];
    parsed.forEach((node, index) => { while (stack.length && stack[stack.length - 1].depth >= node.depth) stack.pop(); const parentId = stack.length ? stack[stack.length - 1].id : rootParent; const id = makeId("note-tree"); const hasChildren = parsed[index + 1]?.depth > node.depth; created.push({ id, title: node.title, content: "", folder: "ساختار واردشده", updatedAt: Date.now(), parentId, type: hasChildren ? "folder" : "note", order: index, libraryId: selectedLibrary }); stack.push({ depth: node.depth, id }); });
    update((current) => ({ ...current, notes: dedupeNoteItems([...current.notes, ...created]) })); if (created[0]) { setSelectedId(created[0].id); setPreview(true); } setExpanded((old) => [...new Set([...old, ...created.filter((item) => item.type === "folder").map((item) => item.id), ...(rootParent ? [rootParent] : [])])]); setAscii(""); setAsciiOpen(false);
  };
  const renderTree = (parentId: string | null, depth = 0): ReactNode => childOf(parentId).map((note) => {
    const children = sorted.filter((x) => x.parentId === note.id); const open = expanded.includes(note.id) || Boolean(q && children.some(matches));
    return <div key={note.id} className="space-y-1" onDragOver={(event) => { if (note.type === "folder") event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); const dragged = event.dataTransfer.getData("text/note-node"); if (dragged) { if (note.type === "folder") moveNode(dragged, note.id); else moveRelativeNode(dragged, note.id, event.clientY > event.currentTarget.getBoundingClientRect().top + event.currentTarget.getBoundingClientRect().height / 2); } }}><div className="flex items-center gap-1" style={{ paddingRight: depth * 12 }}>{note.type === "folder" ? <Button size="icon" variant="ghost" className="size-7" onClick={() => setExpanded((old) => open ? old.filter((id) => id !== note.id) : [...old, note.id])}>{open ? <ChevronDown /> : <ChevronRight />}</Button> : <span className="w-7" />}<Button draggable className="h-auto min-h-9 min-w-0 flex-1 justify-start whitespace-normal break-words py-2 text-right text-xs sm:text-sm" variant={note.id === selectedId ? "default" : "soft"} onDragStart={(event) => event.dataTransfer.setData("text/note-node", note.id)} onClick={() => { setSelectedId(note.id); setPreview(true); }}><span className="truncate">{note.type === "folder" ? <Folder className="ml-2 inline size-4" /> : <FileText className="ml-2 inline size-4" />}{note.title}</span></Button><Button size="icon" variant="ghost" className="size-7" title="افزودن زیرمجموعه" onClick={() => addNode("note", note.type === "folder" ? note.id : note.parentId ?? null)}><Plus /></Button></div>{note.type === "folder" && open ? <div>{renderTree(note.id, depth + 1)}</div> : null}</div>;
  });
  const breadcrumb: string[] = []; let cursor = selected;
  while (cursor) { breadcrumb.unshift(cursor.title); cursor = cursor.parentId ? state.notes.find((note) => note.id === cursor?.parentId) : undefined; }
  return <AppShell title="کتابخانه یادداشت‌ها" subtitle="چندسطحی، قابل جابه‌جایی و دارای پیش‌نمایش Markdown" actions={<div className="flex flex-wrap gap-2"><Button variant="glass" onClick={() => { const blob = new Blob([JSON.stringify({ version: 2, nodes: state.notes }, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "notes-library.json"; a.click(); URL.revokeObjectURL(url); }}><Download /> خروجی</Button><label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-glass-border bg-glass px-4 text-sm font-semibold shadow-sm transition-colors hover:bg-glass-strong [&_svg]:size-4"><Upload /> ورود JSON<input hidden type="file" accept=".json,application/json" onChange={(event) => { void importNotesJson(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label><Button variant="glass" onClick={createLibrary}><LibraryBig /> کتابخانه جدید</Button><Button variant="glass" onClick={() => setAsciiOpen((value) => !value)}>ورود ساختار ASCII</Button><Button onClick={() => addNode("folder")}><FolderPlus /> پوشه</Button><Button onClick={() => addNode("note")}><Plus /> یادداشت</Button></div>}>
    {asciiOpen ? <section className={`${card} mb-4 space-y-2`}><b>ساختار پوشه را وارد کنید</b><Textarea value={ascii} onChange={(event) => setAscii(event.target.value)} placeholder={'یادداشت‌ها\n├── English\n│   ├── Vocabulary\n│   └── Grammar\n└── BIM'} /><div className="flex gap-2"><Button onClick={() => importNotesAscii()}>ایجاد ساختار</Button><Button variant="soft" onClick={() => setAsciiOpen(false)}>بستن</Button></div></section> : null}
    <div className="grid min-w-0 gap-3 sm:gap-4 lg:grid-cols-[minmax(15rem,.38fr)_minmax(0,1fr)]"><aside className={`${card} min-w-0 overflow-hidden`}><div className="mb-2 flex gap-2"><Button size="sm" variant="glass" onClick={() => setExpanded(libraryNotes.filter((item) => item.type === "folder").map((item) => item.id))}>باز کردن همه</Button><Button size="sm" variant="glass" onClick={() => setExpanded([])}>بستن همه</Button></div><select className="h-10 w-full rounded-lg border bg-background px-2 text-sm" value={selectedLibrary} onChange={(event) => { setSelectedLibrary(event.target.value); localStorage.setItem("englishPassportNotesLibrary_v1", event.target.value); const first = state.notes.find((note) => canonicalLibraryId(note.libraryId) === canonicalLibraryId(event.target.value)); setSelectedId(first?.id ?? ""); setPreview(true); }}><option value="notes-main">کتابخانه اصلی</option>{libraries.filter((id) => id !== "notes-main").map((id) => <option key={id} value={id}>{customLibraryConfigs.find((item) => item.key === id)?.title || (id === "englishPassportEnglishNotesDB" ? "یادداشت‌های زبان انگلیسی" : id === "englishPassportBimNotesDB" ? "کتابخانه BIM" : id === "englishPassportSubtitleFilesDB" ? "کتابخانه فایل‌های زیرنویس" : state.notes.find((note) => note.libraryId === id)?.title || id)}</option>)}</select><SearchField className="mt-2" value={q} onChange={(event) => setQ(event.target.value)} placeholder="جست‌وجو در عنوان و متن…" /><div className="mt-3 min-h-20 space-y-2" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const dragged = event.dataTransfer.getData("text/note-node"); if (dragged) moveNode(dragged, null); }}>{renderTree(null)}{!libraryNotes.length ? <EmptyState title="کتابخانه خالی است" text="یک پوشه یا یادداشت بسازید." /> : null}</div></aside><section className={`${card} min-w-0 overflow-hidden`}>{selected ? <><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><small className="text-muted-foreground">{breadcrumb.join(" / ")}</small><div className="flex flex-wrap gap-2"><Button size="sm" variant="glass" onClick={() => addNode("note", selected.type === "folder" ? selected.id : selected.parentId ?? null)}><Plus /> زیرمجموعه</Button><Button size="sm" variant="glass" onClick={() => setPreview((value) => !value)}><BookOpen /> {preview ? "ویرایش یادداشت" : "مطالعه"}</Button>{selectedLibrary === "englishPassportSubtitleFilesDB" && selected.type !== "folder" ? <Button size="sm" variant="glass" onClick={openSubtitleNote}>بازکردن در ابزار زیرنویس</Button> : null}<Button size="sm" variant="glass" onClick={() => reorderNode(selected.id, -1)} title="انتقال به بالا">↑</Button><Button size="sm" variant="glass" onClick={() => reorderNode(selected.id, 1)} title="انتقال به پایین">↓</Button><Button size="sm" variant="destructive" onClick={() => { const ids = new Set([selected.id]); let changed = true; while (changed) { changed = false; state.notes.forEach((x) => { if (x.parentId && ids.has(x.parentId) && !ids.has(x.id)) { ids.add(x.id); changed = true; } }); } update((current) => ({ ...current, notes: current.notes.filter((x) => !ids.has(x.id)) })); setSelectedId(""); }}> <Trash2 /> حذف</Button></div></div>{preview ? <h2 className="mt-2 break-words text-xl font-black" dir="auto">{selected.title}</h2> : <Input className={inputClass} value={selected.title} onChange={(event) => save("title", event.target.value)} placeholder="عنوان" />}{selected.type === "folder" ? preview ? <article className="grammar-study-page mt-4 min-w-0 space-y-3">{selected.content.trim() ? <MarkdownPreview value={selected.content} preserveBlankLines /> : <p className="text-sm text-muted-foreground">این یک پوشه است. یکی از مطالب زیرمجموعه را برای مطالعه انتخاب کنید.</p>}<div className="flex items-center justify-between gap-2 rounded-xl bg-primary/5 p-2"><Button size="sm" variant="soft" disabled={noteStudyIndex <= 0} onClick={() => selectNoteStudy(-1)}>قبلی</Button><span className="text-xs text-muted-foreground">{noteStudyIndex >= 0 ? `${noteStudyIndex + 1} / ${noteStudyItems.length}` : "—"}</span><Button size="sm" variant="soft" disabled={noteStudyIndex < 0 || noteStudyIndex >= noteStudyItems.length - 1} onClick={() => selectNoteStudy(1)}>بعدی</Button></div><section className="space-y-2"><h3 className="font-bold">مطالب این بخش</h3>{libraryNotes.filter((item) => (item.parentId ?? null) === selected.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((child) => <Button key={child.id} variant="soft" className="h-auto min-h-10 w-full justify-start whitespace-normal text-right" onClick={() => { setSelectedId(child.id); setPreview(true); }}>{child.type === "folder" ? <Folder className="ml-2 size-4" /> : <FileText className="ml-2 size-4" />}{child.title}</Button>)}</section></article> : <Textarea className="mt-3 min-h-48 w-full" value={selected.content} onChange={(event) => save("content", event.target.value)} placeholder="توضیحات پوشه…" /> : <><div className="mt-3 flex gap-2"><Button size="sm" variant={preview ? "default" : "soft"} onClick={() => setPreview(false)}>ویرایش</Button><Button size="sm" variant={preview ? "soft" : "glass"} onClick={() => setPreview(true)}>پیش‌نمایش</Button><Button size="sm" variant="glass" onClick={() => setNoteViewerOpen(true)}><Maximize2 /> تمام‌صفحه</Button></div>{preview ? <><div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-primary/5 p-2"><Button size="sm" variant="soft" disabled={noteStudyIndex <= 0} onClick={() => selectNoteStudy(-1)}><ChevronRight /> قبلی</Button><span className="text-xs text-muted-foreground">{noteStudyIndex + 1} / {noteStudyItems.length}</span><Button size="sm" variant="soft" disabled={noteStudyIndex < 0 || noteStudyIndex >= noteStudyItems.length - 1} onClick={() => selectNoteStudy(1)}>بعدی <ChevronLeft /></Button></div><>{selectedLibrary === "englishPassportSubtitleFilesDB" ? <SubtitleTablePreview rows={parseSubtitleLibraryMarkdown(selected.content)} /> : <MarkdownPreview value={selected.content} preserveBlankLines />}</></> : <><Textarea dir="auto" className="mt-3 min-h-64 w-full max-w-full resize-y overflow-x-hidden bg-glass-strong text-[14px] leading-7 font-mono sm:min-h-80 sm:text-sm sm:leading-8" value={selected.content} onChange={(event) => save("content", event.target.value)} onPaste={(event) => { const plain = event.clipboardData.getData("text/plain"); if (/(?:├──|└──|├─|└─|\+--|\\--)/.test(plain) && plain.split(/\r?\n/).length > 1) { event.preventDefault(); importNotesAscii(plain, selected.type === "folder" ? selected.id : selected.parentId ?? null); return; } pasteHtmlTableAsMarkdown(event, selected.content, (next) => save("content", next)); }} placeholder="یادداشت را با Markdown و نشانه‌های قالب‌بندی بنویسید…" /><p className="mt-2 rounded-lg bg-foreground/[0.035] p-3 text-xs leading-6 text-muted-foreground">قواعد کامل: <code>#</code> تا <code>######</code> عنوان‌ها · <code>&gt;</code> قانون چندخطی · <code>&lt;</code> یا <code>EXAMPLE:</code> مثال انگلیسی · <code>*</code> نکته · <code>!</code> نکته مهم · <code>ترجمه:</code> ترجمه فارسی · <code>-</code>/<code>•</code> فهرست تو‌در‌تو · <code>1.</code> شماره‌دار · <code>**bold**</code>/<code>*italic*</code>/<code>`code`</code> · جدول Markdown · بلوک کد با سه بک‌تیک.</p></>}</>}</> : <EmptyState title="یادداشتی انتخاب نشده" text="یک یادداشت از درخت انتخاب یا ایجاد کنید." />}</section></div>
    {selected && selected.type !== "folder" ? <ContentViewerDialog open={noteViewerOpen} onOpenChange={setNoteViewerOpen} title={selected.title || "یادداشت"} value={selected.content} onSave={(value) => save("content", value)} /> : null}
  </AppShell>;
}


/** Split one Markdown table row into cells, honouring escaped pipes (\|) and <br> line breaks. */
function splitMarkdownTableRow(line: string): string[] {
  const source = line.trim().replace(/^\|/, "").replace(/\|$/, ""); const cells: string[] = []; let cell = ""; let escaped = false;
  for (const ch of source) { if (escaped) { cell += ch; escaped = false; } else if (ch === "\\") { escaped = true; cell += ch; } else if (ch === "|") { cells.push(cell.trim()); cell = ""; } else cell += ch; }
  cells.push(cell.trim()); return cells.map((v) => v.replace(/\\\|/g, "|"));
}

function parseSubtitleLibraryMarkdown(content: string): Array<{ en: string; fa: string; start?: string; end?: string }> {
  const lines = String(content || "").replace(/\r/g, "").split("\n");
  const split = (line: string) => {
    const source = line.trim().replace(/^\|/, "").replace(/\|$/, ""); const cells: string[] = []; let cell = ""; let escaped = false;
    for (const ch of source) { if (escaped) { cell += ch; escaped = false; } else if (ch === "\\") { escaped = true; cell += ch; } else if (ch === "|") { cells.push(cell.trim()); cell = ""; } else cell += ch; }
    cells.push(cell.trim()); return cells.map((v) => v.replace(/\\\|/g, "|").replace(/<br\s*\/?\s*>/gi, "\n"));
  };
  const tableIndex = lines.findIndex((line, index) => line.includes("|") && Boolean(lines[index + 1]?.match(/^\s*\|?\s*:?-{3,}/)));
  if (tableIndex < 0) {
    try { const parsed = JSON.parse(content); if (Array.isArray(parsed?.rows)) return parsed.rows.map((row: Record<string, unknown>) => ({ en: String(row["en"] ?? ""), fa: String(row["fa"] ?? row["persian"] ?? ""), ...(row["start"] == null ? {} : { start: String(row["start"]) }), ...(row["end"] == null ? {} : { end: String(row["end"]) }) })); } catch { /* markdown-only library item */ }
    return [];
  }
  const headers = split(lines[tableIndex] || "").map((x) => x.toLocaleLowerCase());
  const enIndex = headers.findIndex((x) => /english|\ben\b/.test(x));
  const faIndex = headers.findIndex((x) => /فارسی|persian|farsi|\bfa\b/.test(x));
  const startIndex = headers.findIndex((x) => /start|شروع/.test(x)); const endIndex = headers.findIndex((x) => /end|پایان/.test(x));
  const result: Array<{ en: string; fa: string; start?: string; end?: string }> = [];
  for (let i = tableIndex + 2; i < lines.length && lines[i]?.includes("|"); i++) {
    const cells = split(lines[i] || "");
    if (cells.every((x) => /^:?-{3,}:?$/.test(x))) continue;
    if (enIndex >= 0 || faIndex >= 0) result.push({ en: cells[enIndex] || "", fa: cells[faIndex] || "", ...(startIndex >= 0 && cells[startIndex] !== undefined ? { start: cells[startIndex] } : {}), ...(endIndex >= 0 && cells[endIndex] !== undefined ? { end: cells[endIndex] } : {}) });
    else if (cells.length >= 3) result.push({ en: cells[1] || "", fa: cells[2] || "" });
  }
  return result;
}

type SubtitleCue = { id: number; start: number; end: number; text: string };
type SubtitleAlignedRow = { start: number; end: number; en: string; fa: string; enCount: number; faCount: number };
function subtitleTimeToMs(value: string) {
  const match = value.trim().replace(",", ".").match(/^(?:(\d+):)?(\d{2}):(\d{2})\.(\d{1,3})$/);
  if (!match) return Number.NaN;
  return ((Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3])) * 1000) + Number((match[4] + "000").slice(0, 3));
}
async function decodeSubtitleFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer(); const bytes = new Uint8Array(buffer);
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder("utf-8").decode(bytes.subarray(3));
  try {
    const utf8 = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!utf8.includes("\uFFFD")) return utf8;
  } catch { /* test legacy subtitle encodings below */ }
  try {
    const win1256 = new TextDecoder("windows-1256").decode(bytes);
    const win1252 = new TextDecoder("windows-1252").decode(bytes);
    const persianCount = (value: string) => (value.match(/[\u0600-\u06ff]/g) || []).length;
    return persianCount(win1256) > persianCount(win1252) ? win1256 : win1252;
  } catch { return new TextDecoder("utf-8").decode(bytes); }
}

function parseSubtitleCues(value: string): SubtitleCue[] {
  const text = value.replace(/^\uFEFF/, "").replace(/\u0000/g, "").replace(/\r\n?/g, "\n").replace(/[\u200B-\u200D\u2060]/g, "").replace(/\u00A0/g, " ");
  const lines = text.split("\n"); const cues: SubtitleCue[] = [];
  for (let index = 0; index < lines.length; index++) {
    const timeLine = lines[index].trim();
    if (!timeLine.includes("-->")) continue;
    const times = timeLine.split(/\s+-->\s+/); if (times.length < 2) continue;
    const start = subtitleTimeToMs(times[0]); const end = subtitleTimeToMs(times[1].trim().split(/\s+/)[0]);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const body: string[] = []; let cursor = index + 1;
    while (cursor < lines.length && lines[cursor].trim() && !lines[cursor].includes("-->")) body.push(lines[cursor++]);
    const content = body.join("\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/gi, " ").trim();
    if (content) cues.push({ id: cues.length + 1, start, end, text: content });
    index = Math.max(index, cursor - 1);
  }
  if (!cues.length) {
    const plainLines = text.split("\n").map((line) => line.trim()).filter((line) => line && !/^\d+$/.test(line) && !line.includes("-->"));
    plainLines.forEach((line, index) => cues.push({ id: index + 1, start: index * 3000, end: index * 3000 + 2800, text: line }));
  }
  return cues.sort((a, b) => a.start - b.start || a.end - b.end);
}

function subtitleCueGroup(cues: SubtitleCue[], start: number, count: number) {
  const items = cues.slice(start, start + count);
  if (!items.length) return null;
  const begin = Math.min(...items.map((item) => item.start)); const end = Math.max(...items.map((item) => item.end));
  return { items, start: begin, end, center: (begin + end) / 2 };
}
function subtitleOverlapMs(a: { start: number; end: number }, b: { start: number; end: number }) { return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start)); }
function subtitleGroupCost(a: NonNullable<ReturnType<typeof subtitleCueGroup>>, b: NonNullable<ReturnType<typeof subtitleCueGroup>>) {
  const overlap = subtitleOverlapMs(a, b); const union = Math.max(a.end, b.end) - Math.min(a.start, b.start); const gap = overlap ? 0 : Math.max(a.start - b.end, b.start - a.end, 0);
  const aDur = Math.max(1, a.end - a.start); const bDur = Math.max(1, b.end - b.start); const overlapRatio = overlap / Math.min(aDur, bDur); const centerDistance = Math.abs(a.center - b.center); const centerScale = Math.max(700, Math.min(aDur, bDur)); const durationRatio = Math.abs(Math.log(aDur / bDur));
  if (!overlap && gap > 1800) return Number.POSITIVE_INFINITY;
  // A multi-cue group must be locally coherent: every cue needs an overlapping
  // or near-adjacent partner. This prevents unrelated later dialogue from being
  // swallowed into one large group just because the total time spans overlap.
  if (a.items.length > 1 || b.items.length > 1) {
    const close = (x: SubtitleCue, y: SubtitleCue) => subtitleOverlapMs(x, y) > 0 || Math.max(x.start - y.end, y.start - x.end, 0) <= 750;
    if (!a.items.every((x) => b.items.some((y) => close(x, y))) || !b.items.every((y) => a.items.some((x) => close(x, y)))) return Number.POSITIVE_INFINITY;
  }
  let cost = (1 - overlapRatio) * 1.15 + Math.min(3, gap / 900) + Math.min(2, centerDistance / Math.max(900, centerScale)) + Math.min(1.2, durationRatio * .22);
  cost += (a.items.length - 1 + b.items.length - 1) * .18;
  if (overlap > 0) cost -= Math.min(.65, overlap / Math.max(1, union));
  return cost;
}
function alignSubtitleCues(en: SubtitleCue[], fa: SubtitleCue[]): SubtitleAlignedRow[] {
  const E = [...en].sort((a, b) => a.start - b.start || a.end - b.end); const F = [...fa].sort((a, b) => a.start - b.start || a.end - b.end);
  const n = E.length; const m = F.length; const maxGroup = 3; const INF = 1e9;
  if (n * m > 250_000) {
    const rows: SubtitleAlignedRow[] = []; let i = 0; let j = 0;
    while (i < n || j < m) {
      let best: { ac: number; bc: number; cost: number; eg: NonNullable<ReturnType<typeof subtitleCueGroup>>; fg: NonNullable<ReturnType<typeof subtitleCueGroup>> } | null = null;
      for (let ac = 1; ac <= maxGroup && i + ac <= n; ac++) for (let bc = 1; bc <= maxGroup && j + bc <= m; bc++) {
        const eg = subtitleCueGroup(E, i, ac)!; const fg = subtitleCueGroup(F, j, bc)!;
        const cost = subtitleGroupCost(eg, fg) + (ac > 1 && bc > 1 ? .15 : 0);
        if (Number.isFinite(cost) && (!best || cost < best.cost)) best = { ac, bc, cost, eg, fg };
      }
      if (best) {
        const es = E.slice(i, i + best.ac); const fs = F.slice(j, j + best.bc);
        rows.push({ start: Math.min(best.eg.start, best.fg.start), end: Math.max(best.eg.end, best.fg.end), en: es.map((cue) => cue.text).join("\n"), fa: fs.map((cue) => cue.text).join("\n"), enCount: es.length, faCount: fs.length }); i += best.ac; j += best.bc;
      } else if (i < n && (j >= m || E[i].start <= F[j].start)) { const cue = E[i++]; rows.push({ start: cue.start, end: cue.end, en: cue.text, fa: "", enCount: 1, faCount: 0 }); }
      else if (j < m) { const cue = F[j++]; rows.push({ start: cue.start, end: cue.end, en: "", fa: cue.text, enCount: 0, faCount: 1 }); }
    }
    return rows.sort((a, b) => a.start - b.start || a.end - b.end);
  }
  const dp = Array.from({ length: n + 1 }, () => Array(m + 1).fill(INF) as number[]);
  const prev: Array<Array<{ i: number; j: number; kind: string } | null>> = Array.from({ length: n + 1 }, () => Array(m + 1).fill(null));
  dp[0][0] = 0;
  const setBest = (ni: number, nj: number, cost: number, i: number, j: number, kind: string) => { if (cost < dp[ni][nj]) { dp[ni][nj] = cost; prev[ni][nj] = { i, j, kind }; } };
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    if (dp[i][j] >= INF) continue;
    if (i < n) setBest(i + 1, j, dp[i][j] + 1.9, i, j, "en-only");
    if (j < m) setBest(i, j + 1, dp[i][j] + 1.9, i, j, "fa-only");
    for (let ac = 1; ac <= maxGroup && i + ac <= n; ac++) {
      const ag = subtitleCueGroup(E, i, ac); if (!ag) continue;
      for (let bc = 1; bc <= maxGroup && j + bc <= m; bc++) {
        const bg = subtitleCueGroup(F, j, bc); if (!bg) continue;
        const cost = subtitleGroupCost(ag, bg); if (!Number.isFinite(cost)) continue;
        if (ac > 1 && bc > 1 && subtitleOverlapMs(ag, bg) <= 0) continue;
        setBest(i + ac, j + bc, dp[i][j] + cost, i, j, `${ac}-${bc}`);
      }
    }
  }
  const steps: Array<{ kind: string; i: number; j: number }> = []; let i = n; let j = m;
  while (i > 0 || j > 0) {
    const point = prev[i][j];
    if (!point) { if (i > 0) { steps.push({ kind: "en-only", i: i - 1, j }); i--; } else { steps.push({ kind: "fa-only", i, j: j - 1 }); j--; } continue; }
    steps.push({ kind: point.kind, i: point.i, j: point.j }); i = point.i; j = point.j;
  }
  steps.reverse();
  const rows: SubtitleAlignedRow[] = [];
  for (const step of steps) {
    if (step.kind === "en-only") { const cue = E[step.i]; rows.push({ start: cue.start, end: cue.end, en: cue.text, fa: "", enCount: 1, faCount: 0 }); }
    else if (step.kind === "fa-only") { const cue = F[step.j]; rows.push({ start: cue.start, end: cue.end, en: "", fa: cue.text, enCount: 0, faCount: 1 }); }
    else {
      const [ac, bc] = step.kind.split("-").map(Number); const es = E.slice(step.i, step.i + ac); const fs = F.slice(step.j, step.j + bc);
      rows.push({ start: Math.min(...es.map((x) => x.start), ...fs.map((x) => x.start)), end: Math.max(...es.map((x) => x.end), ...fs.map((x) => x.end)), en: es.map((x) => x.text).join("\n"), fa: fs.map((x) => x.text).join("\n"), enCount: es.length, faCount: fs.length });
    }
  }
  return rows.sort((a, b) => a.start - b.start || a.end - b.end);
}
function msToSubtitleTime(ms: number) { const value = Math.max(0, Math.round(ms)); const h = Math.floor(value / 3600000); const m = Math.floor(value % 3600000 / 60000); const s = Math.floor(value % 60000 / 1000); const z = value % 1000; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(z).padStart(3, "0")}`; }

export function SubtitlesPage() {
  const { state, update } = useCourseStore();
  const [english, setEnglish] = useState(""); const [persian, setPersian] = useState(""); const [title, setTitle] = useState("زیرنویس جدید");
  const [rows, setRows] = useState<SubtitleAlignedRow[]>([]); const [selectedId, setSelectedId] = useState("");
  useEffect(() => { try { const draft = JSON.parse(localStorage.getItem("englishPassportSubtitleToolDraft_v1") || "null"); if (draft && Array.isArray(draft.rows)) { setTitle(String(draft.title || "زیرنویس واردشده از کتابخانه")); setRows(draft.rows.filter((row: unknown) => row && typeof row === "object").map((row: Record<string, unknown>) => ({ start: Number(row["start"]) || 0, end: Number(row["end"]) || 0, en: String(row["en"] || ""), fa: String(row["fa"] || ""), enCount: Number(row["enCount"]) || 1, faCount: Number(row["faCount"]) || 1 }))); localStorage.removeItem("englishPassportSubtitleToolDraft_v1"); } } catch { /* ignore */ } }, []);
  const enCues = useMemo(() => parseSubtitleCues(english), [english]); const faCues = useMemo(() => parseSubtitleCues(persian), [persian]);
  const build = () => { if (!enCues.length || !faCues.length) { window.alert("هر دو ورودی باید شامل متن باشند."); return; } setRows(alignSubtitleCues(enCues, faCues)); };
  const loadFile = async (file: File | undefined, setValue: (value: string) => void) => { if (!file) return; try { setValue(await decodeSubtitleFile(file)); } catch { window.alert("خواندن فایل زیرنویس ممکن نشد."); } };
  const saveTable = () => {
    const id = selectedId || makeId("sub");
    const table = { id, title, english: rows.map((row) => row.en), persian: rows.map((row) => row.fa), englishSource: english, persianSource: persian, englishCues: enCues, persianCues: faCues, alignedRows: rows, updatedAt: Date.now() };
    update((current) => ({ ...current, subtitles: [table, ...current.subtitles.filter((item) => item.id !== id)] })); setSelectedId(id);
  };
  const saveToSubtitleLibrary = () => {
    if (!rows.length) return;
    const content = ["| # | Start | End | English | Persian |", "| --- | --- | --- | --- | --- |", ...rows.map((row, index) => `| ${index + 1} | ${msToSubtitleTime(row.start)} | ${msToSubtitleTime(row.end)} | ${row.en.replace(/\|/g, "\\|").replace(/\n/g, "<br>")} | ${row.fa.replace(/\|/g, "\\|").replace(/\n/g, "<br>")} |`)].join("\n");
    const existing = state.notes.find((item) => canonicalLibraryId(item.libraryId) === "englishPassportSubtitleFilesDB" && !item.parentId && item.type !== "folder" && item.title.trim().normalize("NFKC").toLocaleLowerCase() === title.trim().normalize("NFKC").toLocaleLowerCase());
    const note = { id: existing?.id || makeId("subtitle-file"), title, content, folder: "زیرنویس‌ها", updatedAt: Date.now(), parentId: null, type: "note" as const, order: existing?.order ?? state.notes.filter((item) => canonicalLibraryId(item.libraryId) === "englishPassportSubtitleFilesDB" && item.parentId == null).length, libraryId: "englishPassportSubtitleFilesDB" };
    update((current) => ({ ...current, notes: dedupeNoteItems(existing ? current.notes.map((item) => item.id === existing.id ? { ...item, ...note } : item) : [...current.notes, note]) })); localStorage.setItem("englishPassportNotesLibrary_v1", "englishPassportSubtitleFilesDB"); window.alert(existing ? "جدول قبلی با همین عنوان به‌روزرسانی شد." : "جدول در کتابخانه فایل‌های زیرنویس ذخیره شد.");
  };
  const loadTable = (table: (typeof state.subtitles)[number]) => { setSelectedId(table.id); setTitle(table.title); setEnglish(table.englishSource || ""); setPersian(table.persianSource || ""); setRows(table.alignedRows || table.english.map((en, index) => ({ start: 0, end: 0, en, fa: table.persian[index] || "", enCount: 1, faCount: 1 }))); };
  const updateCell = (index: number, field: "en" | "fa", value: string) => setRows((current) => current.map((row, i) => i === index ? { ...row, [field]: value } : row));
  const updateTime = (index: number, field: "start" | "end", value: string) => { const ms = subtitleTimeToMs(value); if (!Number.isFinite(ms)) return; setRows((current) => current.map((row, i) => i === index ? { ...row, [field]: ms } : row)); };
  const mergeRowWithNext = (index: number) => setRows((current) => { if (!current[index + 1]) return current; const a = current[index]; const b = current[index + 1]; const next = [...current]; next.splice(index, 2, { start: Math.min(a.start, b.start), end: Math.max(a.end, b.end), en: [a.en, b.en].filter(Boolean).join("\n"), fa: [a.fa, b.fa].filter(Boolean).join("\n"), enCount: a.enCount + b.enCount, faCount: a.faCount + b.faCount }); return next; });
  const splitRow = (index: number) => setRows((current) => { const row = current[index]; if (!row) return current; const en = row.en.split(/\n+/).map((v) => v.trim()).filter(Boolean); const fa = row.fa.split(/\n+/).map((v) => v.trim()).filter(Boolean); const count = Math.max(en.length, fa.length); if (count < 2) return current; const duration = Math.max(count, row.end - row.start); const replacement = Array.from({ length: count }, (_, part) => ({ start: row.start + Math.floor((duration * part) / count), end: part === count - 1 ? row.end : row.start + Math.floor((duration * (part + 1)) / count), en: en[part] || "", fa: fa[part] || "", enCount: en[part] ? 1 : 0, faCount: fa[part] ? 1 : 0 })); return [...current.slice(0, index), ...replacement, ...current.slice(index + 1)]; });
  const exportSrt = (tableRows: SubtitleAlignedRow[], field: "en" | "fa") => { const lines: string[] = []; let number = 0; for (const row of tableRows) { const text = row[field].trim(); if (!text) continue; number++; lines.push(String(number), `${msToSubtitleTime(row.start).replace(".", ",")} --> ${msToSubtitleTime(row.end).replace(".", ",")}`, text, ""); } const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/plain;charset=utf-8" }); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${title || "subtitles"}-${field}.srt`; anchor.click(); URL.revokeObjectURL(url); };
  const exportTable = (table: (typeof state.subtitles)[number]) => {
    const values = table.alignedRows || table.english.map((en, index) => ({ start: 0, end: 0, en, fa: table.persian[index] || "", enCount: 1, faCount: 1 }));
    const lines = ["index,start,end,english,persian", ...values.map((row, index) => `${index + 1},${msToSubtitleTime(row.start)},${msToSubtitleTime(row.end)},"${row.en.replace(/"/g, '""')}","${row.fa.replace(/"/g, '""')}"`)];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" }); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${table.title || "subtitles"}.csv`; anchor.click(); URL.revokeObjectURL(url);
  };
  const copy = async (value: string) => {
    try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(value); return; } } catch { /* use legacy fallback */ }
    try { const textarea = document.createElement("textarea"); textarea.value = value; textarea.style.position = "fixed"; textarea.style.opacity = "0"; document.body.appendChild(textarea); textarea.select(); const copied = document.execCommand("copy"); textarea.remove(); if (!copied) throw new Error("copy failed"); }
    catch { window.alert("کپی خودکار در این مرورگر در دسترس نیست."); }
  };
  return <AppShell title="تطبیق زیرنویس" subtitle="تطبیق هوشمند SRT/VTT بر اساس زمان واقعی Cueها، نه شماره ردیف" actions={<div className="flex flex-wrap gap-2"><Button variant="glass" asChild><Link to="/notes" onClick={() => localStorage.setItem("englishPassportNotesLibrary_v1", "englishPassportSubtitleFilesDB")}><LibraryBig /> کتابخانه فایل‌های زیرنویس</Link></Button><Button variant="glass" onClick={() => copy(rows.map((row) => `${row.en}\t${row.fa}`).join("\n"))}>کپی کل جدول</Button><Button onClick={build}><Check /> تطبیق بر اساس زمان</Button></div>}>
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={card}><div className="flex items-center justify-between gap-2"><label className="text-sm font-bold">زیرنویس انگلیسی</label><label className="cursor-pointer rounded-lg border px-3 py-2 text-xs font-bold"><Upload className="ml-1 inline size-3" /> فایل SRT/VTT<input hidden type="file" accept=".srt,.vtt,.txt,text/plain" onChange={(event) => void loadFile(event.target.files?.[0], setEnglish)} /></label></div><Textarea dir="ltr" className="mt-2 min-h-52 bg-glass-strong text-left" value={english} onChange={(event) => setEnglish(event.target.value)} placeholder="Paste English SRT/VTT…" /><small className="text-muted-foreground">{enCues.length} Cue / خط قابل پردازش</small></section>
      <section className={card}><div className="flex items-center justify-between gap-2"><label className="text-sm font-bold">زیرنویس فارسی</label><label className="cursor-pointer rounded-lg border px-3 py-2 text-xs font-bold"><Upload className="ml-1 inline size-3" /> فایل SRT/VTT<input hidden type="file" accept=".srt,.vtt,.txt,text/plain" onChange={(event) => void loadFile(event.target.files?.[0], setPersian)} /></label></div><Textarea className="mt-2 min-h-52 bg-glass-strong" value={persian} onChange={(event) => setPersian(event.target.value)} placeholder="زیرنویس فارسی SRT/VTT…" /><small className="text-muted-foreground">{faCues.length} Cue / خط قابل پردازش</small></section>
    </div>
    <div className="mt-4 flex flex-wrap gap-2"><Input className="max-w-xs bg-glass" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="نام جدول" /><Button disabled={!rows.length} onClick={saveTable}><Check /> ذخیره جدول</Button><Button disabled={!rows.length} variant="glass" onClick={saveToSubtitleLibrary}>ذخیره در کتابخانه زیرنویس</Button><Button variant="soft" onClick={() => { setEnglish(""); setPersian(""); setRows([]); setSelectedId(""); }}>پاک‌کردن</Button><Button variant="glass" onClick={() => copy(rows.map((row) => row.en).join("\n"))}>کپی EN</Button><Button variant="glass" onClick={() => copy(rows.map((row) => row.fa).join("\n"))}>کپی FA</Button><Button variant="glass" onClick={() => exportSrt(rows, "en")}>خروجی SRT انگلیسی</Button><Button variant="glass" onClick={() => exportSrt(rows, "fa")}>خروجی SRT فارسی</Button></div>
    {rows.length ? <section className={`${card} mt-4 overflow-x-auto`}><div className="mb-3 flex items-center justify-between"><b>جدول تطبیق قابل ویرایش</b><small className="text-muted-foreground">{rows.length} ردیف</small></div><table className="w-full min-w-[850px] border-collapse text-sm"><thead><tr className="border-b text-muted-foreground"><th className="p-2">#</th><th className="p-2">شروع / پایان (قابل ویرایش)</th><th className="p-2 text-left">English</th><th className="p-2 text-right">فارسی</th><th className="p-2">گروه</th></tr></thead><tbody>{rows.map((row, index) => <tr key={index} className="border-b last:border-0 align-top"><td className="p-2">{index + 1}</td><td dir="ltr" className="whitespace-nowrap p-2 text-xs"><Input className="mb-1 h-8 w-32 text-xs" value={msToSubtitleTime(row.start)} onChange={(event) => updateTime(index, "start", event.target.value)} aria-label={`زمان شروع ردیف ${index + 1}`} /><Input className="h-8 w-32 text-xs" value={msToSubtitleTime(row.end)} onChange={(event) => updateTime(index, "end", event.target.value)} aria-label={`زمان پایان ردیف ${index + 1}`} /></td><td dir="ltr" className="p-2"><Textarea className="min-h-16 min-w-64 text-left" value={row.en} onChange={(event) => updateCell(index, "en", event.target.value)} /></td><td className="p-2"><Textarea className="min-h-16 min-w-64" value={row.fa} onChange={(event) => updateCell(index, "fa", event.target.value)} /></td><td className="p-2"><div className="flex min-w-20 flex-col gap-1"><Button size="sm" variant="glass" disabled={index === rows.length - 1} onClick={() => mergeRowWithNext(index)}>ادغام ↓</Button><Button size="sm" variant="glass" onClick={() => splitRow(index)}>تفکیک</Button></div></td></tr>)}</tbody></table></section> : null}
    {rows.length ? <section className={`${card} mt-3 min-w-0`}><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><b>پیش‌نمایش مطالعه زیرنویس</b><small className="text-muted-foreground">قواعد نمایش نسخه اصلی · پنج سطر اولیه و بازکردن متن کامل</small></div><SubtitleTablePreview rows={rows.map((row) => ({ en: row.en, fa: row.fa, start: msToSubtitleTime(row.start), end: msToSubtitleTime(row.end) }))} /></section> : null}
    {state.subtitles.length ? <section className="mt-5"><h2 className="font-bold">کتابخانه جدول‌های ذخیره‌شده</h2><div className="mt-3 grid gap-3 sm:grid-cols-2">{state.subtitles.map((table) => <div key={table.id} className={card}><Headphones className="text-primary" /><b className="mt-2 block">{table.title}</b><small className="text-muted-foreground">{table.alignedRows?.length ?? Math.max(table.english.length, table.persian.length)} ردیف</small><div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="soft" onClick={() => loadTable(table)}>بازکردن و ویرایش</Button><Button size="sm" variant="soft" onClick={() => exportTable(table)}><Download /> CSV</Button><Button size="sm" variant="destructive" onClick={() => update((current) => ({ ...current, subtitles: current.subtitles.filter((item) => item.id !== table.id) }))}><Trash2 /> حذف</Button></div></div>)}</div></section> : null}
    <p className="mt-4 text-xs leading-6 text-muted-foreground">روش تطبیق: در SRT/VTT زمان واقعی Cueها و گروه‌های ۱ تا ۳تایی بررسی می‌شوند. در متن ساده، خطوط با فاصله زمانی مصنوعی و بر اساس ترتیب تقریبی هم‌تراز می‌شوند. Cueهای بدون همتای مناسب نیز حذف نمی‌شوند و در ردیف مستقل می‌آیند.</p>
  </AppShell>;
}


export function LibraryPage() {
  const links = [
    { to: "/grammar", title: "گرامر", text: "مباحث و پوشه‌های مطالعاتی", icon: BookOpen, tone: "workspace-violet" },
    { to: "/final-review", title: "مرور نهایی", text: "جمع‌بندی جمله‌ها و ساختارها", icon: GraduationCap, tone: "workspace-amber" },
    { to: "/reverse-translation", title: "ترجمه معکوس", text: "تمرین به ترتیب جلسات کلاس و مرور نهایی", icon: ArrowLeftRight, tone: "workspace-teal" },
    { to: "/dictionary", title: "دیکشنری", text: "واژه‌ها، مثال‌ها و نشان‌شده‌ها", icon: Search, tone: "workspace-sky" },
    { to: "/subtitles", title: "ابزار زیرنویس", text: "تطبیق، ویرایش و ذخیره جدول‌ها", icon: Headphones, tone: "workspace-teal" },
    { to: "/leitner", title: "جعبه لایتنر", text: "فلش‌کارت‌ها و پوشه‌ها", icon: RotateCcw, tone: "workspace-mint" },
  ] as const;
  return <AppShell title="کتابخانه" subtitle="این صفحه فقط میانبر ابزارهای آموزشی است؛ محتوای شخصی و کتابخانه‌های سفارشی فقط در بخش یادداشت‌ها نگهداری و مدیریت می‌شوند." actions={<Button asChild><Link to="/notes"><LibraryBig /> مدیریت یکپارچه یادداشت‌ها</Link></Button>}>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{links.map(({ to, title, text, icon: Icon, tone }) => <Link key={to} to={to} className="workspace-card"><span className={`workspace-icon ${tone}`}><Icon /></span><b className="mt-3 block">{title}</b><span className="mt-1 block text-xs leading-6 text-muted-foreground">{text}</span></Link>)}</div>
  </AppShell>;
}

export function ToolsPage() {
  const { state, ready } = useCourseStore();
  const { state: planState, update: updatePlan } = usePlan();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const estimated = useMemo(() => {
    let bytes = 0; if (!ready) return bytes;
    for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (!key || /token|password|auth|epSyncCfg/i.test(key)) continue; bytes += ((key.length + (localStorage.getItem(key)?.length || 0)) * 2); }
    return bytes;
  }, [state, ready]);
  const exportFull = () => { void downloadBackup().then((count) => setMessage(lastBackupReport?.recordingsError ? `⚠️ پشتیبان با ${count} بخش ساخته شد، اما فایل‌های ضبط‌شده خوانده نشدند و در آن نیستند: ${lastBackupReport.recordingsError}` : lastBackupReport?.missingRecordingKeys.length ? `پشتیبان با ${count} بخش ساخته شد؛ ⚠️ ${lastBackupReport.missingRecordingKeys.length} ضبط که در داده‌ها به آن‌ها ارجاع شده روی این دستگاه وجود نداشت.` : `پشتیبان کامل با ${count} بخش ذخیره‌سازی و ${lastBackupReport?.recordings ?? 0} فایل ضبط‌شده آماده شد.`)).catch((error) => setMessage(`ساخت پشتیبان کامل انجام نشد: ${(error as Error).message}`)); };
  const restore = async (file: File | undefined) => {
    if (!file) return;
    try {
      const result = await restoreBackupText(await file.text());
      if (result === "invalid") setMessage("ساختار فایل پشتیبان معتبر نیست یا با English Passport سازگار نیست.");
      else if (result === "cancelled") setMessage("بازیابی لغو شد؛ اطلاعات فعلی تغییر نکرد.");
      else { setMessage(lastRestoreReport?.recordingsError ? `پشتیبان بازیابی شد، اما ضبط‌ها بازیابی نشدند (ضبط‌های قبلی دست‌نخورده ماندند): ${lastRestoreReport.recordingsError}` : lastRestoreReport?.recordingsSkipped ? `پشتیبان بازیابی شد؛ ${lastRestoreReport.recordingsSkipped} ضبط خراب بود و رد شد.` : "پشتیبان کامل بازیابی شد؛ برنامه برای بارگذاری همه اطلاعات دوباره باز می‌شود."); window.setTimeout(() => window.location.reload(), 700); }
    } catch (error) { setMessage(`بازیابی انجام نشد: ${(error as Error).message}`); }
    finally { if (fileRef.current) fileRef.current.value = ""; }
  };
  const counts = useMemo(() => !ready ? { entries: 0, plan: 0, leitner: 0 } : ({
    entries: localStorage.length,
    plan: (() => { try { const value = JSON.parse(localStorage.getItem("englishPassportProgress.v1") || "null"); return Array.isArray(value?.completed) ? value.completed.length : 0; } catch { return 0; } })(),
    leitner: (() => { try { const value = JSON.parse(localStorage.getItem("englishPassportLeitnerBox_v1") || "[]"); return Array.isArray(value) ? value.length : 0; } catch { return 0; } })(),
  }), [state, ready]);
  const clearAll = async () => {
    if (!window.confirm("واقعاً تمام اطلاعات محلی English Passport، از جمله فایل‌های صوتی ذخیره‌شده، پاک شوند؟ این کار قابل بازگشت نیست. ابتدا بکاپ کامل بگیر.")) return;
    localStorage.clear();
    try { await clearRecordings(); } catch { /* continue clearing local text state */ }
    try { indexedDB.deleteDatabase("EnglishPassportGrammarDB"); } catch { /* ignore */ }
    window.location.reload();
  };
  return <AppShell title="ابزارها و مدیریت اطلاعات" subtitle="یک پشتیبان کامل برای تمام فضای کاری، همراه با فایل‌های ضبط‌شده و اطلاعات کتابخانه‌ها">
    <div className="grid gap-4 sm:grid-cols-2">
      <section className={`${card} sm:col-span-2`}><AudioLines className="text-primary" /><h2 className="mt-3 font-extrabold">آزمایشگاه روانی گفتار</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">جمله‌ها را به قطعه‌های کوتاه تقسیم کن، به‌تدریج آن‌ها را به هم وصل کن، با سرعت کنترل‌شده گوش بده و صدای خودت را برای مقایسه ذخیره کن.</p><Button className="mt-4" asChild><Link to="/speaking-studio">باز کردن آزمایشگاه گفتار <AudioLines /></Link></Button></section>
      <section className={`${card} sm:col-span-2 ring-1 ring-primary/30`}><Flame className="text-amber-500" /><h2 className="mt-3 font-extrabold">مرور روزانه ۱۰ دقیقه‌ای</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">هر روز یک جلسه‌ی کوتاه و آماده: کارت‌های لایتنر، دیکته، جمله‌سازی، جای‌خالی و یک تمرین گفتاری، با شمارنده‌ی روزهای پشت‌سرهم. فقط «شروع» را بزن.</p><Button className="mt-4" asChild><Link to="/daily-review"><Flame /> شروع جلسه امروز</Link></Button></section>
      <section className={`${card} sm:col-span-2`}><Headphones className="text-primary" /><h2 className="mt-3 font-extrabold">آزمایشگاه Listening و Dictation</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">متن‌های جلسات یا متن دلخواه را گوش بده، بدون دیدن متن آنچه شنیدی بنویس، سپس تفاوت واژه‌ها را بررسی کن و خطاهای شنیداری را ثبت کن.</p><Button className="mt-4" asChild><Link to="/dictation-lab">شروع تمرین شنیداری <Headphones /></Link></Button></section>
      <section className={`${card} sm:col-span-2`}><Puzzle className="text-primary" /><h2 className="mt-3 font-extrabold">آزمایشگاه تمرین جمله</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">با جمله‌های همین درس‌ها: جمله‌سازی (کلمه‌های بههم‌ریخته را بچین)، جای‌خالی، و «بگو و بسنج» که حرف‌زدنت را به متن تبدیل می‌کند و دقت واژه‌به‌واژه را نشان می‌دهد. جمله‌های سخت را با یک کلیک به لایتنر بفرست.</p><Button className="mt-4" asChild><Link to="/practice-lab"><Puzzle /> شروع تمرین</Link></Button></section>
      <InstallAppCard className={`${card} sm:col-span-2`} />
      <section className={card}><Download className="text-primary" /><h2 className="mt-3 font-extrabold">پشتیبان کامل برنامه</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">پیشرفت ۷۲۰ روزه، چک‌لیست‌ها، یادداشت‌ها، گرامر، جلسات، دیکشنری، FSRS، لایتنر، زیرنویس‌ها، تنظیمات و فایل‌های ضبط‌شده Speaking را در یک فایل ذخیره می‌کند.</p><Button className="mt-4" onClick={exportFull}><FileJson /> دریافت پشتیبان کامل</Button></section>
      <section className={card}><Upload className="text-success" /><h2 className="mt-3 font-extrabold">بازیابی پشتیبان کامل</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">فایل پشتیبان نسخه ۳ یا خروجی کامل نسخه کلاسیک را انتخاب کن. قبل از جایگزینی اطلاعات، تأیید گرفته می‌شود.</p><input ref={fileRef} hidden type="file" accept=".json,application/json" onChange={(event) => void restore(event.target.files?.[0])} /><Button className="mt-4" variant="success" onClick={() => fileRef.current?.click()}><Upload /> انتخاب فایل پشتیبان</Button></section>
      <section className={card}><CircleHelp className="text-primary" /><h2 className="mt-3 font-extrabold">وضعیت اطلاعات</h2><dl className="mt-3 space-y-2 text-sm"><div className="flex justify-between"><dt>حجم تقریبی ذخیره محلی</dt><dd>{Math.ceil(estimated / 1024)} KB</dd></div><div className="flex justify-between"><dt>کلیدهای ذخیره‌سازی</dt><dd>{counts.entries}</dd></div><div className="flex justify-between"><dt>جلسات دوره کامل‌شده</dt><dd>{state.completedLessons.length} از ۴۶</dd></div><div className="flex justify-between"><dt>روزهای نقشه راه کامل‌شده</dt><dd>{planState.completed.length} از ۷۲۰</dd></div><div className="flex justify-between"><dt>کارت‌های لایتنر</dt><dd>{counts.leitner}</dd></div><div className="flex justify-between"><dt>یادداشت و گرامر</dt><dd>{state.notes.length + state.grammar.length}</dd></div></dl></section>
      <ClassicPreviewSection className={`${card} sm:col-span-2`} />
      <section className={card}><RotateCcw className="text-destructive" /><h2 className="mt-3 font-extrabold">بازنشانی پیشرفت</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">می‌توانی پیشرفت کلاس و مرور را بدون حذف محتوای جلسات، کتابخانه گرامر و یادداشت‌ها بازنشانی کنی؛ یا فقط پیشرفت نقشه راه ۷۲۰ روزه را پاک کنی.</p><div className="mt-4 flex flex-wrap gap-2"><Button variant="destructive" onClick={() => { if (window.confirm("تمام پیشرفت کلاس، Quiz، Recall، FSRS، علاقه‌مندی‌ها و آمار فعالیت پاک شود؟ محتوای جلسات و کتابخانه‌ها حفظ می‌شوند. ابتدا بکاپ بگیر.")) { writeRawAppState(defaultAppState()); setMessage("پیشرفت کلاس و مرور بازنشانی شد؛ محتوا و کتابخانه‌ها حفظ شدند."); } }}>بازنشانی پیشرفت کلاس</Button><Button variant="destructive" onClick={() => { if (window.confirm("تمام روزهای تکمیل‌شده، شاخص‌ها، چک‌لیست‌ها و یادداشت‌های روزانه نقشه راه ۷۲۰ روزه پاک شوند؟")) { updatePlan(() => freshPlan()); setMessage("پیشرفت نقشه راه بازنشانی شد."); } }}>بازنشانی نقشه راه</Button></div><Button className="mt-3" variant="destructive" onClick={() => void clearAll()}><Trash2 /> پاک‌کردن تمام اطلاعات محلی</Button></section>
    </div>
    {message ? <p role="status" className="mt-4 rounded-xl bg-primary/5 p-3 text-sm font-semibold">{message}</p> : null}
  </AppShell>;
}
