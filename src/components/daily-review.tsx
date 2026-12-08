import { Link } from "@tanstack/react-router";
import { CircleCheck, Eye, Flame, Play, SkipForward, Snail, Timer, Volume2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { AppShell } from "@/components/app-shell";
import { BuilderCard, ClozeCard, SAMPLE, SpeakCard, WordDiff, type Finish } from "@/components/practice-lab";
import { Button } from "@/components/ui/button";
import { buildTranscriptItems } from "@/lib/day-audio-transcript";
import { DAILY_REVIEW_KEY, TASK_LABELS, addSession, buildDailyPlan, currentStreak, dateKey, parseHistory, rateLeitnerCard, type DailyHistory, type Rating, type Task } from "@/lib/daily-session";
import { compareDictation, type DictationComparison } from "@/lib/dictation";
import { readLeitnerCards, readLeitnerSettings, writeLeitner, type LeitnerCard } from "@/lib/leitner-store";
import { usePlan } from "@/lib/plan-store";
import { seededRng, usableSentences } from "@/lib/practice-engine";
import { speak, speechSupported, stopSpeech } from "@/lib/speech";
import { recognitionSupported } from "@/lib/speech-recognition";

const card = "glass-panel min-w-0 p-4 sm:p-5";
/** The Leitner page keeps today's review count here; the session updates it so the daily review limit stays honest. */
const LEITNER_DAILY_KEY = "englishPassportLeitnerDailyReviews_v1";
const TARGET_SECONDS = 10 * 60;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const faDigits = (value: number | string) => String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]!);

function readLeitnerDailyCount(): number {
  try { const value = JSON.parse(localStorage.getItem(LEITNER_DAILY_KEY) || "{}") as { date?: string; count?: number }; return value.date === dateKey(new Date()) ? Number(value.count) || 0 : 0; } catch { return 0; }
}
function bumpLeitnerDailyCount() {
  try { localStorage.setItem(LEITNER_DAILY_KEY, JSON.stringify({ date: dateKey(new Date()), count: readLeitnerDailyCount() + 1 })); } catch { /* storage full */ }
}

function CardTask({ task, onDone }: { task: Extract<Task, { kind: "card" }>; onDone: (firstTry: boolean) => void }) {
  const [flipped, setFlipped] = useState(false);
  const [rated, setRated] = useState(false);
  const full = useMemo(() => readLeitnerCards().find((item) => item.id === task.card.id) ?? (task.card as LeitnerCard), [task.card]);
  const rate = (rating: Rating) => {
    if (rated) return;
    const intervals = readLeitnerSettings().intervals;
    writeLeitner(readLeitnerCards().map((item) => (item.id === task.card.id ? rateLeitnerCard(item, rating, intervals) : item)));
    bumpLeitnerDailyCount();
    setRated(true);
    onDone(rating === "good" || rating === "easy");
  };
  return <div className="space-y-4">
    <div className="rounded-2xl bg-foreground/[0.04] p-5 text-center">
      <p dir="ltr" className="break-words text-2xl font-black leading-9">{full.word}</p>
      {speechSupported() ? <Button className="mt-3" size="sm" variant="glass" onClick={() => speak(full.word, "en-US", 0.9)}><Volume2 /> تلفظ</Button> : null}
      {flipped ? <div className="mt-4 space-y-1 border-t pt-4"><p className="text-lg font-bold" dir="auto">{full.meaning || "— (معنی ثبت نشده)"}</p>{full.example ? <p dir="ltr" className="text-sm text-muted-foreground">{full.example}</p> : null}</div> : null}
    </div>
    {!flipped ? <Button className="w-full" size="lg" onClick={() => setFlipped(true)}><Eye /> نمایش معنی</Button> : <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="این کارت چقدر یادت بود؟">
      <Button variant="destructive" onClick={() => rate("again")} disabled={rated}>دوباره</Button>
      <Button variant="glass" onClick={() => rate("hard")} disabled={rated}>سخت</Button>
      <Button variant="soft" onClick={() => rate("good")} disabled={rated}>خوب</Button>
      <Button onClick={() => rate("easy")} disabled={rated}>آسان</Button>
    </div>}
  </div>;
}

function DictationTask({ sentence, onDone }: { sentence: string; onDone: (firstTry: boolean, accuracy: number) => void }) {
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<DictationComparison | null>(null);
  const checks = useRef(0);
  useEffect(() => { if (speechSupported()) speak(sentence, "en-US", 0.9); return () => stopSpeech(); }, [sentence]);
  const check = () => {
    if (!typed.trim() || result) return;
    checks.current += 1;
    const cmp = compareDictation(sentence, typed);
    setResult(cmp);
    onDone(cmp.accuracy >= 85, cmp.accuracy);
  };
  return <div className="space-y-4">
    <p className="text-sm leading-7 text-muted-foreground">جمله را گوش بده و همان‌طور که شنیدی بنویس. هرچند بار که خواستی دوباره پخش کن.</p>
    {speechSupported() ? <div className="flex flex-wrap gap-2"><Button size="sm" variant="soft" onClick={() => speak(sentence, "en-US", 0.92)}><Volume2 /> پخش</Button><Button size="sm" variant="glass" onClick={() => speak(sentence, "en-US", 0.6)}><Snail /> آهسته</Button></div> : <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">این مرورگر خواندن متن را پشتیبانی نمی‌کند؛ جمله‌ی پایین را بخوان و تایپ کن: <b dir="ltr">{sentence}</b></p>}
    <textarea dir="ltr" value={typed} readOnly={Boolean(result)} onChange={(event) => setTyped(event.target.value)} rows={2} placeholder="Type what you hear…" autoCapitalize="off" autoCorrect="off" spellCheck={false}
      className="w-full rounded-xl border bg-background p-3 text-lg leading-8 outline-none focus-visible:ring-2 focus-visible:ring-primary" />
    {!result ? <Button onClick={check} disabled={!typed.trim()}>بررسی</Button> : <div className="space-y-3 rounded-2xl bg-foreground/[0.04] p-3">
      <b className={`text-2xl ${result.accuracy >= 85 ? "text-success" : result.accuracy >= 60 ? "text-amber-600" : "text-destructive"}`}>{result.accuracy}%</b>
      <WordDiff matches={result.matches} />
      <p dir="ltr" className="text-start text-sm font-semibold">{sentence}</p>
    </div>}
  </div>;
}

export function DailyReviewPage() {
  const { state: planState } = usePlan();
  const [phase, setPhase] = useState<"intro" | "running" | "done">("intro");
  const [cards, setCards] = useState<LeitnerCard[]>([]);
  const [remainingLimit, setRemainingLimit] = useState(50);
  const [history, setHistory] = useState<DailyHistory>({});
  const [seed, setSeed] = useState(1);
  const [plan, setPlan] = useState<Task[]>([]);
  const [index, setIndex] = useState(0);
  const [solved, setSolved] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const startedAt = useRef(0);
  const [score, setScore] = useState({ done: 0, firstTry: 0, cards: 0, dictation: [] as number[], skipped: 0 });
  const saved = useRef(false);

  const loadData = () => {
    setCards(readLeitnerCards());
    setRemainingLimit(Math.max(0, readLeitnerSettings().dailyReviewLimit - readLeitnerDailyCount()));
    try { setHistory(parseHistory(localStorage.getItem(DAILY_REVIEW_KEY))); } catch { setHistory({}); }
    setSeed(Date.now() % 100000);
  };
  useEffect(loadData, []);

  const latestDay = useMemo(() => Object.keys(planState.dayContent).filter((key) => /^\d+$/.test(key) && (planState.dayContent[key] ?? "").trim()).sort((a, b) => Number(a) - Number(b)).pop(), [planState.dayContent]);
  const sentences = useMemo(() => {
    const text = latestDay ? planState.dayContent[latestDay] ?? "" : "";
    const fromLesson = usableSentences(buildTranscriptItems(text, "english").items.map((item) => item.text));
    return fromLesson.length >= 4 ? fromLesson : usableSentences(buildTranscriptItems("", "custom", SAMPLE).items.map((item) => item.text));
  }, [latestDay, planState.dayContent]);
  const preview = useMemo(() => buildDailyPlan({ cards, sentences, maxCards: Math.min(8, remainingLimit), rng: seededRng(seed), speak: recognitionSupported() }), [cards, sentences, remainingLimit, seed]);
  const counts = useMemo(() => preview.reduce<Record<string, number>>((acc, task) => ({ ...acc, [task.kind]: (acc[task.kind] ?? 0) + 1 }), {}), [preview]);

  useEffect(() => {
    if (phase !== "running") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  const today = dateKey(new Date());
  const streak = currentStreak(history);
  const elapsed = phase === "intro" ? 0 : Math.max(0, Math.floor((now - startedAt.current) / 1000));
  const task = plan[index];

  const start = () => { stopSpeech(); setPlan(preview); setIndex(0); setSolved(false); setScore({ done: 0, firstTry: 0, cards: 0, dictation: [], skipped: 0 }); saved.current = false; startedAt.current = Date.now(); setNow(Date.now()); setPhase("running"); };
  const finishSession = (finalScore = score) => {
    stopSpeech();
    const seconds = Math.max(1, Math.floor((Date.now() - startedAt.current) / 1000));
    setNow(Date.now()); setPhase("done");
    if (saved.current || finalScore.done === 0) return;
    saved.current = true;
    const next = addSession(history, today, { seconds, tasks: finalScore.done, firstTry: finalScore.firstTry, cards: finalScore.cards });
    setHistory(next);
    try { localStorage.setItem(DAILY_REVIEW_KEY, JSON.stringify(next)); } catch { /* storage full */ }
  };
  const advance = (nextScore = score) => {
    stopSpeech();
    if (index + 1 >= plan.length) { finishSession(nextScore); return; }
    setIndex(index + 1); setSolved(false);
  };
  const completed = (firstTry: boolean, extra?: { accuracy?: number; card?: boolean }) => {
    setSolved(true);
    setScore((s) => ({ ...s, done: s.done + 1, firstTry: s.firstTry + (firstTry ? 1 : 0), cards: s.cards + (extra?.card ? 1 : 0), dictation: extra?.accuracy !== undefined ? [...s.dictation, extra.accuracy] : s.dictation }));
  };
  const skip = () => advance({ ...score, skipped: score.skipped + 1 });
  const finishPractice: Finish = (firstTry) => completed(firstTry);

  const avgDictation = score.dictation.length ? Math.round(score.dictation.reduce((a, b) => a + b, 0) / score.dictation.length) : null;
  const doneToday = history[today]?.sessions ?? 0;
  const minutesEstimate = Math.max(1, Math.round(((counts.card ?? 0) * 0.4) + ((counts.dictation ?? 0) * 1.3) + ((counts.builder ?? 0) * 0.8) + ((counts.cloze ?? 0) * 0.7) + ((counts.speak ?? 0) * 1)));

  return <AppShell title="مرور روزانه ۱۰ دقیقه‌ای" subtitle="لایتنر، دیکته و تمرین جمله در یک جلسه‌ی کوتاه">
    {phase === "intro" ? <div className="grid gap-4">
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3"><Flame className={`size-9 ${streak ? "text-amber-500" : "text-muted-foreground"}`} /><div><b className="text-2xl">{faDigits(streak)} روز</b><p className="text-xs text-muted-foreground">{streak ? "پشت‌سرهم تمرین کرده‌ای" : "امروز را شروع کن تا رشته‌ی روزها شروع شود"}</p></div></div>
          {doneToday ? <span className="flex items-center gap-1.5 rounded-full bg-success/15 px-3 py-1.5 text-sm font-bold text-success"><CircleCheck className="size-4" /> امروز {faDigits(doneToday)} جلسه انجام شد</span> : null}
        </div>
      </section>
      <section className={card}>
        <h2 className="font-extrabold">برنامه‌ی این جلسه</h2>
        {preview.length ? <>
          <ul className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
            {(["card", "dictation", "builder", "cloze", "speak"] as const).filter((kind) => counts[kind]).map((kind) => <li key={kind} className="rounded-xl bg-foreground/[0.04] p-3 text-center"><b className="block text-xl">{faDigits(counts[kind]!)}</b><span className="text-xs text-muted-foreground">{TASK_LABELS[kind]}</span></li>)}
          </ul>
          <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><Timer className="size-4" /> حدود {faDigits(minutesEstimate)} دقیقه · جمله‌ها از {latestDay ? `درس روز ${faDigits(latestDay)}` : "نمونه‌ی آماده"}</p>
          {!counts.card ? <p className="mt-2 text-xs leading-6 text-muted-foreground">کارت آماده‌ی مروری در لایتنر نداری؛ فقط تمرین جمله می‌آید. لغت‌ها را از «جعبه لایتنر» یا دکمه‌ی «افزودن به لایتنر» اضافه کن.</p> : null}
          <Button className="mt-4 w-full sm:w-auto" size="lg" onClick={start}><Play /> شروع جلسه</Button>
        </> : <p className="mt-2 text-sm leading-7 text-muted-foreground">چیزی برای تمرین پیدا نشد: نه کارت لایتنر آماده‌ای هست و نه جمله‌ی انگلیسی. چند لغت به لایتنر اضافه کن یا محتوای کامل یک روز را ذخیره کن.</p>}
      </section>
    </div> : null}

    {phase === "running" && task ? <div className="grid gap-4">
      <section className={card}>
        <div className="flex items-center justify-between gap-3 text-sm">
          <b>{TASK_LABELS[task.kind]} · {faDigits(index + 1)} از {faDigits(plan.length)}</b>
          <span dir="ltr" className={`flex items-center gap-1.5 tabular-nums ${elapsed > TARGET_SECONDS ? "text-amber-600" : "text-muted-foreground"}`}><Timer className="size-4" /> {clock(elapsed)}</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-foreground/10" role="progressbar" aria-valuemin={0} aria-valuemax={plan.length} aria-valuenow={index}><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(index / plan.length) * 100}%` }} /></div>
      </section>
      <section className={card}>
        {task.kind === "card" ? <CardTask key={`k-${index}`} task={task} onDone={(firstTry) => completed(firstTry, { card: true })} /> : null}
        {task.kind === "dictation" ? <DictationTask key={`d-${index}`} sentence={task.sentence} onDone={(firstTry, accuracy) => completed(firstTry, { accuracy })} /> : null}
        {task.kind === "builder" ? <BuilderCard key={`b-${index}`} sentence={task.sentence} onFinish={finishPractice} /> : null}
        {task.kind === "cloze" ? <ClozeCard key={`c-${index}`} sentence={task.sentence} onFinish={finishPractice} /> : null}
        {task.kind === "speak" ? <SpeakCard key={`s-${index}`} sentence={task.sentence} onFinish={finishPractice} /> : null}
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="glass" onClick={() => finishSession()}>پایان جلسه</Button>
        {solved ? <Button size="lg" onClick={() => advance()}>{index + 1 >= plan.length ? "پایان" : "ادامه"} <SkipForward /></Button> : <Button variant="glass" onClick={skip}>رد کردن <SkipForward /></Button>}
      </div>
    </div> : null}

    {phase === "done" ? <section className={`${card} text-center`}>
      <CircleCheck className="mx-auto size-12 text-success" />
      <h2 className="mt-3 text-xl font-black">{score.done ? "آفرین! جلسه‌ی امروز تمام شد" : "جلسه بسته شد"}</h2>
      <dl className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {[["زمان", clock(elapsed)], ["تمرین انجام‌شده", faDigits(score.done)], ["با اولین تلاش", faDigits(score.firstTry)], ["کارت مرورشده", faDigits(score.cards)]].map(([label, value]) => <div key={label} className="rounded-xl bg-foreground/[0.04] p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-xl font-black">{value}</dd></div>)}
      </dl>
      {avgDictation !== null ? <p className="mt-3 text-sm">میانگین دقت دیکته: <b>{faDigits(avgDictation)}٪</b></p> : null}
      {score.done ? <p className="mt-3 flex items-center justify-center gap-2 text-sm font-semibold"><Flame className="size-4 text-amber-500" /> {faDigits(currentStreak(history))} روز پشت‌سرهم</p> : null}
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button onClick={() => { loadData(); setPhase("intro"); }}>یک دور دیگر</Button>
        <Button variant="glass" asChild><Link to="/leitner">جعبه لایتنر</Link></Button>
        <Button variant="glass" asChild><Link to="/tools">ابزارها</Link></Button>
      </div>
    </section> : null}
  </AppShell>;
}
