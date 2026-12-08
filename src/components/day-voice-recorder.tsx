import { Mic, Pause, Play, Square, Trash2, Pencil, X, Clock3 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { escapeScrollLock } from "@/lib/scroll-lock-escape";

import { deleteVoiceRecording, listVoiceRecordings, renameVoiceRecording, saveVoiceRecording, type VoiceRecording } from "@/lib/day-voice-recorder-store";

const stamp = () => new Date().toLocaleString("fa-IR");
export function DayVoiceRecorder({ day, onRecordingChange }: { day: number; onRecordingChange?: (recording: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<VoiceRecording[]>([]);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const recordingStartedAtRef = useRef<number | null>(null);
  useEffect(() => { onRecordingChange?.(recording); }, [recording, onRecordingChange]);
  useEffect(() => {
    const onTool = (event: Event) => { if ((event as CustomEvent<{ tool?: string }>).detail?.tool === "recorder") { setOpen(true); void refresh(); } };
    window.addEventListener("english-passport:open-day-tool", onTool);
    return () => window.removeEventListener("english-passport:open-day-tool", onTool);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [status, setStatus] = useState("");
  const [playingId, setPlayingId] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlsRef = useRef<Map<string, string>>(new Map());

  const refresh = useCallback(async () => { try { setItems(await listVoiceRecordings(day)); } catch { setStatus("حافظه ضبط‌ها در دسترس نیست."); } }, [day]);
  useEffect(() => { void refresh(); return () => { audioRef.current?.pause(); urlsRef.current.forEach((url) => URL.revokeObjectURL(url)); if (recorderRef.current?.state === "recording") recorderRef.current.stop(); streamRef.current?.getTracks().forEach((track) => track.stop()); }; }, [day, refresh]);
  useEffect(() => {
    if (!recording) return;
    const updateElapsed = () => {
      const startedAt = recordingStartedAtRef.current;
      if (startedAt !== null) setRecordingSeconds(Math.floor((Date.now() - startedAt) / 1000));
    };
    updateElapsed();
    const interval = window.setInterval(updateElapsed, 250);
    return () => window.clearInterval(interval);
  }, [recording]);
  const formatDuration = (totalSeconds: number) => {
    const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
    const seconds = (totalSeconds % 60).toString().padStart(2, "0");
    return `${minutes}:${seconds}`;
  };
  const start = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        setStatus("ضبط صدا در این مرورگر پشتیبانی نمی‌شود؛ صفحه را با HTTPS و مرورگر به‌روز باز کن."); return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (!blob.size) { setStatus("فایل ضبط‌شده خالی است."); return; }
        const name = `ضبط ${stamp()}`;
        const record: VoiceRecording = { id: crypto.randomUUID(), day, name, blob, type: blob.type, size: blob.size, createdAt: Date.now() };
        try { await saveVoiceRecording(record); void navigator.storage?.persist?.().catch(() => false); await refresh(); setStatus("ضبط در همین دستگاه ذخیره شد."); }
        catch { setStatus("ذخیره ضبط انجام نشد؛ فضای حافظه دستگاه را بررسی کن."); }
      };
      recorderRef.current = recorder;
      recorder.start(250);
      recordingStartedAtRef.current = Date.now();
      setRecordingSeconds(0);
      setRecording(true); setStatus("در حال ضبط…");
    } catch (error) {
      setStatus(error instanceof Error && error.name === "NotAllowedError" ? "اجازه دسترسی به میکروفون داده نشد." : "شروع ضبط ممکن نشد.");
    }
  };
  const stop = () => {
    if (recordingStartedAtRef.current !== null) {
      setRecordingSeconds(Math.floor((Date.now() - recordingStartedAtRef.current) / 1000));
      recordingStartedAtRef.current = null;
    }
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    setRecording(false);
  };
  const play = (item: VoiceRecording) => {
    audioRef.current?.pause();
    const previous = urlsRef.current.get(item.id);
    const url = previous ?? URL.createObjectURL(item.blob);
    if (!previous) urlsRef.current.set(item.id, url);
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.onended = () => setPlayingId("");
    audio.onerror = () => setStatus("پخش این ضبط ممکن نیست.");
    setPlayingId(item.id);
    void audio.play().catch(() => { setPlayingId(""); setStatus("پخش ضبط شروع نشد."); });
  };
  const remove = async (item: VoiceRecording) => {
    if (!window.confirm(`ضبط «${item.name}» حذف شود؟`)) return;
    if (playingId === item.id) { audioRef.current?.pause(); setPlayingId(""); }
    const url = urlsRef.current.get(item.id);
    if (url) { URL.revokeObjectURL(url); urlsRef.current.delete(item.id); }
    await deleteVoiceRecording(item.id); await refresh();
  };
  const rename = async (item: VoiceRecording) => {
    const name = window.prompt("نام جدید ضبط:", item.name)?.trim();
    if (!name || name === item.name) return;
    await renameVoiceRecording(item.id, name); await refresh();
  };
  const size = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
  return <div className="relative" dir="rtl">
    <button type="button" onClick={() => { setOpen((v) => !v); void refresh(); }} aria-expanded={open}
      className={`pointer-events-auto flex size-11 shrink-0 items-center justify-center rounded-full border bg-background shadow-sm transition active:scale-95 ${recording ? "border-destructive text-destructive" : "text-foreground"}`} aria-label="باز کردن ضبط صدا" title="ضبط صدا">
      <Mic className={`size-5 ${recording ? "animate-pulse" : ""}`} />
    </button>
    {open ? <section ref={escapeScrollLock} role="dialog" aria-label={`ضبط صدای روز ${day}`} className="fixed inset-x-3 z-[85] mx-auto max-h-[60dvh] w-auto max-w-md overflow-y-auto overscroll-contain rounded-2xl border bg-background p-3 shadow-2xl" style={{ bottom: "calc(var(--bottom-nav-h) + .75rem)" }}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <b className="text-sm">ضبط صدای روز {day}</b>
        <button type="button" className="rounded-full p-2 hover:bg-foreground/10" onClick={() => setOpen(false)} aria-label="بستن"><X className="size-4" /></button>
      </div>
      <div className="mb-3 flex items-center gap-2">
        {!recording ? <button type="button" onClick={() => void start()} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground"><Mic className="size-4" /> شروع ضبط</button>
          : <button type="button" onClick={stop} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-destructive px-4 text-xs font-bold text-white"><Square className="size-4" /> پایان و ذخیره</button>}
        {recording ? <span role="timer" aria-live="off" aria-label={`مدت ضبط ${formatDuration(recordingSeconds)}`} className="inline-flex items-center gap-1.5 rounded-full border border-destructive/25 bg-destructive/10 px-3 py-2 font-mono text-sm font-bold tabular-nums text-destructive"><span className="size-2 animate-pulse rounded-full bg-destructive" /><Clock3 className="size-3.5" />{formatDuration(recordingSeconds)}</span> : null}
      </div>
      <p className="mb-3 text-[11px] leading-6 text-muted-foreground">ضبط‌ها به‌صورت محلی روی همین دستگاه نگهداری می‌شوند و تا حذف دستی باقی می‌مانند.</p>
      {status ? <p role="status" className="mb-2 rounded-lg bg-foreground/5 p-2 text-xs leading-5">{status}</p> : null}
      {items.length ? <ul className="space-y-2">{items.map((item) => <li key={item.id} className="flex items-center gap-2 rounded-xl border p-2">
        <button type="button" onClick={() => playingId === item.id ? (audioRef.current?.pause(), setPlayingId("")) : play(item)} aria-label={playingId === item.id ? "توقف" : "پخش"} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">{playingId === item.id ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
        <div className="min-w-0 flex-1"><b className="block truncate text-xs">{item.name}</b><span className="text-[11px] text-muted-foreground">{new Date(item.createdAt).toLocaleDateString("fa-IR")} · {size(item.size)}</span></div>
        <button type="button" onClick={() => void rename(item)} aria-label="تغییر نام" className="rounded-lg p-2 hover:bg-foreground/10"><Pencil className="size-3.5" /></button>
        <button type="button" onClick={() => void remove(item)} aria-label="حذف ضبط" className="rounded-lg p-2 text-destructive hover:bg-destructive/10"><Trash2 className="size-3.5" /></button>
      </li>)}</ul> : <p className="rounded-xl bg-foreground/5 p-4 text-center text-xs text-muted-foreground">هنوز ضبطی برای این روز ندارید.</p>}
    </section> : null}
  </div>;
}
