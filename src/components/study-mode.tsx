import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Brain, Check, ChevronDown, Dices, Hash, PencilLine, Plus, Star, Trash2, Volume2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  formatDueTime, isFavorite, masteryLabel, recallAccuracy, recordQuizAnswer, recordRecall, recordSeen,
  reviewStateKind, setSetting, toggleFavorite, useAppState, getStoredReviewOf,
} from "@/lib/app-state";
import {
  editKey, readCardEdits, readPositions, saveSessionPosition, writeCardEdits, type CardEdit, type VocabRow,
} from "@/lib/card-tools";
import type { LessonItem, LessonSection } from "@/lib/course-data";
import { getCardKey, getLegacySchedule, getReviewCard, rateLegacyCard } from "@/lib/legacy-fsrs";
import { speakEnglish, stopSpeech } from "@/lib/speech";
import { buildStructure, extractVocab, pickExample } from "@/lib/teacher-analysis";
import { addToLeitner, isInLeitner, leitnerFolderNames } from "@/lib/leitner-store";

export type StudySource = {
  sid: string; title: string; topic: string; subtitleFa: string; proverbEn: string; proverbFa: string; overview: string;
  sections: LessonSection[]; baseSections: LessonSection[];
  switcher?: Array<{ id: number; legacyId: number; label: string; done: boolean }>;
};

const card = "glass-panel p-4 sm:p-5";
const shuffle = <T,>(list: T[]): T[] => { const copy = [...list]; for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j]!, copy[i]!]; } return copy; };
const normalizeRecall = (value: string) => value.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
const isAvailable = (kind: string) => kind === "new" || kind === "learning-due" || kind === "review-due";

type Effective = { item: LessonItem; vocab: VocabRow[]; grammar: string; structure: string; example: { en: string; reply?: string; fa: string } | null; edited: boolean };

export function StudyMode({ source }: { source: StudySource }) {
  const { sid, sections, baseSections } = source;
  const appState = useAppState();
  const [ci, setCi] = useState(0);
  const [ii, setIi] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [mode, setMode] = useState<"flash" | "quiz">("flash");
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [navQuery, setNavQuery] = useState("");
  const [jumpOpen, setJumpOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [edits, setEdits] = useState(readCardEdits);
  const [resumeNote, setResumeNote] = useState<{ ci: number; ii: number } | null>(null);
  const [message, setMessage] = useState("");
  const lastRate = useRef({ key: "", at: 0 });
  const recallMode = !!appState.settings.recallMode;

  // Resume from the last reading position (classic "ادامه از کارت …").
  useEffect(() => {
    setCi(0); setIi(0); setFlipped(false); setMode("flash"); setResumeNote(null); setMessage("");
    const saved = readPositions().s[sid];
    if (saved && (saved.ci > 0 || saved.ii > 0) && sections[saved.ci]?.items[saved.ii]) {
      setCi(saved.ci); setIi(saved.ii); setResumeNote({ ci: saved.ci, ii: saved.ii });
    }
    return () => stopSpeech();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid]);
  useEffect(() => { saveSessionPosition(sid, ci, ii); }, [sid, ci, ii]);

  const section = sections[ci] ?? sections[0]!;
  const baseSection = baseSections[ci] ?? section;
  const keyFor = (c: number, i: number) => getCardKey(sid, (baseSections[c] ?? sections[c])!.name, i);
  const key = keyFor(ci, ii);

  const effective = useMemo<Effective | null>(() => {
    const raw = section?.items[ii];
    if (!raw) return null;
    const edit: CardEdit | undefined = edits[editKey(sid, ci, ii)];
    const baseItem = baseSection?.items[ii];
    const valid = !!edit && !!baseItem && String(baseItem.en || "").trim() === edit.o;
    const item: LessonItem = { ...raw };
    if (valid && edit) for (const field of ["en", "fa", "reply", "note"] as const) { const value = edit.f[field]; if (value !== undefined) { if (value === "" && (field === "reply" || field === "note")) delete item[field]; else item[field] = value; } }
    const generatedVocab = (): VocabRow[] => (extractVocab(item.en + (item.reply ? ` ${item.reply}` : "")) as Array<Partial<VocabRow> & { word: string }>).map((v) => ({ word: v.word, pron: v.pron ?? "", fa: v.fa ?? "", syn: v.syn ?? "-", ant: v.ant ?? "-" }));
    const x = valid && edit?.x ? (edit.x.en ? { en: edit.x.en, reply: edit.x.reply || "", fa: edit.x.fa || "" } : null) : (() => { const p = pickExample(section, ii) as LessonItem | null; return p ? { en: p.en, ...(p.reply ? { reply: p.reply } : {}), fa: p.fa } : null; })();
    return { item, vocab: valid && edit?.v ? edit.v : generatedVocab(), grammar: valid && edit?.g != null ? edit.g : (section.grammar || ""), structure: valid && edit?.s != null ? edit.s : String(buildStructure(item.en)), example: x, edited: valid };
  }, [section, baseSection, ii, ci, edits, sid]);

  const reviewCard = useMemo(() => getReviewCard(key), [key, appState]);
  const schedule = reviewCard ? getLegacySchedule(reviewCard) : { again: "۱ دقیقه", hard: "۶ دقیقه", good: "۱۰ دقیقه", easy: "۱ روز" };
  const review = getStoredReviewOf(appState, key);
  const favorite = isFavorite(appState, key);
  const total = section.items.length;

  const go = (nextCi: number, nextIi: number) => { stopSpeech(); setCi(nextCi); setIi(nextIi); setFlipped(false); setResumeNote(null); setMessage(""); };
  const goCategory = (index: number) => { go(index, 0); setNavOpen(false); setMode((m) => m); };
  const flip = () => { setFlipped((value) => { if (!value) { recordSeen(key); } return !value; }); };

  const nextAvailable = (): { ci: number; ii: number } | null => {
    for (let c = ci; c < sections.length; c++) {
      const start = c === ci ? ii + 1 : 0;
      for (let i = start; i < sections[c]!.items.length; i++) if (isAvailable(reviewStateKind(appState, keyFor(c, i)))) return { ci: c, ii: i };
    }
    return null;
  };
  const rate = (rating: "again" | "hard" | "good" | "easy") => {
    const now = Date.now(); const marker = `${key}|${rating}`;
    if (lastRate.current.key === marker && now - lastRate.current.at < 700) return;
    lastRate.current = { key: marker, at: now };
    recordSeen(key);
    if (reviewCard) rateLegacyCard(reviewCard, rating);
    const next = nextAvailable();
    if (next) go(next.ci, next.ii);
    else { setFlipped(false); setMessage("همهٔ کارت‌های قابل مرور این جلسه در حال حاضر مرور شدند؛ بقیه بعداً سررسید می‌شوند."); }
  };
  const nextCard = () => {
    if (ii < total - 1) go(ci, ii + 1);
    else if (ci < sections.length - 1) { setMessage("بخش تمام شد ✓ — رفتن به بخش بعد…"); window.setTimeout(() => go(ci + 1, 0), 650); }
    else setMessage("پایان جلسه ✓");
  };

  // Keyboard: S speaks (outside inputs).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.key.toLowerCase() === "s" && effective) speakEnglish(`${effective.item.en} ${effective.item.reply || ""}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [effective]);

  if (!effective || !section) return null;
  const { item } = effective;
  const catSeen = (c: number) => sections[c]!.items.reduce((n, _x, i) => n + (appState.seen[keyFor(c, i)] ? 1 : 0), 0);
  const bigNav = sections.length > 10;
  const filteredSections = sections.map((s, index) => ({ s, index })).filter(({ s }) => !navQuery.trim() || s.name.toLowerCase().includes(navQuery.trim().toLowerCase()));

  return <div className="space-y-4">
    {source.switcher?.length ? <section className={card} aria-label="انتخاب و جابه‌جایی بین درس‌ها">
      <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-extrabold">📚 انتخاب درس</h2><span className="text-xs text-muted-foreground">درس فعلی: {source.sid}</span></div>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="listbox" aria-label="انتخاب درس">{source.switcher.map((entry) => <Link key={entry.id} to="/sessions/$sessionId" params={{ sessionId: String(entry.id) }} role="option" aria-selected={String(entry.legacyId) === source.sid} className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold ring-1 ring-border ${String(entry.legacyId) === source.sid ? "bg-primary text-primary-foreground" : entry.done ? "bg-success-soft text-success" : "bg-glass-strong"}`}>{entry.label}{entry.done ? " ✓" : ""}</Link>)}</div>
    </section> : null}

    <section className={`${card} text-center`} aria-label="ضرب‌المثل درس"><p lang="en" dir="ltr" className="font-display font-bold">Proverb: “{source.proverbEn}”</p><p lang="fa" className="mt-1 text-sm text-muted-foreground">{source.proverbFa}</p></section>

    <section className={card}>
      <button type="button" className="flex w-full items-center justify-between gap-3 text-right" aria-expanded={overviewOpen} onClick={() => setOverviewOpen((v) => !v)}><span className="font-extrabold">📘 توضیح گرامری کامل درس</span><span className="flex items-center gap-1 text-xs text-primary">{overviewOpen ? "بستن" : "باز کردن"}<ChevronDown className={`size-4 transition-transform ${overviewOpen ? "rotate-180" : ""}`} /></span></button>
      {overviewOpen ? <div className="mt-3 whitespace-pre-wrap text-sm leading-8" dir="rtl">{source.overview || "توضیح گرامری برای این جلسه به‌زودی اضافه می‌شود."}</div> : null}
    </section>

    {bigNav ? <section className={card}>
      <button type="button" className="flex w-full items-center justify-between gap-3 text-right" onClick={() => setNavOpen((v) => !v)} aria-expanded={navOpen}><span className="min-w-0"><b className="block truncate">{ci + 1}. {section.name}</b><small className="text-muted-foreground">{sections.length} بخش · {catSeen(ci)}/{total} دیده‌شده</small></span><ChevronDown className={`size-4 shrink-0 transition-transform ${navOpen ? "rotate-180" : ""}`} /></button>
      <div className="mt-2 flex gap-2"><Button size="sm" variant="soft" disabled={ci === 0} onClick={() => goCategory(ci - 1)}><ArrowRight /> بخش قبل</Button><Button size="sm" variant="soft" disabled={ci >= sections.length - 1} onClick={() => goCategory(ci + 1)}>بخش بعد <ArrowLeft /></Button></div>
      {navOpen ? <div className="mt-3"><Input className="bg-glass-strong" value={navQuery} onChange={(e) => setNavQuery(e.target.value)} placeholder="جست‌وجوی بخش…" /><div className="mt-2 max-h-72 space-y-1 overflow-y-auto">{filteredSections.map(({ s, index }) => <button key={`${s.name}-${index}`} type="button" onClick={() => goCategory(index)} className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-right text-sm ${index === ci ? "bg-primary text-primary-foreground" : "bg-foreground/[0.04]"}`}><span className="truncate">{index + 1}. {s.name}</span><span className="shrink-0 text-xs opacity-70">{catSeen(index)}/{s.items.length}</span></button>)}{!filteredSections.length ? <p className="p-3 text-center text-xs text-muted-foreground">بخشی پیدا نشد.</p> : null}</div></div> : null}
    </section> : <nav aria-label="دسته‌های گرامری" className="flex gap-2 overflow-x-auto pb-1">{sections.map((s, index) => <button key={`${s.name}-${index}`} type="button" onClick={() => goCategory(index)} className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold ring-1 ring-border ${index === ci ? "bg-primary text-primary-foreground" : "bg-glass-strong"}`}>{s.name}<span className="mr-1 opacity-70">{catSeen(index)}/{s.items.length}</span></button>)}</nav>}

    {resumeNote ? <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-primary-soft p-3 text-sm" role="status"><span>ادامه از کارت {resumeNote.ii + 1} · {sections[resumeNote.ci]?.name}</span><Button size="sm" variant="glass" onClick={() => go(0, 0)}>از اول</Button></div> : null}

    <div className="flex gap-2"><Button variant={mode === "flash" ? "default" : "glass"} onClick={() => setMode("flash")}>فلش‌کارت</Button><Button variant={mode === "quiz" ? "default" : "glass"} onClick={() => setMode("quiz")}>آزمون این بخش</Button><Button variant="glass" className="mr-auto" onClick={() => setJumpOpen(true)}><Hash /> پرش به کارت / جستجو</Button></div>

    {mode === "quiz" ? <SectionQuiz key={`${sid}-${ci}`} sid={sid} section={section} sections={sections} ci={ci} keyFor={keyFor} hasNext={ci < sections.length - 1} onNext={() => { go(ci + 1, 0); setMode("quiz"); }} /> : <>
      <section className={card}>
        <div className="flex items-center justify-between text-xs text-muted-foreground"><span dir="auto">{section.name}</span><span>{ii + 1} / {total}</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-foreground/10"><div className="h-full bg-primary transition-all" style={{ width: `${Math.round(((ii + 1) / total) * 100)}%` }} /></div>

        {recallMode ? <RecallPanel key={key} item={item} index={ii} total={total} recallKey={key} onDone={(remembered) => {
          recordRecall(key, remembered); recordSeen(key); if (reviewCard) rateLegacyCard(reviewCard, remembered ? "good" : "again");
          if (ii < total - 1) go(ci, ii + 1); else if (ci < sections.length - 1) go(ci + 1, 0); else setMessage(remembered ? "✓ درست بود؛ این آخرین جمله بود." : "✓ ثبت شد؛ این آخرین جمله بود. پاسخ را می‌توانی بررسی کنی.");
        }} /> : <div role="button" tabIndex={0} aria-pressed={flipped} aria-label={flipped ? "بازگشت به جمله" : "نمایش ترجمه"} onClick={flip} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } }} className="relative mt-3 min-h-64 cursor-pointer rounded-2xl bg-glass-strong p-5 ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <div className="flex items-center justify-between"><span className="font-display text-xs font-bold text-muted-foreground">{String(ii + 1).padStart(2, "0")}</span>
            <span className="flex items-center gap-2">{effective.edited ? <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-bold text-primary">✎ ویرایش‌شده</span> : null}<InLeitnerButton item={item} sid={sid} section={section.name} index={ii} /><Button type="button" size="icon" variant="glass" aria-label="پخش تلفظ جمله انگلیسی" title="پخش تلفظ (کلید S)" onClick={(e) => { e.stopPropagation(); speakEnglish(`${item.en} ${item.reply || ""}`); }}><Volume2 /></Button></span></div>
          {!flipped ? <div className="mt-6 text-center"><p dir="ltr" lang="en" className="font-display text-2xl font-black leading-[1.9]">{item.en}</p>{item.reply ? <p dir="ltr" lang="en" className="mt-2 text-lg text-muted-foreground">— {item.reply}</p> : null}<p className="mt-6 text-xs text-muted-foreground">{recallMode ? "اول ترجمه را در ذهنت بساز؛ سپس کارت را برگردان" : "برای دیدن ترجمه ضربه بزن"}</p></div>
            : <CardBack item={item} effective={effective} />}
        </div>}

        {!recallMode ? <div className="mt-3 grid grid-cols-2 gap-2"><Button variant="soft" disabled={ii === 0} onClick={() => go(ci, ii - 1)}><ArrowRight /> قبلی</Button><Button onClick={nextCard}>{ii === total - 1 ? "پایان بخش ✓" : "بعدی"} {ii === total - 1 ? null : <ArrowLeft />}</Button></div> : null}
        {message ? <p className="mt-3 rounded-xl bg-success-soft p-3 text-center text-sm font-bold text-success" role="status">{message}</p> : null}

        {!recallMode && flipped ? <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" id="ratingRow">
          <Button variant="destructive" onClick={() => rate("again")}>دوباره <small className="block opacity-80">{schedule.again}</small></Button>
          <Button variant="soft" onClick={() => rate("hard")}>سخت <small className="block opacity-80">{schedule.hard}</small></Button>
          <Button onClick={() => rate("good")}>خوب <small className="block opacity-80">{schedule.good}</small></Button>
          <Button variant="success" onClick={() => rate("easy")}>آسان <small className="block opacity-80">{schedule.easy}</small></Button>
        </div> : null}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" variant={recallMode ? "default" : "glass"} aria-pressed={recallMode} onClick={() => { setSetting("recallMode", !recallMode); setFlipped(false); }}><Brain /> حالت یادآوری: {recallMode ? "روشن" : "خاموش"}</Button>
          <Button size="sm" variant={favorite ? "default" : "glass"} aria-pressed={favorite} onClick={() => toggleFavorite(key)}><Star className={favorite ? "fill-current" : ""} /> {favorite ? "نشان‌شده" : "نشان‌کردن"}</Button>
          <Button size="sm" variant="glass" onClick={() => setEditOpen(true)}><PencilLine /> ویرایش کارت</Button>
          <span className="rounded-full bg-foreground/5 px-3 py-1 text-xs font-bold">{masteryLabel(review)}</span>
          <span className="rounded-full bg-foreground/5 px-3 py-1 text-xs">{review.due ? `مرور: ${formatDueTime(review.due)}` : "بدون زمان‌بندی"}</span>
        </div>
      </section>
    </>}

    <JumpDialog open={jumpOpen} onOpenChange={setJumpOpen} sid={sid} sections={sections} ci={ci} ii={ii} edits={edits} keyFor={keyFor} seen={appState.seen} onGo={(c, i) => { go(c, i); setMode("flash"); setJumpOpen(false); }} />
    <CardEditorDialog open={editOpen} onOpenChange={setEditOpen} sid={sid} ci={ci} ii={ii} section={section} baseItem={baseSection?.items[ii] ?? item} effective={effective} existing={edits[editKey(sid, ci, ii)]} onSaved={(next) => { setEdits(next); setMessage("ویرایش ذخیره شد"); }} />
  </div>;
}

function CardBack({ item, effective }: { item: LessonItem; effective: Effective }) {
  const head = (en: string, fa: string) => <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-primary"><span dir="ltr">{en}</span><span>{fa}</span></div>;
  return <div className="mt-4 space-y-4 text-right" lang="fa">
    <div>{head("TRANSLATION", "۲. ترجمه‌ی فارسی")}<p className="text-xl font-extrabold leading-9">{item.fa}</p>{item.note ? <p className="mt-2 rounded-lg bg-foreground/[0.04] p-2 text-sm leading-7 text-muted-foreground">{item.note}</p> : null}</div>
    <div>{head("VOCABULARY", "۳، ۴ و ۶. لغات مهم، تلفظ، مترادف/متضاد")}{effective.vocab.length ? <div className="space-y-2">{effective.vocab.map((v) => <div key={v.word} className="flex gap-3 rounded-lg bg-foreground/[0.04] p-2"><div className="flex-1"><div className="flex items-center gap-1"><b dir="ltr" lang="en" className="font-display">{v.word}</b><button type="button" aria-label="پخش تلفظ" className="rounded p-1 text-primary" onClick={(e) => { e.stopPropagation(); speakEnglish(v.word); }}><Volume2 className="size-3.5" /></button></div><p className="text-xs text-muted-foreground">تلفظ: {v.pron}</p></div><div className="flex-1 text-sm"><p>{v.fa}</p>{(v.syn && v.syn !== "-") || (v.ant && v.ant !== "-") ? <p className="mt-1 text-xs text-muted-foreground">{v.syn && v.syn !== "-" ? <>مترادف: <b dir="ltr">{v.syn}</b> </> : null}{v.ant && v.ant !== "-" ? <>· متضاد: <b dir="ltr">{v.ant}</b></> : null}</p> : null}</div></div>)}</div> : <p className="text-sm text-muted-foreground">این جمله عبارت ثابت مکالمه‌ای است و لغت تخصصی جدیدی ندارد.</p>}</div>
    <div>{head("GRAMMAR", "۵. نکته‌ی گرامری")}<p className="whitespace-pre-wrap rounded-lg bg-foreground/[0.04] p-3 text-sm leading-7">{effective.grammar}</p></div>
    <div>{head("STRUCTURE", "۷. ساختار جمله")}<p className="whitespace-pre-wrap rounded-lg bg-foreground/[0.04] p-3 text-sm leading-7">{effective.structure}</p></div>
    {effective.example ? <div>{head("EXAMPLE", "۸. مثال مکمل برای تثبیت")}<div className="rounded-lg bg-foreground/[0.04] p-3"><p dir="ltr" lang="en" className="text-left font-semibold">{effective.example.en}{effective.example.reply ? ` — ${effective.example.reply}` : ""}</p><p className="mt-1 text-sm">{effective.example.fa}</p></div></div> : null}
  </div>;
}

function RecallPanel({ item, index, total, recallKey, onDone }: { item: LessonItem; index: number; total: number; recallKey: string; onDone: (remembered: boolean) => void }) {
  const appState = useAppState();
  const [typed, setTyped] = useState("");
  const [shown, setShown] = useState(false);
  const accuracy = recallAccuracy(appState, recallKey);
  const submit = () => { const text = typed.trim(); if (!text) return; onDone(normalizeRecall(text) === normalizeRecall(item.en)); };
  return <div className="mt-3 rounded-2xl bg-glass-strong p-4 ring-1 ring-border">
    <p className="text-[11px] font-bold text-primary">RECALL / PRODUCTION · {String(index + 1).padStart(2, "0")}</p>
    <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">جمله {index + 1} از {total}</p>
    <p lang="fa" className="mt-4 text-xl font-extrabold leading-9">{item.fa}</p>
    <p className="mt-2 text-xs leading-6 text-muted-foreground">ترجمه فارسی را بخوان و جمله انگلیسی را از حفظ بنویس. تا وقتی خودت «نمایش پاسخ» را نزده‌ای، جمله انگلیسی نمایش داده نمی‌شود.</p>
    <Input autoFocus dir="ltr" className="mt-3 bg-background text-left" autoComplete="off" spellCheck={false} placeholder="Type the English sentence…" aria-label="جمله انگلیسی را وارد کنید" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }} />
    <div className="mt-3 flex flex-wrap gap-2"><Button onClick={submit}>ثبت و جمله بعدی <ArrowLeft /></Button><Button variant="soft" onClick={() => setShown(true)}>نمایش پاسخ</Button></div>
    {shown ? <div className="mt-3 rounded-xl bg-primary-soft p-3"><b lang="fa">پاسخ درست:</b><p dir="ltr" lang="en" className="mt-1 text-left font-display font-bold">{item.en}</p>{item.reply ? <p lang="fa" className="mt-1 text-sm">پاسخ مکالمه: {item.reply}</p> : null}</div> : null}
    {accuracy === null ? null : <p className="mt-3 text-xs text-muted-foreground">دقت یادآوری قبلی: {accuracy}%</p>}
  </div>;
}

function SectionQuiz({ sid, section, sections, ci, keyFor, hasNext, onNext }: { sid: string; section: LessonSection; sections: LessonSection[]; ci: number; keyFor: (c: number, i: number) => string; hasNext: boolean; onNext: () => void }) {
  void sid;
  const pool = useMemo(() => shuffle(section.items).slice(0, Math.min(10, section.items.length)), [section]);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const q = pool[index];
  const options = useMemo(() => {
    if (!q) return [] as string[];
    const seen = new Set([q.fa]); const wrong: LessonItem[] = [];
    for (const x of shuffle(section.items.filter((i) => i !== q))) if (!seen.has(x.fa)) { seen.add(x.fa); wrong.push(x); }
    let distractors = wrong.slice(0, 3);
    if (distractors.length < 3) {
      const rest = sections.flatMap((s, c) => (c === ci ? [] : s.items));
      for (const x of shuffle(rest)) { if (distractors.length >= 3) break; if (!seen.has(x.fa)) { seen.add(x.fa); distractors = [...distractors, x]; } }
    }
    return shuffle([...distractors.map((d) => d.fa), q.fa]);
  }, [q, section, sections, ci]);
  if (!q) return <section className={card}><p className="text-center text-sm text-muted-foreground">این بخش جمله‌ای برای آزمون ندارد.</p></section>;
  if (index >= pool.length) return <section className={`${card} text-center`}><p lang="fa" className="text-lg font-extrabold">تمام شد! امتیاز نهایی: {score} از {pool.length}</p>{hasNext ? <Button className="mt-4" onClick={onNext}>بخش بعدی و شروع آزمون <ArrowLeft /></Button> : null}</section>;
  const answer = (option: string) => {
    if (picked !== null) return;
    setPicked(option);
    const correct = option === q.fa;
    if (correct) setScore((value) => value + 1);
    const itemIndex = section.items.indexOf(q);
    if (itemIndex !== -1) recordQuizAnswer(keyFor(ci, itemIndex), correct);
  };
  return <section className={card}>
    <div className="flex items-center justify-between text-xs text-muted-foreground" aria-live="polite"><span>{index + 1} / {pool.length}</span><span>امتیاز: {score}</span></div>
    <p className="mt-3 text-sm text-muted-foreground">این جمله به فارسی چه می‌شود؟</p>
    <p dir="ltr" lang="en" className="mt-2 text-left font-display text-xl font-black leading-9">{q.en}{q.reply ? ` — ${q.reply}` : ""}</p>
    <div className="mt-4 grid gap-2">{options.map((option) => { const answered = picked !== null; const correct = option === q.fa; const variant = answered && correct ? "success" : answered && option === picked ? "destructive" : "outline"; return <Button key={option} lang="fa" variant={variant} className="h-auto min-h-12 justify-start whitespace-normal text-right" disabled={answered} onClick={() => answer(option)}>{answered && correct ? "✓ " : answered && option === picked ? "✗ " : ""}{option}</Button>; })}</div>
    {picked !== null ? <Button className="mt-4" variant="soft" onClick={() => { setIndex((v) => v + 1); setPicked(null); }}>سؤال بعدی <ArrowLeft /></Button> : null}
  </section>;
}

function InLeitnerButton({ item, sid, section, index }: { item: LessonItem; sid: string; section: string; index: number }) {
  const [added, setAdded] = useState(() => isInLeitner(item.en));
  const [picker, setPicker] = useState(false);
  const holdTimer = useRef<number | null>(null);
  const held = useRef(false);
  useEffect(() => { setAdded(isInLeitner(item.en)); setPicker(false); }, [item.en]);
  const add = (folder?: string) => { addToLeitner({ en: item.en, fa: item.fa, ...(item.reply ? { reply: item.reply } : {}), ...(item.note ? { note: item.note } : {}) }, { source: `جلسه ${sid} · ${section} · کارت ${index + 1}`, ...(folder ? { folder } : {}) }); setAdded(true); setPicker(false); };
  return <span className="relative" onClick={(e) => e.stopPropagation()}>
    <button type="button" aria-label={added ? "این کارت در جعبه لایتنر است" : "افزودن به جعبه لایتنر (نگه‌داشتن = انتخاب پوشه)"} title="لمس: افزودن به لایتنر · نگه‌داشتن: انتخاب پوشه"
      className={`grid size-9 place-items-center rounded-full border-2 ${added ? "border-success bg-success-soft text-success" : "border-primary text-primary"}`}
      onPointerDown={() => { held.current = false; holdTimer.current = window.setTimeout(() => { held.current = true; setPicker(true); }, 500); }}
      onPointerUp={() => { if (holdTimer.current) window.clearTimeout(holdTimer.current); if (!held.current) add(); }}
      onPointerLeave={() => { if (holdTimer.current) window.clearTimeout(holdTimer.current); }}>
      {added ? <Check className="size-4" /> : <Plus className="size-4" />}</button>
    {picker ? <div className="absolute left-0 top-10 z-20 w-56 rounded-xl bg-background p-2 shadow-lg ring-1 ring-border"><p className="px-2 py-1 text-xs font-bold">انتخاب پوشهٔ لایتنر</p>{leitnerFolderNames().map((name) => <button key={name} type="button" className="block w-full rounded-lg px-3 py-2 text-right text-sm hover:bg-foreground/5" onClick={() => add(name)}>{name}</button>)}<button type="button" className="mt-1 block w-full rounded-lg px-3 py-2 text-right text-xs text-muted-foreground" onClick={() => setPicker(false)}>انصراف</button></div> : null}
  </span>;
}

function JumpDialog({ open, onOpenChange, sid, sections, ci, ii, edits, keyFor, seen, onGo }: { open: boolean; onOpenChange: (v: boolean) => void; sid: string; sections: LessonSection[]; ci: number; ii: number; edits: Record<string, CardEdit>; keyFor: (c: number, i: number) => string; seen: Record<string, boolean>; onGo: (c: number, i: number) => void }) {
  const [group, setGroup] = useState(ci);
  const [query, setQuery] = useState("");
  const [info, setInfo] = useState("");
  useEffect(() => { if (open) { setGroup(ci); setQuery(""); setInfo(""); } }, [open, ci]);
  const list = sections[group]?.items ?? [];
  const lastSeen = list.reduce((last, _x, i) => (seen[keyFor(group, i)] ? i : last), -1);
  const q = query.trim();
  const hits = q && !/^\d+$/.test(q) ? list.map((item, i) => ({ item, i })).filter(({ item }) => `${item.en} ${item.reply || ""} ${item.fa}`.toLowerCase().includes(q.toLowerCase())).slice(0, 40) : [];
  const submit = () => {
    if (/^\d+$/.test(q)) { const n = parseInt(q, 10); if (n >= 1 && n <= list.length) onGo(group, n - 1); else setInfo(`شماره باید بین ۱ تا ${list.length} باشد.`); return; }
    if (hits[0]) onGo(group, hits[0].i);
  };
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>پرش به کارت</DialogTitle></DialogHeader>
    <label className="text-xs font-bold">بخش<select className="mt-1 h-10 w-full rounded-lg border bg-background px-2 text-sm" aria-label="انتخاب بخش" value={group} onChange={(e) => { setGroup(Number(e.target.value)); setQuery(""); setInfo(""); }}>{sections.map((s, i) => <option key={`${s.name}-${i}`} value={i}>{i + 1}. {s.name} ({s.items.length})</option>)}</select></label>
    <div className="flex gap-2"><Input autoFocus dir="auto" inputMode="search" className="bg-glass-strong" placeholder="شمارهٔ کارت یا بخشی از متن" aria-label="شمارهٔ کارت یا جستجو" value={query} onChange={(e) => { setQuery(e.target.value); setInfo(""); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }} /><Button onClick={submit}>برو</Button></div>
    <p className="text-xs text-muted-foreground">{info || `این بخش ${list.length} کارت دارد. شمارهٔ کارت را بنویس یا روی عدد بزن.`}</p>
    {lastSeen >= 0 ? <Button variant="soft" onClick={() => onGo(group, lastSeen)}>⏩ آخرین کارت دیده‌شده (کارت {lastSeen + 1})</Button> : null}
    <div className="flex gap-2"><Button variant="soft" className="flex-1" onClick={() => list.length && onGo(group, Math.floor(Math.random() * list.length))}><Dices /> تصادفی</Button></div>
    {hits.length ? <div className="max-h-52 space-y-1 overflow-y-auto">{hits.map(({ item, i }) => <button key={i} type="button" className="flex w-full gap-2 rounded-lg bg-foreground/[0.04] p-2 text-right text-sm" onClick={() => onGo(group, i)}><b>{i + 1}</b><span className="min-w-0 flex-1 truncate">{item.en} — {item.fa}</span></button>)}</div> : q && !/^\d+$/.test(q) ? <p className="text-xs text-muted-foreground">موردی در این بخش پیدا نشد.</p> : null}
    <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-10">{list.map((_x, i) => { const current = group === ci && i === ii; const wasSeen = !!seen[keyFor(group, i)]; const edited = !!edits[editKey(sid, group, i)]; return <button key={i} type="button" aria-label={`کارت ${i + 1}`} onClick={() => onGo(group, i)} className={`h-9 rounded-lg text-xs font-bold ring-1 ring-border ${current ? "bg-primary text-primary-foreground" : wasSeen ? "bg-success-soft text-success" : "bg-foreground/[0.04]"} ${edited ? "outline outline-2 outline-amber-500" : ""}`}>{i + 1}</button>; })}</div>
    <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground"><span>■ کارت فعلی</span><span>■ دیده‌شده</span><span>▢ ویرایش‌شده</span></div>
  </DialogContent></Dialog>;
}

function CardEditorDialog({ open, onOpenChange, sid, ci, ii, section, baseItem, effective, existing, onSaved }: { open: boolean; onOpenChange: (v: boolean) => void; sid: string; ci: number; ii: number; section: LessonSection; baseItem: LessonItem; effective: Effective; existing: CardEdit | undefined; onSaved: (next: Record<string, CardEdit>) => void }) {
  const [form, setForm] = useState({ en: "", reply: "", fa: "", note: "", g: "", s: "", xen: "", xreply: "", xfa: "" });
  const [vocab, setVocab] = useState<VocabRow[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    setError("");
    setForm({ en: effective.item.en, reply: effective.item.reply || "", fa: effective.item.fa, note: effective.item.note || "", g: effective.grammar, s: effective.structure, xen: effective.example?.en || "", xreply: effective.example?.reply || "", xfa: effective.example?.fa || "" });
    setVocab(effective.vocab.map((v) => ({ ...v, syn: v.syn === "-" ? "" : v.syn, ant: v.ant === "-" ? "" : v.ant })));
  }, [open, effective]);
  const set = (name: keyof typeof form, value: string) => setForm((current) => ({ ...current, [name]: value }));
  const save = () => {
    const nv = { en: form.en.trim(), fa: form.fa.trim(), reply: form.reply.trim(), note: form.note.trim() };
    if (!nv.en || !nv.fa) { setError("جملهٔ انگلیسی و ترجمهٔ فارسی نمی‌توانند خالی باشند."); return; }
    const f: CardEdit["f"] = {};
    (["en", "fa", "reply", "note"] as const).forEach((field) => { if (nv[field] !== String(baseItem[field] || "")) f[field] = nv[field]; });
    const edit: CardEdit = { o: String(baseItem.en || "").trim(), f, t: Date.now() };
    const rows = vocab.map((v) => ({ word: v.word.trim(), pron: v.pron.trim(), fa: v.fa.trim(), syn: v.syn.trim() || "-", ant: v.ant.trim() || "-" })).filter((v) => v.word);
    const generated = extractVocab(nv.en + (nv.reply ? ` ${nv.reply}` : "")) as Array<{ word: string; pron: string; fa: string; syn: string; ant: string }>;
    if (JSON.stringify(rows) !== JSON.stringify(generated.map((v) => ({ word: v.word, pron: v.pron, fa: v.fa, syn: v.syn, ant: v.ant })))) edit.v = rows;
    if (form.g.trim() !== (section.grammar || "")) edit.g = form.g.trim();
    if (form.s.trim() !== String(buildStructure(nv.en))) edit.s = form.s.trim();
    const x = { en: form.xen.trim(), reply: form.xreply.trim(), fa: form.xfa.trim() };
    const gx = (pickExample(section, ii) as LessonItem | null) || { en: "", reply: "", fa: "" };
    if (x.en !== (gx.en || "") || x.reply !== (gx.reply || "") || x.fa !== (gx.fa || "")) edit.x = x;
    const changed = Object.keys(f).length || edit.v || edit.g != null || edit.s != null || edit.x;
    const next = { ...readCardEdits() };
    if (changed) next[editKey(sid, ci, ii)] = edit; else delete next[editKey(sid, ci, ii)];
    if (!writeCardEdits(next)) { setError("ذخیره‌سازی ناموفق بود (حافظهٔ مرورگر پر است)."); return; }
    onSaved(next); onOpenChange(false);
  };
  const restore = () => {
    if (!window.confirm("همهٔ ویرایش‌های این کارت پاک شود و کارت به حالت اصلی برگردد؟")) return;
    const next = { ...readCardEdits() }; delete next[editKey(sid, ci, ii)]; writeCardEdits(next); onSaved(next); onOpenChange(false);
  };
  const updateRow = (index: number, field: keyof VocabRow, value: string) => setVocab((rows) => rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent dir="rtl" className="max-h-[92vh] overflow-y-auto"><DialogHeader><DialogTitle>ویرایش کارت</DialogTitle></DialogHeader>
    <fieldset className="space-y-2"><legend className="text-sm font-extrabold">روی کارت (جلو)</legend><label className="block text-xs font-bold">جملهٔ انگلیسی<Textarea dir="ltr" rows={2} className="mt-1 bg-glass-strong text-left" value={form.en} onChange={(e) => set("en", e.target.value)} /></label><label className="block text-xs font-bold">پاسخ انگلیسی (اختیاری)<Textarea dir="ltr" rows={1} className="mt-1 bg-glass-strong text-left" value={form.reply} onChange={(e) => set("reply", e.target.value)} /></label></fieldset>
    <fieldset className="space-y-2"><legend className="text-sm font-extrabold">پشت کارت</legend><label className="block text-xs font-bold">ترجمهٔ فارسی<Textarea rows={2} className="mt-1 bg-glass-strong" value={form.fa} onChange={(e) => set("fa", e.target.value)} /></label><label className="block text-xs font-bold">یادداشت زیر ترجمه (اختیاری)<Textarea rows={2} className="mt-1 bg-glass-strong" value={form.note} onChange={(e) => set("note", e.target.value)} /></label></fieldset>
    <fieldset className="space-y-2"><legend className="text-sm font-extrabold">لغات مهم (لغت، تلفظ، مترادف و متضاد)</legend>{vocab.map((row, index) => <div key={index} className="space-y-1 rounded-xl bg-foreground/[0.04] p-2"><div className="grid grid-cols-2 gap-1"><Input dir="ltr" placeholder="لغت" value={row.word} onChange={(e) => updateRow(index, "word", e.target.value)} /><Input placeholder="تلفظ" value={row.pron} onChange={(e) => updateRow(index, "pron", e.target.value)} /><Input placeholder="معنی" value={row.fa} onChange={(e) => updateRow(index, "fa", e.target.value)} /><Input dir="ltr" placeholder="مترادف" value={row.syn} onChange={(e) => updateRow(index, "syn", e.target.value)} /><Input dir="ltr" placeholder="متضاد" value={row.ant} onChange={(e) => updateRow(index, "ant", e.target.value)} /></div><Button size="sm" variant="destructive" onClick={() => setVocab((rows) => rows.filter((_r, i) => i !== index))}><Trash2 /> حذف این لغت</Button></div>)}<Button size="sm" variant="soft" onClick={() => setVocab((rows) => [...rows, { word: "", pron: "", fa: "", syn: "", ant: "" }])}><Plus /> افزودن لغت</Button></fieldset>
    <fieldset className="space-y-2"><legend className="text-sm font-extrabold">نکتهٔ گرامری و ساختار</legend><Textarea rows={3} className="bg-glass-strong" value={form.g} onChange={(e) => set("g", e.target.value)} aria-label="متن نکته گرامری" /><Textarea rows={2} className="bg-glass-strong" value={form.s} onChange={(e) => set("s", e.target.value)} aria-label="متن ساختار" /></fieldset>
    <fieldset className="space-y-2"><legend className="text-sm font-extrabold">مثال مکمل</legend><Input dir="ltr" placeholder="مثال انگلیسی" value={form.xen} onChange={(e) => set("xen", e.target.value)} /><Input dir="ltr" placeholder="پاسخ مثال (اختیاری)" value={form.xreply} onChange={(e) => set("xreply", e.target.value)} /><Input placeholder="ترجمهٔ مثال" value={form.xfa} onChange={(e) => set("xfa", e.target.value)} /></fieldset>
    {error ? <p className="text-sm font-bold text-destructive" role="alert">{error}</p> : null}
    <div className="flex flex-wrap gap-2"><Button onClick={save}>ذخیره</Button><Button variant="soft" onClick={() => onOpenChange(false)}>انصراف</Button>{existing ? <Button variant="destructive" onClick={restore}>بازگردانی به حالت اصلی</Button> : null}</div>
  </DialogContent></Dialog>;
}
