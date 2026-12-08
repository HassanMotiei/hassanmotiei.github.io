import { Check, CircleCheck, Lightbulb, Mic, MicOff, Plus, Puzzle, RotateCcw, Shuffle, Snail, TextCursorInput, Volume2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { buildTranscriptItems } from "@/lib/day-audio-transcript";
import { compareDictation, type DictationComparison } from "@/lib/dictation";
import { addToLeitner } from "@/lib/leitner-store";
import { usePlan } from "@/lib/plan-store";
import { checkBlank, isSentenceRebuilt, makeCloze, normalizeWord, sentenceTokens, seededRng, shuffleTokens, usableSentences } from "@/lib/practice-engine";
import { speak, speechSupported, stopSpeech } from "@/lib/speech";
import { createRecognizer, recognitionErrorMessage, recognitionSupported, type Recognizer } from "@/lib/speech-recognition";

const card = "glass-panel min-w-0 p-4 sm:p-5";
export const SAMPLE = "I am a civil engineer. I work on construction projects. I enjoy learning new skills. In my free time, I like spending time with my family. I want to improve my English. In the future, I want to work on international projects.";
type Mode = "builder" | "cloze" | "speak";
type Part = "english" | "listening";
export type Finish = (firstTry: boolean) => void;
const MODES: Array<{ id: Mode; label: string; hint: string; icon: typeof Puzzle }> = [
  { id: "builder", label: "جمله‌ساز", hint: "کلمه‌های بههم‌ریخته را به ترتیب درست بچین", icon: Puzzle },
  { id: "cloze", label: "جای خالی", hint: "کلمه‌ی حذف‌شده را بنویس", icon: TextCursorInput },
  { id: "speak", label: "بگو و بسنج", hint: "جمله را بلند بگو؛ برنامه دقت تلفظ را می‌سنجد", icon: Mic },
];

/** Listen buttons + "add to Leitner" shared by every mode. */
export function SentenceTools({ sentence, showSentence = true }: { sentence: string; showSentence?: boolean }) {
  const [note, setNote] = useState("");
  const addCard = () => {
    try { setNote(addToLeitner({ en: sentence, fa: "جمله تمرینی — معنی را خودت اضافه کن" }, { source: "آزمایشگاه تمرین جمله" }) ? "به لایتنر اضافه شد." : "این جمله از قبل در لایتنر هست."); }
    catch { setNote("ذخیره در لایتنر ممکن نشد."); }
  };
  return <div className="space-y-2">
    {showSentence ? <p dir="ltr" className="rounded-xl bg-foreground/[0.04] p-3 text-start text-lg font-semibold leading-8">{sentence}</p> : null}
    <div className="flex flex-wrap gap-2">
      {speechSupported() ? <>
        <Button size="sm" variant="soft" onClick={() => speak(sentence, "en-US", 0.92)}><Volume2 /> گوش بده</Button>
        <Button size="sm" variant="glass" onClick={() => speak(sentence, "en-US", 0.6)}><Snail /> آهسته</Button>
      </> : <span className="text-xs text-muted-foreground">این مرورگر خواندن متن را پشتیبانی نمی‌کند.</span>}
      <Button size="sm" variant="glass" onClick={addCard}><Plus /> افزودن به لایتنر</Button>
    </div>
    {note ? <p role="status" className="text-xs font-semibold text-primary">{note}</p> : null}
  </div>;
}

type Chip = { word: string; id: number };

export function BuilderCard({ sentence, onFinish }: { sentence: string; onFinish: Finish }) {
  const expected = useMemo(() => sentenceTokens(sentence), [sentence]);
  const [pool] = useState<Chip[]>(() => shuffleTokens(expected.map((word, id) => ({ word, id })), Math.random, (a, b) => normalizeWord(a.word) === normalizeWord(b.word)));
  const [chosen, setChosen] = useState<Chip[]>([]);
  const [result, setResult] = useState<"idle" | "wrong" | "right">("idle");
  const attempts = useRef(0), hints = useRef(0);
  const remaining = pool.filter((chip) => !chosen.some((picked) => picked.id === chip.id));
  const locked = result === "right";
  const pick = (chip: Chip) => { if (locked) return; setChosen((list) => [...list, chip]); setResult("idle"); };
  const unpick = (chip: Chip) => { if (locked) return; setChosen((list) => list.filter((item) => item.id !== chip.id)); setResult("idle"); };
  const check = () => {
    attempts.current += 1;
    if (isSentenceRebuilt(chosen.map((chip) => chip.word), expected)) { setResult("right"); speak(sentence); onFinish(attempts.current === 1 && hints.current === 0); } else setResult("wrong");
  };
  const hint = () => {
    let n = 0;
    while (n < chosen.length && normalizeWord(chosen[n]!.word) === normalizeWord(expected[n]!)) n += 1;
    const need = normalizeWord(expected[n] ?? "");
    const next = pool.find((chip) => normalizeWord(chip.word) === need && !chosen.slice(0, n).some((picked) => picked.id === chip.id));
    if (next) { hints.current += 1; setChosen([...chosen.slice(0, n), next]); setResult("idle"); }
  };
  const chipClass = "min-h-11 rounded-xl border px-3 text-base font-semibold transition active:scale-95 disabled:opacity-40";
  return <div className="space-y-4">
    <p className="text-sm leading-7 text-muted-foreground">اول «گوش بده» را بزن، بعد کلمه‌ها را به ترتیب بزن تا جمله ساخته شود. برای برداشتن یک کلمه، روی آن در پاسخ بزن.</p>
    <SentenceTools sentence={sentence} showSentence={locked} />
    <div dir="ltr" aria-label="پاسخ تو" className={`flex min-h-16 flex-wrap items-start gap-2 rounded-2xl border-2 border-dashed p-3 ${result === "right" ? "border-success bg-success/10" : "border-primary/30"}`}>
      {chosen.length ? chosen.map((chip, index) => {
        const wrong = result === "wrong" && normalizeWord(chip.word) !== normalizeWord(expected[index] ?? "");
        return <button key={chip.id} type="button" onClick={() => unpick(chip)} className={`${chipClass} ${wrong ? "border-destructive bg-destructive/10 text-destructive" : "border-primary/40 bg-primary/10"}`}>{chip.word}</button>;
      }) : <span className="p-2 text-sm text-muted-foreground" dir="rtl">کلمه‌ها را اینجا بچین…</span>}
    </div>
    <div dir="ltr" aria-label="کلمه‌های بههم‌ریخته" className="flex flex-wrap gap-2">
      {remaining.map((chip) => <button key={chip.id} type="button" onClick={() => pick(chip)} className={`${chipClass} bg-background hover:bg-foreground/5`}>{chip.word}</button>)}
    </div>
    {result === "wrong" ? <p role="status" className="text-sm font-semibold text-destructive">هنوز درست نیست؛ کلمه‌های قرمز جایشان عوض شود.</p> : null}
    {result === "right" ? <p role="status" className="flex items-center gap-2 text-sm font-bold text-success"><CircleCheck className="size-4" /> آفرین! جمله درست ساخته شد.</p> : null}
    <div className="flex flex-wrap gap-2">
      <Button onClick={check} disabled={locked || remaining.length > 0}><Check /> بررسی</Button>
      <Button variant="glass" onClick={hint} disabled={locked}><Lightbulb /> راهنما</Button>
      <Button variant="glass" onClick={() => { setChosen([]); setResult("idle"); }} disabled={locked || !chosen.length}><RotateCcw /> پاک کردن</Button>
    </div>
  </div>;
}

export function ClozeCard({ sentence, onFinish }: { sentence: string; onFinish: Finish }) {
  const cloze = useMemo(() => makeCloze(sentence), [sentence]);
  const [values, setValues] = useState<string[]>(() => (cloze ? cloze.answers.map(() => "") : []));
  const [results, setResults] = useState<Array<"correct" | "close" | "wrong">>([]);
  const [hinted, setHinted] = useState(false);
  const [shown, setShown] = useState(false);
  const tries = useRef(0);
  if (!cloze) return <p className="text-sm text-muted-foreground">این جمله برای تمرین جای‌خالی مناسب نیست؛ جمله بعد را بزن.</p>;
  const done = shown || (results.length > 0 && results.every((item) => item !== "wrong"));
  const check = () => {
    tries.current += 1;
    const next = cloze.answers.map((answer, index) => checkBlank(values[index] ?? "", answer));
    setResults(next);
    if (next.every((item) => item !== "wrong")) { speak(sentence); onFinish(tries.current === 1 && !hinted && next.every((item) => item === "correct")); }
  };
  let blank = -1;
  return <div className="space-y-4">
    <p className="text-sm leading-7 text-muted-foreground">کلمه‌ی حذف‌شده را بنویس. اگر شنیدن کمک می‌کند، «گوش بده» را بزن.</p>
    <SentenceTools sentence={sentence} showSentence={false} />
    <p dir="ltr" className="flex flex-wrap items-center gap-x-1.5 gap-y-3 rounded-xl bg-foreground/[0.04] p-3 text-start text-lg font-semibold leading-8">
      {cloze.parts.map((part, index) => {
        if (!part.blank) return <span key={index}>{part.text}</span>;
        blank += 1;
        const at = blank, state = results[at], answer = part.answer ?? "";
        return <span key={index} className="inline-flex items-center">
          {part.before}
          <input value={shown ? answer : values[at] ?? ""} readOnly={done} dir="ltr" size={Math.max(answer.length + 1, 4)} autoCapitalize="off" autoComplete="off" autoCorrect="off" spellCheck={false}
            placeholder={hinted ? `${answer[0] ?? ""}…` : ""} aria-label={`جای خالی ${at + 1}`}
            onChange={(event) => { const copy = values.slice(); copy[at] = event.target.value; setValues(copy); setResults([]); }}
            onKeyDown={(event) => { if (event.key === "Enter" && !done) check(); }}
            className={`rounded-lg border-2 bg-background px-2 py-0.5 text-center text-lg font-bold outline-none focus-visible:ring-2 focus-visible:ring-primary ${state === "wrong" ? "border-destructive" : state === "correct" || shown ? "border-success" : state === "close" ? "border-amber-500" : "border-primary/40"}`} />
          {part.after}
        </span>;
      })}
    </p>
    {results.some((item) => item === "wrong") && !done ? <p role="status" className="text-sm font-semibold text-destructive">{results.filter((item) => item === "wrong").length} جای خالی درست نیست.</p> : null}
    {results.some((item) => item === "close") ? <p role="status" className="text-sm font-semibold text-amber-600">یک غلط املایی کوچک داشتی؛ املای درست: {cloze.answers.filter((_, i) => results[i] === "close").join("، ")}</p> : null}
    {done && !shown ? <p role="status" className="flex items-center gap-2 text-sm font-bold text-success"><CircleCheck className="size-4" /> درست بود!</p> : null}
    <div className="flex flex-wrap gap-2">
      <Button onClick={check} disabled={done || values.every((value) => !value.trim())}><Check /> بررسی</Button>
      <Button variant="glass" onClick={() => setHinted(true)} disabled={done || hinted}><Lightbulb /> حرف اول</Button>
      <Button variant="glass" onClick={() => setShown(true)} disabled={done}>نمایش پاسخ</Button>
    </div>
  </div>;
}

/** Word-by-word comparison: green = said/typed right, red strike = missing, amber = extra or different word. */
export function WordDiff({ matches }: { matches: DictationComparison["matches"] }) {
  return (
    <div dir="ltr" className="flex flex-wrap gap-1.5" aria-label="مقایسه واژه به واژه">
      {matches.map((match, index) => match.kind === "correct" ? <span key={index} className="rounded-md bg-success/15 px-2 py-1 text-sm text-success">{match.actual}</span>
        : match.kind === "missing" ? <span key={index} className="rounded-md bg-destructive/10 px-2 py-1 text-sm text-destructive line-through" title="نگفتی">{match.expected}</span>
        : match.kind === "extra" ? <span key={index} className="rounded-md bg-amber-500/15 px-2 py-1 text-sm text-amber-700 dark:text-amber-300" title="اضافه گفتی">+{match.actual}</span>
        : <span key={index} className="rounded-md bg-amber-500/15 px-2 py-1 text-sm text-amber-700 dark:text-amber-300" title={`شنیده شد: ${match.actual}`}><s>{match.expected}</s> → {match.actual}</span>)}
    </div>
  );
}

export function SpeakCard({ sentence, onFinish }: { sentence: string; onFinish: Finish }) {
  const supported = useMemo(() => recognitionSupported(), []);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ heard: string; cmp: DictationComparison } | null>(null);
  const recRef = useRef<Recognizer | null>(null);
  const attempts = useRef(0), finished = useRef(false);
  useEffect(() => () => recRef.current?.abort(), []);
  const start = () => {
    stopSpeech(); setError(""); setInterim(""); setResult(null);
    const rec = createRecognizer({
      onInterim: setInterim,
      onFinal: (alternatives) => {
        attempts.current += 1;
        const scored = alternatives.map((heard) => ({ heard, cmp: compareDictation(sentence, heard) })).sort((a, b) => b.cmp.accuracy - a.cmp.accuracy)[0];
        if (!scored) return;
        setResult(scored); setInterim("");
        if (scored.cmp.accuracy >= 85 && !finished.current) { finished.current = true; onFinish(attempts.current === 1); }
      },
      onError: (code) => { setError(recognitionErrorMessage(code)); setListening(false); },
      onEnd: () => setListening(false),
    });
    if (!rec) return;
    recRef.current = rec; setListening(true); rec.start();
  };
  const verdict = result ? (result.cmp.accuracy >= 85 ? { text: "عالی! تلفظ و کلمه‌ها تقریباً کامل بود.", tone: "text-success" } : result.cmp.accuracy >= 60 ? { text: "نزدیک بود؛ کلمه‌های قرمز را دوباره بگو.", tone: "text-amber-600" } : { text: "دوباره امتحان کن؛ اول جمله را گوش بده و آهسته تکرار کن.", tone: "text-destructive" }) : null;
  return <div className="space-y-4">
    <p className="text-sm leading-7 text-muted-foreground">جمله را بلند و واضح بگو. برنامه حرف‌های تو را به متن تبدیل می‌کند و با جمله مقایسه می‌کند؛ کلمه‌ی جاافتاده یا اشتباه قرمز می‌شود.</p>
    <SentenceTools sentence={sentence} />
    {!supported ? <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm leading-7 text-destructive">این مرورگر تشخیص گفتار ندارد. برای این تمرین از Chrome یا Edge (اندروید/دسکتاپ) استفاده کن.</p> : <div className="flex flex-wrap items-center gap-3">
      <Button size="lg" variant={listening ? "destructive" : "default"} onClick={() => (listening ? recRef.current?.stop() : start())} aria-pressed={listening}>{listening ? <><MicOff /> توقف</> : <><Mic /> {result ? "دوباره بگو" : "شروع صحبت"}</>}</Button>
      {listening ? <span className="flex items-center gap-2 text-sm text-muted-foreground"><span className="size-2.5 animate-pulse rounded-full bg-destructive" /> {interim || "در حال شنیدن…"}</span> : null}
    </div>}
    {error ? <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm leading-7 text-destructive">{error}</p> : null}
    {result ? <div className="space-y-3 rounded-2xl bg-foreground/[0.04] p-3">
      <div className="flex items-center justify-between gap-3"><b className={`text-2xl ${verdict?.tone}`}>{result.cmp.accuracy}%</b><span className={`text-sm font-semibold ${verdict?.tone}`}>{verdict?.text}</span></div>
      <WordDiff matches={result.cmp.matches} />
      <p dir="ltr" className="text-start text-xs text-muted-foreground">شنیده شد: {result.heard}</p>
    </div> : null}
    <p className="text-xs leading-6 text-muted-foreground">نکته: تشخیص گفتار به اینترنت و سرویس گوگل نیاز دارد و ممکن است در بعضی شبکه‌ها کار نکند. نتیجه یک تخمین است، نه نمره‌ی رسمی تلفظ.</p>
  </div>;
}

export function PracticeLabPage() {
  const { state: planState } = usePlan();
  const days = useMemo(() => Object.keys(planState.dayContent).filter((key) => (planState.dayContent[key] ?? "").trim() && /^\d+$/.test(key)).sort((a, b) => Number(a) - Number(b)), [planState.dayContent]);
  const [source, setSource] = useState("sample");
  const touched = useRef(false);
  const [part, setPart] = useState<Part>("english");
  const [customText, setCustomText] = useState("");
  const [mode, setMode] = useState<Mode>("builder");
  const [random, setRandom] = useState(true);
  const [seed, setSeed] = useState(1);
  const [index, setIndex] = useState(0);
  const [stats, setStats] = useState({ done: 0, firstTry: 0 });

  useEffect(() => { if (!touched.current && days.length) setSource(`day:${days[days.length - 1]}`); }, [days]);

  const sentences = useMemo(() => {
    let items: string[] = [];
    if (source === "sample") items = buildTranscriptItems("", "custom", SAMPLE).items.map((item) => item.text);
    else if (source === "custom") items = buildTranscriptItems("", "custom", customText).items.map((item) => item.text);
    else if (source.startsWith("day:")) { const text = planState.dayContent[source.slice(4)] ?? ""; items = buildTranscriptItems(text, part === "listening" ? "listening" : "english").items.map((item) => item.text); }
    return usableSentences(items);
  }, [source, part, customText, planState.dayContent]);
  const order = useMemo(() => {
    const base = sentences.map((_, i) => i);
    return random ? shuffleTokens(base, seededRng(seed), (a, b) => a === b) : base;
  }, [sentences, random, seed]);
  useEffect(() => { setIndex(0); }, [source, part, customText, random, seed]);
  const sentence = sentences[order[index % Math.max(order.length, 1)] ?? 0];
  const finish: Finish = useCallback((firstTry) => setStats((s) => ({ done: s.done + 1, firstTry: s.firstTry + (firstTry ? 1 : 0) })), []);
  const next = () => { stopSpeech(); setIndex((i) => (i + 1) % Math.max(order.length, 1)); };
  const setSourceTouched = (value: string) => { touched.current = true; setSource(value); };
  const ActiveMode = MODES.find((item) => item.id === mode)!;

  return <AppShell title="آزمایشگاه تمرین جمله" subtitle="با جمله‌های همین درس‌ها جمله‌سازی، جای‌خالی و تمرین تلفظ انجام بده">
    <div className="grid gap-4">
      <section className={card}>
        <h2 className="font-extrabold">منبع جمله‌ها</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">از کجا تمرین کنم؟
            <select value={source} onChange={(event) => setSourceTouched(event.target.value)} className="min-h-11 rounded-xl border bg-background px-3 text-sm">
              <option value="sample">نمونه‌ی آماده (معرفی خود)</option>
              {days.map((day) => <option key={day} value={`day:${day}`}>درس روز {day}</option>)}
              <option value="custom">متن دلخواه من</option>
            </select>
          </label>
          {source.startsWith("day:") ? <label className="grid gap-1 text-sm font-semibold">کدام بخش درس؟
            <select value={part} onChange={(event) => setPart(event.target.value as Part)} className="min-h-11 rounded-xl border bg-background px-3 text-sm">
              <option value="english">همه جمله‌های انگلیسی درس</option>
              <option value="listening">فقط متن Listening</option>
            </select>
          </label> : null}
        </div>
        {source === "custom" ? <textarea dir="ltr" value={customText} onChange={(event) => setCustomText(event.target.value)} placeholder="هر متن انگلیسی را اینجا بچسبان…" className="mt-3 min-h-28 w-full rounded-xl border bg-background p-3 text-sm leading-7" /> : null}
        {!days.length && source === "sample" ? <p className="mt-3 text-xs leading-6 text-muted-foreground">برای تمرین با درس‌های خودت، محتوای کامل یک روز را در بخش «ویرایش محتوا»ی همان روز ذخیره کن؛ آن روز اینجا ظاهر می‌شود.</p> : null}
      </section>

      <div role="tablist" aria-label="نوع تمرین" className="grid grid-cols-3 gap-2">
        {MODES.map((item) => <button key={item.id} role="tab" type="button" aria-selected={mode === item.id} onClick={() => { stopSpeech(); setMode(item.id); }}
          className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-2 text-xs font-bold transition sm:flex-row sm:gap-2 sm:text-sm ${mode === item.id ? "border-primary bg-primary text-primary-foreground shadow" : "bg-background hover:bg-foreground/5"}`}><item.icon className="size-5" /> {item.label}</button>)}
      </div>

      <section className={card}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-extrabold">{ActiveMode.label}</h2><p className="text-xs text-muted-foreground">{ActiveMode.hint}</p></div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {sentences.length ? <span>جمله {(index % order.length) + 1} از {sentences.length}</span> : null}
            <Button size="sm" variant={random ? "soft" : "glass"} onClick={() => { setRandom((value) => !value); setSeed((value) => value + 1); }} aria-pressed={random}><Shuffle /> تصادفی</Button>
          </div>
        </div>
        {sentence ? <>
          {mode === "builder" ? <BuilderCard key={`b-${source}-${part}-${index}-${sentence}`} sentence={sentence} onFinish={finish} /> : null}
          {mode === "cloze" ? <ClozeCard key={`c-${source}-${part}-${index}-${sentence}`} sentence={sentence} onFinish={finish} /> : null}
          {mode === "speak" ? <SpeakCard key={`s-${source}-${part}-${index}-${sentence}`} sentence={sentence} onFinish={finish} /> : null}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <span className="text-sm text-muted-foreground">در این نشست: <b className="text-foreground">{stats.done}</b> جمله درست ({stats.firstTry} بار با اولین تلاش)</span>
            <Button onClick={next} variant="soft">جمله بعد</Button>
          </div>
        </> : <p className="rounded-xl bg-foreground/[0.04] p-4 text-sm leading-7 text-muted-foreground">جمله‌ی مناسبی پیدا نشد (جمله‌ها باید انگلیسی و ۳ تا ۲۵ کلمه باشند). منبع دیگری انتخاب کن یا متن دلخواه بچسبان.</p>}
      </section>
    </div>
  </AppShell>;
}
