import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { compareDictation, splitDictationChunks, type DictationComparison } from "@/lib/dictation";
import { loadDictationHistory, removeDictationAttempt, saveDictationHistory, upsertDictationAttempt, type DictationAttempt } from "@/lib/dictation-store";
import { lessons } from "@/lib/course-data";
import { useCourseStore } from "@/lib/course-store";
import { BookOpen, Check, ChevronDown, ExternalLink, Eye, EyeOff, Headphones, History, Pause, Play, RotateCcw, Save, Trash2, Volume2 } from "lucide-react";

type VoiceOption = { name: string; lang: string; voiceURI: string; default: boolean };
const card = "glass-panel min-w-0 p-4 sm:p-5";
const samples = [
  {
    level: "A1–A2",
    title: "Introducing yourself",
    text: "My name is Daniel. I live in a small city. I work as a civil engineer. I enjoy learning new skills. I am learning English for my future career.",
  },
  {
    level: "A2–B1",
    title: "A construction project",
    text: "I work on construction projects. I review technical drawings and prepare progress reports. I also check materials and follow the work on site. Clear communication helps the whole team work safely and efficiently.",
  },
  {
    level: "B1–B2",
    title: "Site coordination",
    text: "Before the site inspection, I check the latest drawings and confirm that the materials match the approved specifications. If I notice a discrepancy, I record it and inform the project manager. We then agree on the corrective action and update the site team.",
  },
];

function createId(): string {
  try { return crypto.randomUUID(); } catch { return `dictation-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; }
}

function ResultWords({ result }: { result: DictationComparison }) {
  return <div className="flex flex-wrap gap-1.5" dir="ltr" aria-label="مقایسه واژه به واژه">
    {result.matches.map((match, index) => {
      if (match.kind === "correct") return <span key={index} className="rounded-md bg-success/15 px-2 py-1 text-sm text-success">{match.actual}</span>;
      if (match.kind === "missing") return <span key={index} className="rounded-md bg-destructive/10 px-2 py-1 text-sm text-destructive line-through" title="در پاسخ جا افتاده است">{match.expected}</span>;
      if (match.kind === "extra") return <span key={index} className="rounded-md bg-amber-500/15 px-2 py-1 text-sm text-amber-700 dark:text-amber-300" title="در متن پاسخ اضافه شده است">+{match.actual}</span>;
      return <span key={index} className="rounded-md bg-amber-500/15 px-2 py-1 text-sm text-amber-700 dark:text-amber-300" title={`پاسخ تو: ${match.actual}`}><s>{match.expected}</s> → {match.actual}</span>;
    })}
  </div>;
}

export function DictationLabPage() {
  const { state, ready } = useCourseStore();
  const [title, setTitle] = useState(samples[0]!.title);
  const [sourceText, setSourceText] = useState(samples[0]!.text);
  const [answerText, setAnswerText] = useState("");
  const [showSource, setShowSource] = useState(false);
  const [rate, setRate] = useState(0.85);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [voiceURI, setVoiceURI] = useState("");
  const [playing, setPlaying] = useState(false);
  const [selectedLine, setSelectedLine] = useState(0);
  const [comparison, setComparison] = useState<DictationComparison | null>(null);
  const [history, setHistory] = useState<DictationAttempt[]>([]);
  const [historyReady, setHistoryReady] = useState(false);
  const [status, setStatus] = useState("");
  const [lessonId, setLessonId] = useState("1");
  const [sectionIndex, setSectionIndex] = useState(0);
  const [sentenceIndex, setSentenceIndex] = useState(0);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    const list = () => {
      const available = window.speechSynthesis?.getVoices?.() || [];
      const english = available.filter((voice) => voice.lang.toLowerCase().startsWith("en"));
      setVoices(english.map((voice) => ({ name: voice.name, lang: voice.lang, voiceURI: voice.voiceURI, default: voice.default })));
    };
    list();
    window.speechSynthesis?.addEventListener?.("voiceschanged", list);
    return () => window.speechSynthesis?.removeEventListener?.("voiceschanged", list);
  }, []);

  useEffect(() => {
    setHistory(loadDictationHistory());
    setHistoryReady(true);
  }, []);

  useEffect(() => () => {
    window.speechSynthesis?.cancel();
    utteranceRef.current = null;
  }, []);

  const selectedLesson = useMemo(() => {
    const base = lessons.find((lesson) => lesson.id === Number(lessonId));
    return base ? state.sessionEdits[String(base.id)] || base : undefined;
  }, [lessonId, state.sessionEdits]);
  const sections = selectedLesson?.sections || [];
  const currentItems = sections[sectionIndex]?.items || [];
  const selectedItem = currentItems[sentenceIndex];
  const chunks = useMemo(() => splitDictationChunks(sourceText), [sourceText]);
  const safeLine = Math.min(selectedLine, Math.max(0, chunks.length - 1));

  const stopPlayback = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    utteranceRef.current = null;
    setPlaying(false);
  }, []);

  const playText = useCallback((text: string) => {
    if (!text.trim()) { setStatus("ابتدا متن تمرین را وارد کن."); return; }
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setStatus("پخش گفتار در این مرورگر پشتیبانی نمی‌شود. می‌توانی از فایل صوتی یا منبع شنیداری خارجی استفاده کنی.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const chosenVoice = voices.find((voice) => voice.voiceURI === voiceURI);
    if (chosenVoice) {
      const voice = window.speechSynthesis.getVoices().find((entry) => entry.voiceURI === chosenVoice.voiceURI);
      if (voice) utterance.voice = voice;
      utterance.lang = chosenVoice.lang;
    } else {
      utterance.lang = "en-US";
    }
    utterance.rate = rate;
    utterance.onstart = () => { setPlaying(true); setStatus("در حال پخش؛ متن را نگاه نکن و آنچه می‌شنوی بنویس."); };
    utterance.onend = () => { setPlaying(false); utteranceRef.current = null; };
    utterance.onerror = () => { setPlaying(false); utteranceRef.current = null; setStatus("پخش صوتی متوقف شد یا در دسترس نبود."); };
    utteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  }, [rate, voiceURI, voices]);

  const selectSample = (sample: (typeof samples)[number]) => {
    stopPlayback();
    setTitle(sample.title);
    setSourceText(sample.text);
    setAnswerText("");
    setComparison(null);
    setShowSource(false);
    setSelectedLine(0);
    setStatus(`تمرین «${sample.title}» آماده شد.`);
  };

  const loadSessionSentence = () => {
    if (!selectedItem) { setStatus("ابتدا یک جمله از جلسه انتخاب کن."); return; }
    stopPlayback();
    setTitle(`جلسه ${selectedLesson?.legacyId ?? lessonId} — ${sections[sectionIndex]?.name || "تمرین جمله"}`);
    setSourceText([selectedItem.en, selectedItem.reply].filter(Boolean).join(" "));
    setAnswerText("");
    setComparison(null);
    setShowSource(false);
    setSelectedLine(0);
    setStatus("جمله از محتوای جلسه بارگذاری شد. متن را مخفی نگه دار و تمرین را شروع کن.");
  };

  const compare = () => {
    if (!sourceText.trim() || !answerText.trim()) { setStatus("متن مرجع و پاسخ شنیداری را کامل کن."); return; }
    const result = compareDictation(sourceText, answerText);
    setComparison(result);
    setShowSource(true);
    setStatus(`مقایسه انجام شد؛ دقت واژه‌ای ${result.accuracy}٪ است. این عدد معیار تمرینی است، نه نمره رسمی زبان.`);
  };

  const saveResult = () => {
    if (!comparison) { setStatus("ابتدا پاسخ را با متن مرجع مقایسه کن."); return; }
    const attempt: DictationAttempt = {
      id: createId(), title: title.trim() || "تمرین شنیداری", sourceText, answerText,
      accuracy: comparison.accuracy, correct: comparison.correct, missing: comparison.missing,
      extra: comparison.extra, substitutions: comparison.substitutions, createdAt: new Date().toISOString(),
    };
    try {
      const next = upsertDictationAttempt(history, attempt);
      saveDictationHistory(next);
      setHistory(next);
      setStatus("نتیجه در تاریخچه ذخیره شد و همراه پشتیبان کامل برنامه منتقل می‌شود.");
    } catch (error) {
      setStatus(`ذخیره نتیجه انجام نشد: ${(error as Error).message || "فضای ذخیره‌سازی در دسترس نیست."}`);
    }
  };

  const deleteHistory = (entry: DictationAttempt) => {
    if (!window.confirm(`تمرین «${entry.title}» از تاریخچه حذف شود؟`)) return;
    const next = removeDictationAttempt(history, entry.id);
    try { saveDictationHistory(next); setHistory(next); setStatus("تمرین از تاریخچه حذف شد."); }
    catch (error) { setStatus(`حذف انجام نشد: ${(error as Error).message || "خطای ذخیره‌سازی"}`); }
  };

  const replayHistory = (entry: DictationAttempt) => {
    stopPlayback(); setTitle(entry.title); setSourceText(entry.sourceText); setAnswerText(entry.answerText);
    setComparison(compareDictation(entry.sourceText, entry.answerText)); setShowSource(true); setStatus("تمرین قبلی برای مرور دوباره بارگذاری شد.");
  };

  return <AppShell title="آزمایشگاه Listening و Dictation" subtitle="شنیدن دقیق، بازیابی از حافظه و مقایسه واژه‌به‌واژه؛ همراه با متن جلسات خودت">
    <div className="mx-auto max-w-3xl space-y-4">
      <section className={`${card} space-y-3`}>
        <div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"><Headphones /></span><div className="min-w-0"><h2 className="font-extrabold">۱. انتخاب متن شنیداری</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">از تمرین‌های آماده شروع کن یا یک جمله از جلسات دوره را انتخاب کن. برای تمرین با صدای واقعی، می‌توانی فایل صوتی را از منبع بیرونی پخش کنی و متن آن را اینجا وارد کنی.</p></div></div>
        <div className="flex flex-wrap gap-2">{samples.map((sample) => <Button key={sample.title} size="sm" variant="soft" onClick={() => selectSample(sample)}>{sample.level} · {sample.title}</Button>)}</div>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]"><label className="text-xs font-bold">استفاده از یک جمله در جلسات<select className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm" value={lessonId} disabled={!ready} onChange={(event) => { setLessonId(event.target.value); setSectionIndex(0); setSentenceIndex(0); }}>{lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>جلسه {lesson.legacyId} — {lesson.topic}</option>)}</select></label><div className="flex items-end"><Button className="w-full" variant="glass" disabled={!ready || !selectedItem} onClick={loadSessionSentence}><BookOpen /> بارگذاری جمله</Button></div></div>
        <div className="grid gap-2 sm:grid-cols-2"><label className="text-xs font-bold">بخش درس<select className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm" value={sectionIndex} onChange={(event) => { setSectionIndex(Number(event.target.value)); setSentenceIndex(0); }}>{sections.map((section, index) => <option key={`${section.name}-${index}`} value={index}>{section.name}</option>)}</select></label><label className="text-xs font-bold">جمله<select className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm" value={sentenceIndex} onChange={(event) => setSentenceIndex(Number(event.target.value))}>{currentItems.map((item, index) => <option key={`${index}-${item.en}`} value={index}>{`جمله ${index + 1}`}</option>)}</select></label></div>
        <label className="block text-xs font-bold">عنوان تمرین<Input className="mt-1 bg-glass-strong" value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <details className="rounded-xl border border-border bg-foreground/[0.025] p-3">
          <summary className="cursor-pointer text-sm font-bold">ویرایش یا جایگزینی متن مرجع</summary>
          <label className="mt-3 block text-xs font-bold">متن انگلیسی مرجع<Textarea dir="ltr" className="mt-1 min-h-28 bg-glass-strong text-left" value={sourceText} onChange={(event) => { setSourceText(event.target.value); setComparison(null); setSelectedLine(0); }} placeholder="Paste or type an English listening script…" /></label>
          <p className="mt-2 text-[11px] leading-5 text-muted-foreground">می‌توانی چند جمله را با Enter از هم جدا کنی؛ هر پاراگراف یک بخش شنیداری خواهد بود. متن مرجع فقط در همین دستگاه و در تاریخچه‌ای که ذخیره می‌کنی نگهداری می‌شود.</p>
        </details>
      </section>

      <section className={`${card} space-y-3`}>
        <div className="flex items-center justify-between gap-2"><h2 className="font-extrabold">۲. گوش بده، سپس بنویس</h2><span className="rounded-full bg-primary-soft px-2.5 py-1 text-xs font-bold text-primary">{chunks.length} بخش شنیداری</span></div>
        <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-bold">سرعت پخش: {rate.toFixed(2)}×<input className="mt-3 w-full accent-primary" type="range" min="0.65" max="1.15" step="0.05" value={rate} onChange={(event) => setRate(Number(event.target.value))} /></label><label className="text-xs font-bold">صدای انگلیسی<select className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm" value={voiceURI} onChange={(event) => setVoiceURI(event.target.value)}><option value="">صدای پیش‌فرض دستگاه</option>{voices.map((voice) => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} ({voice.lang})</option>)}</select></label></div>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]"><label className="text-xs font-bold">پخش یک بخش<select className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm" value={safeLine} onChange={(event) => setSelectedLine(Number(event.target.value))}>{chunks.map((chunk, index) => <option key={`${index}-${chunk}`} value={index}>بخش {index + 1} — {chunk.slice(0, 64)}</option>)}</select></label><div className="flex items-end"><Button className="w-full" disabled={!chunks.length} onClick={() => playText(chunks[safeLine] || "")}><Volume2 /> پخش بخش</Button></div><div className="flex items-end gap-2"><Button variant="soft" disabled={!sourceText.trim()} onClick={() => playText(sourceText)}><Play /> پخش همه</Button><Button variant="glass" disabled={!playing} onClick={stopPlayback}><Pause /> توقف</Button></div></div>
        <div className="flex flex-wrap items-center justify-between gap-2"><Button size="sm" variant="ghost" onClick={() => { setShowSource((value) => !value); setStatus(showSource ? "متن مرجع مخفی شد." : "متن مرجع نمایش داده شد."); }}><ChevronDown className="size-4" /> {showSource ? <><EyeOff /> مخفی کردن متن</> : <><Eye /> نمایش متن مرجع</>}</Button><small className="text-muted-foreground">در تمرین واقعی، ابتدا بدون نگاه‌کردن به متن گوش بده.</small></div>
        {showSource ? <div dir="ltr" className="rounded-xl bg-foreground/[0.04] p-3 text-left text-sm leading-7">{sourceText}</div> : null}
        <label className="block text-xs font-bold">چیزی که شنیدی بنویس<Textarea dir="ltr" className="mt-1 min-h-32 bg-glass-strong text-left" value={answerText} onChange={(event) => { setAnswerText(event.target.value); setComparison(null); }} placeholder="Type what you hear…" /></label>
        <div className="flex flex-wrap gap-2"><Button disabled={!sourceText.trim() || !answerText.trim()} onClick={compare}><Check /> مقایسه با متن مرجع</Button><Button variant="glass" onClick={() => { setAnswerText(""); setComparison(null); setShowSource(false); setStatus("پاسخ پاک شد؛ دوباره گوش بده و از نو بنویس."); }}><RotateCcw /> تلاش دوباره</Button></div>
      </section>

      {comparison ? <section className={`${card} space-y-3`}>
        <div className="flex items-center justify-between gap-2"><h2 className="font-extrabold">۳. نتیجه و بازخورد</h2><span className="rounded-full bg-primary-soft px-3 py-1 text-sm font-black text-primary">{comparison.accuracy}٪ دقت واژه‌ای</span></div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><div className="rounded-xl bg-success/10 p-3 text-center"><b className="block text-xl text-success">{comparison.correct}</b><small>درست</small></div><div className="rounded-xl bg-destructive/10 p-3 text-center"><b className="block text-xl text-destructive">{comparison.missing}</b><small>جاافتاده</small></div><div className="rounded-xl bg-amber-500/10 p-3 text-center"><b className="block text-xl text-amber-700 dark:text-amber-300">{comparison.substitutions}</b><small>جایگزین‌شده</small></div><div className="rounded-xl bg-amber-500/10 p-3 text-center"><b className="block text-xl text-amber-700 dark:text-amber-300">{comparison.extra}</b><small>اضافه</small></div></div>
        <div><p className="mb-2 text-xs font-bold">مقایسه واژه‌به‌واژه</p><ResultWords result={comparison} /><div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground"><span>سبز: درست</span><span>قرمز: جاافتاده</span><span>زرد: اشتباه یا اضافه</span></div></div>
        <div className="flex flex-wrap gap-2"><Button onClick={saveResult}><Save /> ذخیره نتیجه در تاریخچه</Button><Button variant="glass" onClick={() => playText(sourceText)}><Volume2 /> گوش دادن همراه متن</Button></div>
        <p className="text-[11px] leading-6 text-muted-foreground">امتیاز فقط بر اساس شباهت واژه‌ها محاسبه می‌شود؛ تفاوت لهجه، تلفظ، درک معنا یا مهارت شنیداری واقعی را اندازه‌گیری نمی‌کند.</p>
      </section> : null}

      {historyReady ? <section className={`${card} space-y-3`}>
        <div className="flex items-center gap-2"><History className="size-5 text-primary" /><h2 className="font-extrabold">تاریخچه تمرین‌ها</h2><span className="mr-auto rounded-full bg-foreground/[0.05] px-2 py-1 text-xs">{history.length}</span></div>
        {!history.length ? <p className="text-sm text-muted-foreground">پس از مقایسه، نتیجه را ذخیره کن تا بتوانی پیشرفت خودت را مرور کنی.</p> : <div className="space-y-2">{history.slice(0, 20).map((entry) => <article key={entry.id} className="rounded-xl bg-foreground/[0.04] p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><b className="block break-words text-sm">{entry.title}</b><small className="text-muted-foreground">{new Date(entry.createdAt).toLocaleString("fa-IR")} · {entry.accuracy}٪</small></div><div className="flex shrink-0 gap-1"><Button size="icon" variant="ghost" aria-label="بازکردن تمرین" onClick={() => replayHistory(entry)}><RotateCcw /></Button><Button size="icon" variant="ghost" aria-label="حذف تمرین" onClick={() => deleteHistory(entry)}><Trash2 className="text-destructive" /></Button></div></div><p dir="ltr" className="mt-2 line-clamp-2 text-left text-xs leading-6 text-muted-foreground">{entry.sourceText}</p></article>)}</div>}
      </section> : null}

      <section className={`${card} space-y-2`}><h2 className="font-extrabold">تمرین شنیداری با منابع واقعی</h2><p className="text-xs leading-6 text-muted-foreground">صدای داخلی ابزار از موتور گفتار دستگاه استفاده می‌کند و جایگزین صدای طبیعی گویندگان نیست. برای شنیدن لهجه‌ها و مکالمهٔ واقعی، از منابع سطح‌بندی‌شده استفاده کن.</p><div className="flex flex-wrap gap-3 text-sm"><a className="inline-flex items-center gap-1 text-primary underline" href="https://learnenglish.britishcouncil.org/free-resources/listening" target="_blank" rel="noreferrer">British Council Listening <ExternalLink className="size-3" /></a><a className="inline-flex items-center gap-1 text-primary underline" href="https://www.cambridgeenglish.org/learning-english/activities-for-learners/" target="_blank" rel="noreferrer">Cambridge English Activities <ExternalLink className="size-3" /></a></div></section>
      {status ? <p role="status" className="rounded-xl bg-primary/5 p-3 text-sm leading-6">{status}</p> : null}
    </div>
  </AppShell>;
}
