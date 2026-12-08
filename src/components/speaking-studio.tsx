import { Link } from "@tanstack/react-router";
import {
  AudioLines, CheckCircle2, ChevronLeft, Headphones, Mic, Pause, Play, RefreshCw,
  Save, Trash2, Volume2, Waves,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { AppShell, EmptyState } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { deleteRecording, getRecording, saveRecording } from "@/lib/audio-storage";
import { speak, stopSpeech } from "@/lib/speech";
import {
  buildSpeakingStages, loadSpeakingStudioAttempts, removeSpeakingStudioAttempt,
  saveSpeakingStudioAttempts, upsertSpeakingStudioAttempt,
  type SpeakingStudioAttempt,
} from "@/lib/speaking-studio-store";

const card = "glass-panel p-4 sm:p-5";
const samples = [
  {
    title: "معرفی شغلی",
    text: "I work as a civil engineer, and I have experience in construction projects.",
    chunks: "I work as a civil engineer,\nand I have experience\nin construction projects.",
  },
  {
    title: "تجربه دفتر فنی",
    text: "I review technical drawings, prepare reports, and coordinate construction activities.",
    chunks: "I review technical drawings,\nprepare reports,\nand coordinate construction activities.",
  },
  {
    title: "گفتار روزمره",
    text: "After work, I usually take a short break before I start studying English.",
    chunks: "After work,\nI usually take a short break\nbefore I start studying English.",
  },
];

const makeId = () => typeof crypto !== "undefined" && "randomUUID" in crypto
  ? crypto.randomUUID()
  : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

function MetricControl({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return <label className="block rounded-xl bg-foreground/[0.04] p-3">
    <span className="flex items-center justify-between gap-2 text-sm font-bold"><span>{label}</span><span className="font-display text-primary">{value}/5</span></span>
    <input className="mt-3 w-full accent-primary" type="range" min="1" max="5" step="1" value={value} onChange={(event) => onChange(Number(event.target.value))} />
    <span className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>نیاز به تمرین</span><span>روان و راحت</span></span>
  </label>;
}

export function SpeakingStudioPage() {
  const [title, setTitle] = useState("تمرین روانی گفتار");
  const [text, setText] = useState(samples[0]!.text);
  const [chunkDraft, setChunkDraft] = useState(samples[0]!.chunks);
  const [stageIndex, setStageIndex] = useState(0);
  const [rate, setRate] = useState("0.85");
  const [clarity, setClarity] = useState(3);
  const [rhythm, setRhythm] = useState(3);
  const [ease, setEase] = useState(3);
  const [reflection, setReflection] = useState("");
  const [attempts, setAttempts] = useState<SpeakingStudioAttempt[]>(() => loadSpeakingStudioAttempts());
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});
  const [recording, setRecording] = useState(false);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const stageTexts = useMemo(() => buildSpeakingStages(text, chunkDraft), [text, chunkDraft]);
  const safeStageIndex = Math.min(stageIndex, Math.max(0, stageTexts.length - 1));
  const practiceText = stageTexts[safeStageIndex] || text.trim();
  const stageLabel = stageTexts.length > 1 ? `مرحله ${safeStageIndex + 1} از ${stageTexts.length}` : "جمله کامل";

  useEffect(() => {
    let active = true;
    const urls: Record<string, string> = {};
    void Promise.all(attempts.filter((item) => item.recordingKey).map(async (item) => {
      try {
        const blob = await getRecording(item.recordingKey!);
        if (blob && active) urls[item.id] = URL.createObjectURL(blob);
      } catch { /* Missing or inaccessible audio should not block the practice history. */ }
    })).then(() => { if (active) setAudioUrls(urls); else Object.values(urls).forEach(URL.revokeObjectURL); });
    return () => { active = false; Object.values(urls).forEach(URL.revokeObjectURL); };
  }, [attempts]);

  useEffect(() => () => {
    stopSpeech();
    if (recorder.current?.state === "recording") recorder.current.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const persist = (next: SpeakingStudioAttempt[]) => {
    try {
      saveSpeakingStudioAttempts(next);
      setAttempts(next);
      setStatus("نتیجه تمرین ذخیره شد.");
      return true;
    } catch (error) {
      setStatus(`ذخیره‌سازی انجام نشد: ${(error as Error).message || "فضای ذخیره‌سازی در دسترس نیست."}`);
      return false;
    }
  };

  const makeAttempt = (id: string, recordingKey?: string): SpeakingStudioAttempt => ({
    id,
    title: title.trim() || "تمرین بدون عنوان",
    text: text.trim(),
    recordedText: practiceText,
    stageLabel,
    clarity,
    rhythm,
    ease,
    reflection: reflection.trim(),
    createdAt: new Date().toISOString(),
    ...(recordingKey ? { recordingKey } : {}),
  });

  const playCurrent = () => {
    if (!practiceText.trim()) { setStatus("ابتدا یک جمله وارد کن."); return; }
    speak(practiceText, "en-US", Number(rate));
    setStatus("جمله با سرعت انتخاب‌شده پخش شد.");
  };

  const startRecording = async () => {
    if (!practiceText.trim()) { setStatus("ابتدا یک جمله وارد کن."); return; }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setStatus("ضبط صدا در این مرورگر پشتیبانی نمی‌شود. پخش و تمرین مرحله‌ای همچنان قابل استفاده است.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunks.current = [];
      const preferredType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported?.(type));
      const media = preferredType ? new MediaRecorder(stream, { mimeType: preferredType }) : new MediaRecorder(stream);
      recorder.current = media;
      media.ondataavailable = (event) => { if (event.data.size > 0) chunks.current.push(event.data); };
      media.onerror = () => setStatus("در ضبط صدا خطایی رخ داد. مجوز میکروفون و فضای ذخیره‌سازی را بررسی کن.");
      media.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        const blob = new Blob(chunks.current, { type: media.mimeType || "audio/webm" });
        const id = makeId();
        const key = `speaking-studio-${id}`;
        let entry = makeAttempt(id);
        try {
          await saveRecording(key, blob);
          entry = { ...entry, recordingKey: key };
          setStatus("ضبط و فایل صوتی با موفقیت ذخیره شد.");
        } catch (error) {
          setStatus(`فایل صوتی ذخیره نشد؛ نتیجه متنی حفظ می‌شود. ${(error as Error).message || ""}`);
        }
        const next = upsertSpeakingStudioAttempt(loadSpeakingStudioAttempts(), entry);
        try { saveSpeakingStudioAttempts(next); setAttempts(next); }
        catch (error) { setStatus(`فایل صوتی ثبت شد، اما اطلاعات تمرین ذخیره نشد: ${(error as Error).message || ""}`); }
        setRecording(false);
      };
      media.start();
      setRecording(true);
      setStatus("در حال ضبط؛ جمله را واضح و بدون عجله بخوان.");
    } catch (error) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setStatus(`دسترسی میکروفون داده نشد. مجوز سایت و اتصال امن HTTPS را بررسی کن. ${(error as Error).message || ""}`);
    }
  };

  const stopRecording = () => {
    if (recorder.current?.state === "recording") recorder.current.stop();
    setRecording(false);
  };

  const saveWithoutAudio = () => {
    if (!text.trim()) { setStatus("متن تمرین خالی است."); return; }
    setSaving(true);
    const entry = makeAttempt(makeId());
    persist(upsertSpeakingStudioAttempt(attempts, entry));
    setSaving(false);
  };

  const deleteAttempt = async (entry: SpeakingStudioAttempt) => {
    if (!window.confirm(`تمرین «${entry.title}» و فایل صوتی مربوط به آن حذف شود؟`)) return;
    if (entry.recordingKey) {
      try { await deleteRecording(entry.recordingKey); }
      catch (error) { setStatus(`فایل صوتی حذف نشد: ${(error as Error).message || ""}`); return; }
    }
    const url = audioUrls[entry.id];
    if (url) URL.revokeObjectURL(url);
    setAudioUrls((current) => { const next = { ...current }; delete next[entry.id]; return next; });
    persist(removeSpeakingStudioAttempt(attempts, entry.id));
  };

  const loadSample = (sample: (typeof samples)[number]) => {
    if (recording) return;
    setTitle(sample.title);
    setText(sample.text);
    setChunkDraft(sample.chunks);
    setStageIndex(0);
    setStatus(`تمرین «${sample.title}» آماده شد.`);
  };

  return <AppShell title="آزمایشگاه روانی گفتار" subtitle="از قطعه‌های کوتاه تا جملهٔ کامل؛ تمرین اتصال کلمات، ریتم و وضوح گفتار">
    <div className="mx-auto max-w-3xl space-y-4">
      <section className={`${card} space-y-3`}>
        <div className="flex items-center gap-2"><span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary"><Waves /></span><div><h2 className="font-extrabold">تمرین پلکانی گفتار پیوسته</h2><p className="text-xs text-muted-foreground">هر مرحله، بخش قبلی را نگه می‌دارد و یک قطعه به آن اضافه می‌کند.</p></div></div>
        <div className="flex flex-wrap gap-2">
          {samples.map((sample) => <Button key={sample.title} size="sm" variant="soft" onClick={() => loadSample(sample)} disabled={recording}>{sample.title}</Button>)}
        </div>
        <label className="block text-sm font-bold">عنوان تمرین<Input className="mt-1 bg-glass-strong" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="مثلاً معرفی شغلی" disabled={recording} /></label>
        <label className="block text-sm font-bold">جمله یا متن انگلیسی<Textarea dir="ltr" className="mt-1 min-h-24 bg-glass-strong text-left" value={text} onChange={(event) => { setText(event.target.value); setStageIndex(0); }} placeholder="Type your English sentence here…" disabled={recording} /></label>
        <label className="block text-sm font-bold">قطعه‌بندی تمرین <span className="font-normal text-muted-foreground">(هر خط یک قطعه)</span><Textarea dir="ltr" className="mt-1 min-h-24 bg-glass-strong text-left" value={chunkDraft} onChange={(event) => { setChunkDraft(event.target.value); setStageIndex(0); }} placeholder={'I work as a civil engineer,\nand I have experience\nin construction projects.'} disabled={recording} /></label>
        <p className="text-xs leading-6 text-muted-foreground">نکته: قطعه‌ها را بر اساس مکث طبیعی معنی جدا کن، نه اینکه کلمات را تک‌تک و مصنوعی بشکنی. اگر بخش قطعه‌بندی خالی باشد، کل جمله یک مرحله می‌شود.</p>
      </section>

      <section className={`${card} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-extrabold">پله‌های تمرین</h2><span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{stageLabel}</span></div>
        <div className="flex flex-wrap gap-2">{stageTexts.map((value, index) => <Button key={`${index}-${value}`} size="sm" variant={safeStageIndex === index ? "default" : "soft"} onClick={() => setStageIndex(index)} disabled={recording}>مرحله {index + 1}</Button>)}</div>
        <div className="rounded-2xl bg-glass-strong p-4 ring-1 ring-glass-border">
          <p dir="ltr" className="text-left text-lg font-semibold leading-8 sm:text-xl">{practiceText || "جملهٔ انگلیسی را وارد کن."}</p>
          <p className="mt-2 text-xs text-muted-foreground">ابتدا آهسته و واضح بخوان؛ بعد همان عبارت را با ریتم طبیعی‌تر تکرار کن.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="block text-sm font-bold">سرعت پخش الگو<select className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm" value={rate} onChange={(event) => setRate(event.target.value)}><option value="0.7">خیلی آهسته · ۰٫۷×</option><option value="0.85">آهسته · ۰٫۸۵×</option><option value="0.95">طبیعی و آرام · ۰٫۹۵×</option><option value="1">طبیعی · ۱×</option><option value="1.1">کمی سریع‌تر · ۱٫۱×</option></select></label>
          <Button variant="soft" onClick={playCurrent} disabled={!practiceText.trim()}><Volume2 /> پخش الگو</Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2"><Button onClick={recording ? stopRecording : startRecording} variant={recording ? "destructive" : "default"}>{recording ? <><Pause /> توقف ضبط</> : <><Mic /> ضبط همین مرحله</>}</Button><Button variant="glass" onClick={saveWithoutAudio} disabled={recording || saving || !text.trim()}><Save /> ثبت نتیجه بدون فایل صوتی</Button></div>
        <p role="status" aria-live="polite" className="min-h-5 text-xs leading-6 text-muted-foreground">{status || "برای ضبط، مجوز میکروفون و اتصال HTTPS لازم است. فایل‌ها در حافظه صوتی همین دستگاه ذخیره می‌شوند و در بکاپ کامل برنامه قرار می‌گیرند."}</p>
      </section>

      <section className={`${card} space-y-3`}>
        <div className="flex items-center gap-2"><CheckCircle2 className="text-success" /><h2 className="font-extrabold">خودارزیابی پس از تمرین</h2></div>
        <div className="grid gap-2 sm:grid-cols-3"><MetricControl label="وضوح تلفظ" value={clarity} onChange={setClarity} /><MetricControl label="ریتم و اتصال کلمات" value={rhythm} onChange={setRhythm} /><MetricControl label="راحتی حرکت زبان و دهان" value={ease} onChange={setEase} /></div>
        <label className="block text-sm font-bold">نکته‌ای که باید در تکرار بعدی اصلاح کنم<Textarea className="mt-1 min-h-20 bg-glass-strong" value={reflection} onChange={(event) => setReflection(event.target.value)} placeholder="مثلاً بین کلمات مکث زیادی داشتم؛ باید گروه‌های دو یا سه‌کلمه‌ای را تمرین کنم." /></label>
        <p className="text-xs leading-6 text-muted-foreground">این امتیازها خودارزیابی شخصی‌اند و تحلیل خودکار تلفظ محسوب نمی‌شوند. بهترین روش، گوش دادن به ضبط و مقایسه با الگوی صوتی است.</p>
      </section>

      <section className={`${card} space-y-3`}>
        <div className="flex items-center justify-between gap-2"><h2 className="font-extrabold">تاریخچه تمرین‌ها</h2><span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{attempts.length} تمرین</span></div>
        {!attempts.length ? <EmptyState title="هنوز تمرینی ذخیره نشده است" text="اولین جمله را تمرین و نتیجه یا صدای خودت را ذخیره کن." /> : <div className="space-y-2">{attempts.map((entry) => <article key={entry.id} className="rounded-xl bg-foreground/[0.04] p-3 ring-1 ring-border"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><b className="block truncate text-sm">{entry.title}</b><small className="text-muted-foreground">{new Date(entry.createdAt).toLocaleString("fa-IR")} · {entry.stageLabel}</small></div><Button size="icon" variant="ghost" aria-label="حذف تمرین" onClick={() => void deleteAttempt(entry)}><Trash2 className="text-destructive" /></Button></div><p dir="ltr" className="mt-2 text-left text-sm leading-6">{entry.recordedText}</p><div className="mt-2 flex flex-wrap gap-2 text-[11px] text-muted-foreground"><span>وضوح {entry.clarity}/5</span><span>ریتم {entry.rhythm}/5</span><span>راحتی {entry.ease}/5</span></div>{entry.reflection ? <p className="mt-2 text-xs leading-6 text-muted-foreground">{entry.reflection}</p> : null}{audioUrls[entry.id] ? <audio className="mt-3 w-full" controls preload="none" src={audioUrls[entry.id]} /> : entry.recordingKey ? <p className="mt-2 text-xs text-muted-foreground">فایل صوتی در این دستگاه پیدا نشد؛ بکاپ کامل را بررسی کن.</p> : null}</article>)}</div>}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2"><Button variant="glass" asChild><Link to="/plan"><ChevronLeft /> بازگشت به نقشه راه</Link></Button><Button variant="soft" onClick={() => { setStageIndex(0); stopSpeech(); setStatus("تمرین از مرحله اول آماده است."); }}><RefreshCw /> شروع دوباره از مرحله اول</Button></div>
      <p className="text-center text-[11px] leading-6 text-muted-foreground">فایل‌های صوتی این ابزار با همان پایگاه IndexedDB ضبط‌های Speaking ذخیره می‌شوند؛ بنابراین پشتیبان کامل فعلی برنامه آن‌ها را نیز پوشش می‌دهد.</p>
    </div>
  </AppShell>;
}
