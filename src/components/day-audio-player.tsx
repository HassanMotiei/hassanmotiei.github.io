import { Download, FileAudio, Headphones, Headset, Minus, Plus, Pause, Play, Repeat1, Rewind, RotateCcw, FastForward, ScrollText, Settings2, SkipBack, SkipForward, Trash2, Upload, X } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { DayAudioCloudPanel, useDayAudioCloud } from "@/components/day-audio-cloud";
import { DayVoiceRecorder } from "@/components/day-voice-recorder";
import { ShadowingSettingsPanel, useShadowingSettings } from "@/components/shadowing-settings";
import { escapeScrollLock } from "@/lib/scroll-lock-escape";
import { crossedPhraseBoundary, pauseAfterCue, pauseAfterEnd, pauseAtPhrase, pauseBeforeStart, phraseBoundaries, sentenceStartAt, withParagraphFlags } from "@/lib/shadowing-pauses";
import { PLAYER_DEFAULTS, PLAYER_RATES, RATE_MAX, RATE_MIN, applyLegacyMeta, initialRate, roundRate } from "@/lib/shadowing-settings";
import type { AutoPauseMode } from "@/lib/shadowing-settings";
import type { CloudRestore } from "@/components/day-audio-cloud";
import { dayAudioPresence, deleteDayAudio, deleteDayAudioMeta, loadDayAudio, loadDayAudioMeta, loadDayTracks, requestPersistence, saveDayAudio, saveDayAudioMeta, saveDayTracks, storageEstimate } from "@/lib/day-audio-store";
import type { CustomTrack, DayAudioMeta } from "@/lib/day-audio-store";
import { BUILTIN_TRACKS, buildTrackItems, builtinTrackText, cuesToSrt, estimateCues, findCueIndex, formatClock, newCustomTrackId, parseTimingFile, wordIndexAt } from "@/lib/day-audio-transcript";
import type { Cue } from "@/lib/day-audio-transcript";

const AUDIO_NAME = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|webm|mp4)$/i;
const fmtSize = (bytes: number) => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const isLatin = (text: string) => !/[\u0600-\u06FF]/.test(text);

type TranscriptProps = { cues: Cue[]; activeIndex: number; wordIndex: number; autoScroll: boolean; visible: boolean; timed: boolean; onSeek: (cue: Cue) => void };
/** After the user scrolls by hand, auto-follow pauses for this long so it does not fight them. */
const MANUAL_SCROLL_HOLD_MS = 5000;

/** Memoised so the 10×/second time updates only re-render the sentence list when the highlighted sentence/word changes. */
const TranscriptView = memo(function TranscriptView({ cues, activeIndex, wordIndex, autoScroll, visible, timed, onSeek }: TranscriptProps) {
  const box = useRef<HTMLDivElement>(null);
  const items = useRef<Array<HTMLButtonElement | null>>([]);
  const holdUntil = useRef(0);

  const scrollToActive = useCallback((behavior: ScrollBehavior) => {
    const container = box.current, el = items.current[activeIndex];
    if (!container || !el || activeIndex < 0 || container.clientHeight === 0) return;
    // Scroll only the transcript box (scrollIntoView would also move the lesson page behind the drawer).
    const top = Math.max(0, el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2);
    if (typeof container.scrollTo === "function") container.scrollTo({ top, behavior }); else container.scrollTop = top;
  }, [activeIndex]);

  // Follow the spoken sentence (unless the user is scrolling by hand).
  useEffect(() => {
    if (!autoScroll || !visible || Date.now() < holdUntil.current) return;
    scrollToActive("smooth");
  }, [activeIndex, autoScroll, visible, scrollToActive]);
  // The drawer animates open from zero height: jump to the current sentence once it has its real size.
  useEffect(() => {
    if (!visible) return;
    const id = window.setTimeout(() => scrollToActive("auto"), 350);
    return () => window.clearTimeout(id);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const hold = () => { holdUntil.current = Date.now() + MANUAL_SCROLL_HOLD_MS; };
  if (!cues.length) return <p className="rounded-xl bg-foreground/[0.035] p-4 text-center text-sm leading-7 text-muted-foreground">متنی برای نمایش پیدا نشد. اگر این یک متن دلخواه است، متنش را در «تنظیمات» بچسبان.</p>;
  // The scroll box itself carries the height limit: a percentage max-height inside an auto-height parent resolves to "none",
  // which used to make the list grow past the clipped wrapper so it could neither auto-scroll nor be scrolled by hand.
  return <div ref={box} onWheel={hold} onTouchMove={hold} onPointerDown={hold} role="list" aria-label="متن درس" data-transcript-scroll
    className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl bg-foreground/[0.035] p-1" style={{ maxHeight: "none", WebkitOverflowScrolling: "touch", touchAction: "pan-y" }}>
    {cues.map((cue, index) => {
      const active = index === activeIndex;
      const words = active && timed ? cue.text.split(/\s+/).filter(Boolean) : null;
      return <button key={`${index}-${cue.text.slice(0, 16)}`} ref={(el) => { items.current[index] = el; }} type="button" role="listitem" onClick={() => { holdUntil.current = 0; onSeek(cue); }} dir={isLatin(cue.text) ? "ltr" : "rtl"} aria-current={active ? "true" : undefined}
        className={`block w-full rounded-lg px-3 py-2 text-start text-[15px] leading-7 transition-colors ${active ? "bg-primary/10 font-semibold text-foreground ring-1 ring-primary/30" : "text-foreground/75 hover:bg-foreground/5"}`}>
        {words ? words.map((word, wi) => <span key={wi} className={wi === wordIndex ? "rounded bg-primary/25 px-0.5" : undefined}>{word}{wi < words.length - 1 ? " " : ""}</span>) : cue.text}
      </button>;
    })}
  </div>;
});

export function DayAudioPlayer({ day, lessonSource, controlsVisible = false }: { day: number; lessonSource: string; controlsVisible?: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const urlRef = useRef<string | null>(null);
  const draggingRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [toolsExpanded, setToolsExpanded] = useState(false);
  const playerHistoryRef = useRef(false);
  const [miniHidden, setMiniHidden] = useState(false);
  const [recActive, setRecActive] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  useEffect(() => {
    // While the Leitner quick-add dialog is open, the floating launcher/+ row must not sit on top of it.
    const onState = (event: Event) => setQuickOpen(Boolean((event as CustomEvent<{ open?: boolean }>).detail?.open));
    window.addEventListener("english-passport:quick-add-state", onState);
    return () => window.removeEventListener("english-passport:quick-add-state", onState);
  }, []);
  // Buttons inside the day lesson (audio player / recorder components) open the matching tool of the dock.
  useEffect(() => {
    const onTool = (event: Event) => {
      const tool = (event as CustomEvent<{ tool?: string }>).detail?.tool;
      if (tool === "player") { setOpen(true); setMiniHidden(false); setToolsExpanded(false); }
      else if (tool === "recorder") { setToolsExpanded(true); setOpen(false); }
    };
    window.addEventListener("english-passport:open-day-tool", onTool);
    return () => window.removeEventListener("english-passport:open-day-tool", onTool);
  }, []);
  const [view, setView] = useState<"text" | "settings">("text");
  const [url, setUrl] = useState<string | null>(null);
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [meta, setMeta] = useState<DayAudioMeta>({});
  // Every day has five built-in texts (Listening, full introduction, 30 s, 1 min, 2 min) plus any number of custom ones; each has its own audio.
  const [trackId, setTrackId] = useState("listening");
  const [customTracks, setCustomTracks] = useState<CustomTrack[]>([]);
  const [registryReady, setRegistryReady] = useState(false);
  const [presence, setPresence] = useState<Record<string, boolean>>({});
  const [justAdded, setJustAdded] = useState("");
  const customRef = useRef<CustomTrack[]>([]);
  const trackIdRef = useRef("listening");
  const lessonSourceRef = useRef(lessonSource);
  useEffect(() => { trackIdRef.current = trackId; lessonSourceRef.current = lessonSource; }, [trackId, lessonSource]);
  const [status, setStatus] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const sh = useShadowingSettings();
  const settings = sh.settings;
  const [rate, setRate] = useState<number>(PLAYER_DEFAULTS.defaultRate);
  const [pausing, setPausing] = useState(false);
  const [showRemaining, setShowRemaining] = useState(false);
  const [loop, setLoop] = useState(false);
  const [repeatAll, setRepeatAll] = useState(false);
  const pauseTimerRef = useRef<number | null>(null);
  // Earlier per-text choices still apply until the user picks a mode again ("custom" is now the configured pauses).
  const legacyMode = meta.sentencePauseMode === "custom" ? "configured" : meta.sentencePauseMode;
  const pauseMode: AutoPauseMode = legacyMode ?? settings.player.autoPauseMode;
  const [seekValue, setSeekValue] = useState<number | null>(null);
  const [quota, setQuota] = useState<string>("");
  const seekRef = useRef<number | null>(null);
  const cloud = useDayAudioCloud(day, trackId);

  const setBlobUrl = useCallback((blob: Blob | null) => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = blob ? URL.createObjectURL(blob) : null;
    setUrl(urlRef.current);
    setPlaying(false); setTime(0); setDuration(0);
  }, []);

  useEffect(() => { if (sh.ready) setRate(initialRate(sh.ref.current)); }, [sh.ready, sh.ref]);

  const persistTracks = useCallback((custom: CustomTrack[], active: string) => {
    void saveDayTracks(day, { custom, active }).catch(() => setStatus("فهرست متن‌ها ذخیره نشد."));
  }, [day]);

  // 1) The day's list of texts: custom ones the user added and which one was open last.
  useEffect(() => {
    let cancelled = false;
    setRegistryReady(false); setCustomTracks([]); customRef.current = []; setTrackId("listening"); setPresence({});
    (async () => {
      let custom: CustomTrack[] = [], active = "listening";
      try {
        const saved = await loadDayTracks(day);
        if (saved) { custom = saved.custom; if (saved.active) active = saved.active; }
        else {
          // Before texts existed a day could hold one pasted custom text with its audio: keep it as a text of its own.
          const legacy = await loadDayAudioMeta(day);
          if (legacy.mode === "custom" && legacy.customText?.trim()) {
            const id = newCustomTrackId();
            const record = await loadDayAudio(day);
            if (record) { await saveDayAudio(day, record.blob, record.name, id); await saveDayAudioMeta(day, legacy, id); await deleteDayAudio(day); }
            await saveDayAudioMeta(day, { timing: null, offset: 0, customText: "" });
            custom = [{ id, title: "متن دلخواه", text: legacy.customText }]; active = id;
            await saveDayTracks(day, { custom, active });
          }
        }
      } catch { /* the list is optional: fall back to the built-in texts */ }
      if (cancelled) return;
      const available = new Set<string>([...BUILTIN_TRACKS.filter((track) => track.id === "listening" || builtinTrackText(lessonSourceRef.current, track.id).trim()).map((track) => track.id), ...custom.map((track) => track.id)]);
      customRef.current = custom; setCustomTracks(custom); setTrackId(available.has(active) ? active : "listening"); setRegistryReady(true);
    })();
    return () => { cancelled = true; };
  }, [day]);

  // 2) The chosen text's saved audio + settings (each text has its own).
  useEffect(() => {
    if (!registryReady) return;
    let cancelled = false;
    if (pauseTimerRef.current !== null) { window.clearTimeout(pauseTimerRef.current); pauseTimerRef.current = null; }
    setLoaded(false); setFile(null); setMeta({}); setStatus(""); setBlobUrl(null);
    (async () => {
      try {
        const [record, saved] = await Promise.all([loadDayAudio(day, trackId), loadDayAudioMeta(day, trackId)]);
        if (cancelled) return;
        setMeta(saved);
        if (sh.readyRef.current && !sh.ref.current.legacySeeded && (typeof saved.rate === "number" || saved.sentencePauseMode)) {
          // Carry the earlier per-text speed / pause choice over once; the old values stay untouched in storage.
          const seeded = applyLegacyMeta(sh.ref.current, saved);
          sh.update(() => seeded); setRate(initialRate(seeded));
        }
        setRepeatAll(saved.repeatAll === true);
        if (record) { setBlobUrl(record.blob); setFile({ name: record.name, size: record.size }); }
      } catch { if (!cancelled) setStatus("حافظه محلی در دسترس نیست؛ فایل فقط تا بسته‌شدن صفحه می‌ماند."); }
      finally { if (!cancelled) setLoaded(true); }
    })();
    return () => { cancelled = true; };
  }, [day, trackId, registryReady, setBlobUrl]);

  // Which texts already have audio (dots on the text chips); key lookups only, no blobs are read.
  const trackKey = customTracks.map((track) => track.id).join(",");
  useEffect(() => {
    if (!registryReady) return;
    let cancelled = false;
    void dayAudioPresence(day, [...BUILTIN_TRACKS.map((track) => track.id), ...(trackKey ? trackKey.split(",") : [])]).then((found) => { if (!cancelled) setPresence(found); });
    return () => { cancelled = true; };
  }, [day, registryReady, trackKey, file?.name, file?.size]);

  // Signed in on a new device: bring back the custom texts that this account saved for the day.
  useEffect(() => {
    if (!registryReady || !cloud.user) return;
    let cancelled = false;
    void cloud.listCustomTracks().then((remote) => {
      if (cancelled) return;
      const known = new Set(customRef.current.map((track) => track.id));
      const add = remote.filter((track) => !known.has(track.id));
      if (!add.length) return;
      const next = [...customRef.current, ...add];
      customRef.current = next; setCustomTracks(next); persistTracks(next, trackIdRef.current);
    }).catch(() => { /* optional */ });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registryReady, cloud.user?.id, day]);

  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); if (pauseTimerRef.current !== null) window.clearTimeout(pauseTimerRef.current); }, []);

  const updateMeta = useCallback((patch: DayAudioMeta) => {
    setMeta((current) => ({ ...current, ...patch }));
    void saveDayAudioMeta(day, patch, trackId).catch(() => setStatus("تنظیمات ذخیره نشد."));
  }, [day, trackId]);

  useEffect(() => {
    if (!status) return;
    const id = window.setTimeout(() => setStatus(""), 9000);
    return () => window.clearTimeout(id);
  }, [status]);

  const activeCustom = customTracks.find((track) => track.id === trackId);
  const builtinInfo = BUILTIN_TRACKS.find((track) => track.id === trackId);
  const trackLabel = activeCustom?.title ?? builtinInfo?.title ?? "متن";
  const trackList = useMemo(() => [
    ...BUILTIN_TRACKS.filter((track) => track.id === "listening" || builtinTrackText(lessonSource, track.id).trim()).map((track) => ({ id: track.id as string, label: track.label as string, title: track.title as string })),
    ...customTracks.map((track) => ({ id: track.id, label: track.title, title: track.title })),
  ], [lessonSource, customTracks]);
  const offset = meta.offset ?? 0;
  const autoScroll = meta.autoScroll !== false;
  const transcript = useMemo(() => buildTrackItems(lessonSource, trackId, activeCustom?.text ?? ""), [lessonSource, trackId, activeCustom?.text]);
  const imported = meta.timing?.cues?.length ? meta.timing.cues : null;
  const cues = useMemo(() => withParagraphFlags(imported ?? estimateCues(transcript.items, duration), transcript.items), [imported, transcript.items, duration]);
  const cuesRef = useRef(cues);
  const offsetRef = useRef(offset);
  const loopRef = useRef(loop);
  const pauseModeRef = useRef<AutoPauseMode>("off");
  const pausesRef = useRef(settings.pauses);
  const phraseDoneRef = useRef("");
  const cueIndexRef = useRef(-2);
  const rateRef = useRef(1);
  const loopActive = loop && settings.player.repeatSentence;
  useEffect(() => { cuesRef.current = cues; offsetRef.current = offset; loopRef.current = loopActive; pauseModeRef.current = pauseMode; pausesRef.current = settings.pauses; rateRef.current = rate; }, [cues, offset, loopActive, pauseMode, settings.pauses, rate]);
  useEffect(() => { if (playing) setPausing(false); }, [playing]);
  useEffect(() => { setPausing(false); }, [url]);

  const shown = seekValue ?? time;
  const activeIndex = findCueIndex(cues, shown - offset);
  const activeCue = activeIndex >= 0 ? cues[activeIndex] : undefined;
  const wordIndex = activeCue ? wordIndexAt(activeCue, shown - offset) : -1;

  // Playback rate must be re-applied whenever a new source loads (the browser resets it).
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.defaultPlaybackRate = rate; audio.playbackRate = rate;
    (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
  }, [rate, url]);

  /** Waits `seconds` (real time) and then runs `action`; the single shared timer is also what the play/pause button cancels. */
  const waitThen = useCallback((seconds: number, action: () => void) => {
    setPausing(true);
    pauseTimerRef.current = window.setTimeout(() => { pauseTimerRef.current = null; setPausing(false); action(); }, Math.max(0, seconds) * 1000);
  }, []);
  const resumePlayback = useCallback(() => { void audioRef.current?.play().catch(() => setStatus("ادامه پخش پس از مکث ممکن نشد؛ دوباره پخش را بزن.")); }, []);

  // 10 updates/second while playing: "repeat this sentence" and the Shadowing pauses (sentence / paragraph / phrase).
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      const audio = audioRef.current;
      if (!audio) return;
      const t = audio.currentTime - offsetRef.current;
      const list = cuesRef.current;
      const index = findCueIndex(list, t), cue = index >= 0 ? list[index] : undefined;
      const mode = pauseModeRef.current, pauses = pausesRef.current;
      if (cueIndexRef.current !== index) { cueIndexRef.current = index; phraseDoneRef.current = ""; }
      if (loopRef.current && cue && t >= cue.end - 0.12) {
        phraseDoneRef.current = "";
        audio.currentTime = Math.max(0, cue.start + offsetRef.current);
      } else if (mode !== "off" && cue && cue.end > cue.start && t >= cue.end - 0.08 && pauseTimerRef.current === null) {
        const next = list[index + 1];
        if (next) {
          const wait = pauseAfterCue({ mode, pauses, cue, next, paragraphEnd: cue.paragraphEnd === true, rate: rateRef.current });
          audio.currentTime = Math.max(0, cue.end + offsetRef.current); // skips silence that is already inside the audio
          audio.pause();
          waitThen(wait, () => { const current = audioRef.current; if (!current) return; current.currentTime = Math.max(0, next.start + offsetRef.current); resumePlayback(); });
        }
      } else if (cue && pauseTimerRef.current === null) {
        const hold = pauseAtPhrase(mode, pauses);
        if (hold > 0) {
          const hit = crossedPhraseBoundary(phraseBoundaries(cue), t);
          const key = `${index}:${hit}`;
          if (hit >= 0 && phraseDoneRef.current !== key) { phraseDoneRef.current = key; audio.pause(); waitThen(hold, resumePlayback); }
        }
      }
      if (!draggingRef.current) setTime(audio.currentTime);
    }, 100);
    return () => window.clearInterval(id);
  }, [playing, waitThen, resumePlayback]);

  const seekTo = useCallback((seconds: number) => {
    if (pauseTimerRef.current !== null) { window.clearTimeout(pauseTimerRef.current); pauseTimerRef.current = null; }
    setPausing(false); phraseDoneRef.current = "";
    const audio = audioRef.current;
    if (!audio) return;
    const max = Number.isFinite(audio.duration) ? audio.duration : seconds;
    audio.currentTime = Math.min(Math.max(0, seconds), max);
    setTime(audio.currentTime);
  }, []);
  const endDrag = useCallback(() => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const value = seekRef.current;
    seekRef.current = null;
    setSeekValue(null);
    if (value !== null) seekTo(value);
  }, [seekTo]);
  const play = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    // Starting from the very beginning in "configured" mode: wait the "before text" pause first (minus silence the audio already has).
    const wait = audio.currentTime < 0.25 && pauseTimerRef.current === null ? pauseBeforeStart({ mode: pauseModeRef.current, pauses: pausesRef.current, first: cuesRef.current[0], rate: rateRef.current }) : 0;
    if (wait > 0) { waitThen(wait, () => { void audioRef.current?.play().catch(() => setStatus("پخش شروع نشد؛ دوباره روی پخش بزن.")); }); return; }
    try { await audio.play(); } catch { setStatus("پخش شروع نشد؛ دوباره روی پخش بزن یا فایل دیگری انتخاب کن."); }
  }, [waitThen]);
  const toggle = useCallback(() => { const audio = audioRef.current; if (!audio) return; if (audio.paused) { if (pauseTimerRef.current !== null) { window.clearTimeout(pauseTimerRef.current); pauseTimerRef.current = null; } void play(); } else { if (pauseTimerRef.current !== null) { window.clearTimeout(pauseTimerRef.current); pauseTimerRef.current = null; } audio.pause(); } }, [play]);
  /** Applies at once to the playing audio (the effect below sets playbackRate; the file is never reloaded) and is remembered when "keep my speed" is on. */
  const changeRate = (value: number) => {
    const next = roundRate(Math.min(RATE_MAX, Math.max(RATE_MIN, value)));
    setRate(next);
    if (sh.ref.current.player.keepRate) sh.update((current) => ({ ...current, player: { ...current.player, lastRate: next } }));
  };
  const restartSentence = () => {
    const start = sentenceStartAt(cues, (audioRef.current?.currentTime ?? 0) - offset);
    if (start === null) { seekTo(0); void play(); return; }
    seekTo(start + offset); void play();
  };
  const setPauseMode = (mode: AutoPauseMode) => {
    if (pauseTimerRef.current !== null) { window.clearTimeout(pauseTimerRef.current); pauseTimerRef.current = null; setPausing(false); }
    sh.update((current) => ({ ...current, player: { ...current.player, autoPauseMode: mode } }));
    updateMeta({ sentencePauseMode: undefined }); // the older per-text choice no longer overrides the global one
  };
  const skip = (delta: number) => { const audio = audioRef.current; if (audio) seekTo(audio.currentTime + delta); };
  const jumpCue = (direction: -1 | 1) => {
    const t = (audioRef.current?.currentTime ?? 0) - offset;
    const index = findCueIndex(cues, t);
    let target: number;
    if (direction === 1) target = index >= 0 ? index + 1 : cues.findIndex((cue) => cue.start > t);
    else target = index >= 0 ? (t - cues[index]!.start > 1.5 ? index : index - 1) : 0;
    const cue = cues[Math.min(Math.max(target, 0), cues.length - 1)];
    if (cue && cue.end > 0) seekTo(cue.start + offset);
  };
  const onSeekCue = useCallback((cue: Cue) => { if (!(cue.end > 0)) return; seekTo(cue.start + offsetRef.current); void play(); }, [seekTo, play]);

  // Lock-screen / headset controls.
  useEffect(() => {
    if (!url || typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    try {
      session.metadata = new MediaMetadata({ title: `درس روز ${day} · ${trackLabel}`, artist: "English Passport" });
      session.setActionHandler("play", () => { void audioRef.current?.play(); });
      session.setActionHandler("pause", () => audioRef.current?.pause());
      session.setActionHandler("seekbackward", () => { const a = audioRef.current; if (a) a.currentTime = Math.max(0, a.currentTime - 5); });
      session.setActionHandler("seekforward", () => { const a = audioRef.current; if (a) a.currentTime += 5; });
    } catch { /* unsupported */ }
    return () => { try { (["play", "pause", "seekbackward", "seekforward"] as const).forEach((action) => session.setActionHandler(action, null)); } catch { /* ignore */ } };
  }, [url, day, trackLabel]);

  const pickAudio = async (selected: File | undefined) => {
    if (!selected) return;
    if (!selected.type.startsWith("audio/") && !AUDIO_NAME.test(selected.name)) { setStatus("این فایل صوتی نیست (mp3، m4a، wav، ogg …)."); return; }
    audioRef.current?.pause();
    setBlobUrl(selected); setFile({ name: selected.name, size: selected.size });
    try {
      await saveDayAudio(day, selected, selected.name, trackId);
      void requestPersistence();
      const estimate = await storageEstimate();
      if (estimate) setQuota(`${fmtSize(estimate.usage)} از ${fmtSize(estimate.quota)}`);
      setStatus(`فایل «${trackLabel}» ذخیره شد؛ دفعه بعد خودکار باز می‌شود.`);
      if (cloud.user && cloud.auto) {
        try { await cloud.upload(selected, selected.name, cloudSettings()); setStatus("فایل ذخیره شد و در ابر (Supabase) هم ارسال شد."); }
        catch (error) { setStatus(`ذخیره محلی انجام شد ولی ارسال به ابر نشد: ${error instanceof Error ? error.message : "خطا"}`); }
      }
    } catch { setStatus("ذخیره در حافظه ممکن نشد (احتمالاً جا کم است)؛ فایل فقط تا بسته‌شدن صفحه در دسترس است."); }
  };
  const removeAudio = async () => {
    if (!window.confirm(`فایل صوتی «${trackLabel}» از حافظه برنامه حذف شود؟`)) return;
    audioRef.current?.pause(); setBlobUrl(null); setFile(null);
    try { await deleteDayAudio(day, trackId); setStatus("فایل صوتی حذف شد."); } catch { setStatus("حذف انجام نشد."); }
  };
  /** Puts a file downloaded from Supabase into the player and the local IndexedDB copy; cloud settings only fill gaps. */
  const applyRestored = async (restored: CloudRestore) => {
    audioRef.current?.pause();
    setBlobUrl(restored.blob); setFile({ name: restored.name, size: restored.blob.size });
    const settings = { ...(restored.settings ?? {}) } as DayAudioMeta & { customTrack?: unknown };
    delete settings.customTrack; // the text itself lives in the day's list of texts, not in the audio settings
    const merged: DayAudioMeta = { ...settings, ...meta };
    if (restored.settings) setMeta(merged);
    try {
      await saveDayAudio(day, restored.blob, restored.name, trackId);
      if (restored.settings) await saveDayAudioMeta(day, merged, trackId);
    } catch { setStatus("از ابر دریافت شد ولی در حافظه محلی ذخیره نشد؛ تا بسته‌شدن صفحه پخش می‌شود."); return; }
    setStatus("فایل از ابر دریافت و روی این دستگاه ذخیره شد.");
  };
  const restoreFromCloud = async (silent: boolean) => {
    const restored = await cloud.download();
    if (!restored) { if (!silent) setStatus("برای این متن فایلی در ابر نیست."); return; }
    await applyRestored(restored);
  };
  /** Settings sent with the audio; a custom text also carries its title and text so another device can recreate it. */
  const cloudSettings = (): object => activeCustom ? { ...meta, customTrack: { title: activeCustom.title, text: activeCustom.text } } : meta;
  const uploadToCloud = async (blob?: Blob, name?: string) => {
    let source = blob, label = name ?? file?.name ?? "audio";
    if (!source) { const record = await loadDayAudio(day, trackId).catch(() => null); if (!record) throw new Error("فایل محلی برای ارسال پیدا نشد؛ دوباره انتخابش کن."); source = record.blob; label = record.name; }
    await cloud.upload(source, label, cloudSettings());
    setStatus("فایل و تنظیمات این متن در ابر ذخیره شد.");
  };
  // New device / cleared browser: if this day has no local file but the signed-in account has one in the cloud, fetch it once.
  const restoreTried = useRef("");
  useEffect(() => {
    if (!loaded || url || !cloud.user) return;
    const key = `${day}:${trackId}:${cloud.user.id}`;
    if (restoreTried.current === key) return;
    restoreTried.current = key;
    void restoreFromCloud(true).catch((error) => setStatus(error instanceof Error ? error.message : "دریافت از ابر ممکن نشد."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, url, cloud.user, day, trackId]);

  const selectTrack = (id: string) => {
    if (id === trackId) return;
    audioRef.current?.pause();
    setMiniHidden(false); setTrackId(id); setView("text");
    persistTracks(customRef.current, id);
  };
  const addCustomTrack = () => {
    const id = newCustomTrackId();
    const next = [...customRef.current, { id, title: `متن ${customRef.current.length + 1}`, text: "" }];
    customRef.current = next; setCustomTracks(next); setJustAdded(id);
    audioRef.current?.pause(); setTrackId(id); setView("settings"); persistTracks(next, id);
  };
  const updateCustomTrack = (patch: Partial<Pick<CustomTrack, "title" | "text">>) => {
    const next = customRef.current.map((track) => track.id === trackId ? { ...track, ...patch } : track);
    customRef.current = next; setCustomTracks(next); persistTracks(next, trackId);
  };
  const deleteCustomTrack = async () => {
    if (!activeCustom || !window.confirm(`متن «${activeCustom.title}» و فایل صوتی‌اش حذف شود؟`)) return;
    const id = trackId;
    audioRef.current?.pause();
    if (cloud.user && cloud.remote) { try { await cloud.remove(); } catch { /* the local delete still goes ahead */ } }
    try { await deleteDayAudio(day, id); await deleteDayAudioMeta(day, id); } catch { /* ignore */ }
    const next = customRef.current.filter((track) => track.id !== id);
    customRef.current = next; setCustomTracks(next); setTrackId("listening"); setView("text"); persistTracks(next, "listening");
    setStatus("متن حذف شد.");
  };

  const importTiming = async (selected: File | undefined) => {
    if (!selected) return;
    try {
      const parsed = parseTimingFile(await selected.text(), selected.name);
      updateMeta({ timing: { name: selected.name, cues: parsed } });
      setStatus(`زمان‌بندی «${selected.name}» با ${parsed.length} جمله اعمال شد.`);
    } catch (error) { setStatus(error instanceof Error ? error.message : "فایل زمان‌بندی خوانده نشد."); }
  };
  const exportSrt = () => {
    const blob = new Blob([cuesToSrt(cues)], { type: "application/x-subrip" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob); link.download = `day-${String(day).padStart(3, "0")}${trackId === "listening" ? "" : `-${trackId}`}.srt`;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  useEffect(() => {
    if (open && !playerHistoryRef.current) {
      playerHistoryRef.current = true;
      window.history.pushState({ ...(window.history.state || {}), englishPassportDayPlayer: true }, "", window.location.href);
    } else if (!open && playerHistoryRef.current) {
      playerHistoryRef.current = false;
      window.history.back();
    }
    const handlePopState = (event: PopStateEvent) => {
      if (playerHistoryRef.current && event.state?.englishPassportDayPlayer !== true) {
        playerHistoryRef.current = false;
        setOpen(false);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [open]);

  const timed = cues.some((cue) => cue.end > 0);
  const audioLoading = Boolean(url) && !duration;
  const btn = "inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border bg-background px-2 text-foreground transition hover:bg-foreground/5 active:scale-95 disabled:opacity-40";
  const chip = (on: boolean) => `inline-flex min-h-8 shrink-0 items-center justify-center gap-1 rounded-full border px-3 text-xs font-bold transition ${on ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-foreground/5"}`;

  const showDock = controlsVisible && !open && !quickOpen;
  const showMini = Boolean(url) && !open && !quickOpen && !miniHidden && (playing || time > 0);

  return <div dir="ltr" data-day-audio-player>
    <audio ref={audioRef} src={url ?? undefined} preload="metadata" className="hidden"
      onLoadedMetadata={(e) => { setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0); e.currentTarget.playbackRate = rate; }}
      onDurationChange={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
      onPlay={() => { setPlaying(true); setMiniHidden(false); }} onPause={() => setPlaying(false)} onEnded={(e) => {
        const audio = e.currentTarget;
        if (!repeatAll) { setPlaying(false); setTime(0); return; }
        const restart = () => { audio.currentTime = 0; void play(); };
        const wait = pauseAfterEnd({ mode: pauseModeRef.current, pauses: pausesRef.current, last: cuesRef.current[cuesRef.current.length - 1], duration: audio.duration, rate: rateRef.current });
        if (wait > 0) waitThen(wait, restart); else restart();
      }}
      onSeeked={(e) => { if (!draggingRef.current) setTime(e.currentTarget.currentTime); }}
      onError={() => { if (url) setStatus("این فایل در مرورگر پخش نمی‌شود؛ فرمت mp3 یا m4a را امتحان کن."); }} />

    {/* One fixed row above the bottom nav: launcher (right), mini-player (centre), Leitner + (left).
        It stays mounted so a running recording is never cut when the menu collapses or the player opens. */}
    <div className={`${showDock || showMini ? "grid" : "hidden"} pointer-events-none fixed inset-x-0 z-[80] grid-cols-[3rem_minmax(0,1fr)_3rem] items-end gap-2 px-3`}
      style={{ bottom: "calc(var(--bottom-nav-h) + .75rem)" }} dir="rtl" {...(showDock ? { "data-day-content-tools": "" } : {})}>
      <div className="pointer-events-auto relative flex flex-col items-center gap-2">
        <div className={`${showDock && toolsExpanded ? "flex" : "hidden"} mb-1 flex-col items-center gap-2 rounded-full border bg-background p-2 shadow-xl`}>
          <button type="button" onClick={() => { setOpen(true); setMiniHidden(false); setToolsExpanded(false); }} aria-label="باز کردن پلیر صوتی" title="پلیر صوتی" className="flex size-11 items-center justify-center rounded-full border bg-background text-foreground shadow-sm transition active:scale-95"><Headphones className="size-5" /></button>
          <DayVoiceRecorder day={day} onRecordingChange={setRecActive} />
        </div>
        <button type="button" onClick={() => setToolsExpanded((v) => !v)} aria-expanded={toolsExpanded} aria-label={toolsExpanded ? "بستن ابزارهای صوتی" : "باز کردن ابزارهای صوتی"} title="پلیر و ضبط صدا"
          className={`${showDock ? "flex" : "hidden"} relative size-12 items-center justify-center rounded-full border border-primary/30 bg-primary text-primary-foreground shadow-lg transition active:scale-95`}>
          <Headset className="size-6" strokeWidth={2.1} aria-hidden="true" />
          {recActive ? <span className="absolute right-0.5 top-0.5 size-3 animate-pulse rounded-full border-2 border-background bg-destructive" role="status" aria-label="در حال ضبط" /> : null}
        </button>
      </div>

      <div className="flex justify-center">
        {showMini ? <div role="group" aria-label="مینی‌پلیر" dir="ltr" className="pointer-events-auto flex h-12 items-center gap-0.5 rounded-full border bg-background px-1 shadow-lg">
          <button type="button" onClick={() => skip(-10)} aria-label="۱۰ ثانیه عقب" title="۱۰ ثانیه عقب" className="flex size-8 items-center justify-center rounded-full text-foreground transition hover:bg-foreground/5 active:scale-95"><Rewind className="size-4" /></button>
          <button type="button" onClick={toggle} aria-label={playing ? "توقف" : "پخش"} className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground transition active:scale-95">{playing ? <Pause className="size-5" /> : <Play className="size-5 translate-x-0.5" />}</button>
          <button type="button" onClick={() => skip(10)} aria-label="۱۰ ثانیه جلو" title="۱۰ ثانیه جلو" className="flex size-8 items-center justify-center rounded-full text-foreground transition hover:bg-foreground/5 active:scale-95"><FastForward className="size-4" /></button>
          <button type="button" onClick={() => { setOpen(true); setToolsExpanded(false); }} aria-label="باز کردن پلیر کامل" title="باز کردن پلیر" className="flex size-8 items-center justify-center rounded-full text-foreground transition hover:bg-foreground/5 active:scale-95"><FileAudio className="size-4" /></button>
          <button type="button" onClick={() => { audioRef.current?.pause(); setMiniHidden(true); }} aria-label="بستن مینی‌پلیر" title="بستن مینی‌پلیر (فایل حذف نمی‌شود)" className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-foreground/5 active:scale-95"><X className="size-4" /></button>
        </div> : null}
      </div>

      <div className="flex justify-end">
        {showDock ? <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("english-passport:quick-add", { detail: { source: `نقشه راه · روز ${day}` } }))}
          aria-label="افزودن به جعبه لایتنر" title="افزودن به جعبه لایتنر"
          className="pointer-events-auto flex size-12 items-center justify-center rounded-full border bg-background text-foreground shadow-lg transition active:scale-95">
          <Plus className="size-6" />
        </button> : null}
      </div>
    </div>

    {/* Floating sheet (same language as the recorder sheet): sits above the bottom nav, shorter than the screen, no full-page scrim. */}
    <div id="day-audio-drawer" role="region" aria-label="پلیر صوتی درس" inert={!open}
      className="pointer-events-none fixed inset-x-3 z-[85] mx-auto w-auto max-w-lg"
      style={{ bottom: "calc(var(--bottom-nav-h) + .75rem)", visibility: open ? "visible" : "hidden", opacity: open ? 1 : 0, transform: open ? "translateY(0)" : "translateY(1rem)", transition: `opacity .2s ease-out, transform .2s ease-out, visibility 0s linear ${open ? "0s" : ".2s"}` }}>
      <div ref={escapeScrollLock} dir="rtl" className="pointer-events-auto flex h-[min(70dvh,36rem)] w-full flex-col gap-2 overflow-hidden overscroll-contain rounded-2xl border bg-background p-3 shadow-2xl">
          <div className="flex items-center gap-2">
            <FileAudio className="size-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <b className="block text-sm">پلیر درس روز {day}</b>
              <span className="block truncate text-[11px] text-muted-foreground" dir="auto">{file ? `${trackLabel} · ${file.name} · ${fmtSize(file.size)}` : loaded ? `${trackLabel} · هنوز فایلی انتخاب نشده` : "در حال بارگذاری…"}</span>
            </div>
            <button type="button" className={`${btn} gap-1 text-xs font-bold`} aria-pressed={view === "settings"} onClick={() => setView(view === "text" ? "settings" : "text")}><Settings2 className="size-4" /> {view === "text" ? "تنظیمات" : "متن"}</button>
            <button type="button" className={btn} onClick={() => setOpen(false)} aria-label="بستن پلیر"><X className="size-4" /></button>
          </div>

          <div role="tablist" aria-label="متن‌های درس" className="-mx-1 flex shrink-0 gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
            {trackList.map((track) => <button key={track.id} type="button" role="tab" aria-selected={track.id === trackId} onClick={() => selectTrack(track.id)} title={track.title} className={`${chip(track.id === trackId)} max-w-[11rem] whitespace-nowrap`}>
              <span className={`size-1.5 shrink-0 rounded-full ${presence[track.id] ? "bg-current" : "border border-current opacity-40"}`} aria-hidden="true" />
              <span className="truncate">{track.label}</span>{presence[track.id] ? <span className="sr-only"> (فایل صوتی دارد)</span> : null}
            </button>)}
            <button type="button" onClick={addCustomTrack} className={`${chip(false)} whitespace-nowrap`}><Plus className="size-3.5" /> متن جدید</button>
          </div>

          {view === "text" ? (
            url ? <TranscriptView cues={cues} activeIndex={activeIndex} wordIndex={wordIndex} autoScroll={autoScroll} visible={open && view === "text"} timed={timed} onSeek={onSeekCue} />
            : <div className="flex flex-col items-center gap-3 rounded-xl bg-foreground/[0.035] p-6 text-center">
              <p className="text-sm leading-7 text-muted-foreground">فایل صوتی «{trackLabel}» را (مثلاً خروجی ttsmaker) از حافظه گوشی انتخاب کن. فقط یک بار لازم است؛ برنامه آن را برای همین متن ذخیره می‌کند.{activeCustom && !activeCustom.text.trim() ? " اول متن را در «تنظیمات» بچسبان." : ""}</p>
              <label className={`${chip(true)} min-h-11 cursor-pointer px-5 text-sm`}><Upload className="size-4" /> انتخاب فایل صوتی<input type="file" accept="audio/*,.mp3,.m4a,.wav,.aac,.ogg,.opus,.flac" className="sr-only" onChange={(e) => { void pickAudio(e.target.files?.[0]); e.target.value = ""; }} /></label>
            </div>
          ) : <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain rounded-xl bg-foreground/[0.035] p-3 text-sm">
            <section className="space-y-2">
              <h3 className="font-bold">فایل صوتی «{trackLabel}»</h3>
              <div className="flex flex-wrap gap-2">
                <label className={`${chip(true)} cursor-pointer`}><Upload className="size-3.5" /> {file ? "تغییر فایل صوتی" : "انتخاب فایل صوتی"}<input type="file" accept="audio/*,.mp3,.m4a,.wav,.aac,.ogg,.opus,.flac" className="sr-only" onChange={(e) => { void pickAudio(e.target.files?.[0]); e.target.value = ""; }} /></label>
                {file ? <button type="button" className={chip(false)} onClick={() => void removeAudio()}><Trash2 className="size-3.5" /> حذف فایل</button> : null}
              </div>
              <p className="text-xs leading-6 text-muted-foreground">فایل داخل حافظه همین مرورگر/دستگاه (IndexedDB) ذخیره می‌شود و در بکاپ برنامه نیست. {quota ? `فضای مصرفی: ${quota}.` : ""}</p>
            </section>
            <DayAudioCloudPanel cloud={cloud} hasLocal={!!file} onStatus={setStatus} onUpload={() => uploadToCloud()} onRestore={() => restoreFromCloud(false)} />
            <section className="space-y-2">
              <h3 className="font-bold">متن «{trackLabel}»</h3>
              {activeCustom ? <>
                <input value={activeCustom.title} maxLength={60} onChange={(e) => updateCustomTrack({ title: e.target.value })} onBlur={(e) => { if (!e.target.value.trim()) updateCustomTrack({ title: "متن دلخواه" }); }} aria-label="عنوان متن" placeholder="عنوان متن" className="min-h-10 w-full rounded-lg border bg-background px-3 text-sm" />
                <textarea dir="ltr" autoFocus={justAdded === trackId} value={activeCustom.text} onChange={(e) => updateCustomTrack({ text: e.target.value })} placeholder="متن دقیقی که به ttsmaker دادی را اینجا بچسبان" className="min-h-32 w-full rounded-lg border bg-background p-3 text-sm leading-7" />
                <button type="button" className={chip(false)} onClick={() => void deleteCustomTrack()}><Trash2 className="size-3.5" /> حذف این متن و صدایش</button>
              </> : <>
                {transcript.fellBack ? <p className="text-xs text-destructive">این روز Listening Script ندارد؛ جمله‌های انگلیسی درس نمایش داده می‌شود.</p> : null}
                <p className="text-xs leading-6 text-muted-foreground">این متن از خود درس خوانده می‌شود. برای متن دلخواه از «متن جدید» بالای پلیر استفاده کن.</p>
              </>}
              <p className="text-xs leading-6 text-muted-foreground">{transcript.items.length} جمله. هرچه متن با صدا یکی‌تر باشد، هایلایت دقیق‌تر است.</p>
            </section>
            <section className="space-y-2">
              <h3 className="font-bold">زمان‌بندی (Shadowing)</h3>
              <p className="text-xs leading-6 text-muted-foreground">{imported ? `زمان‌بندی واردشده: ${meta.timing?.name} (${imported.length} جمله)` : "بدون فایل زمان‌بندی، زمان هر جمله از طول کل صوت و طول جمله‌ها تخمین زده می‌شود."}</p>
              <div className="flex flex-wrap gap-2">
                <label className={`${chip(false)} cursor-pointer`}><Upload className="size-3.5" /> وارد کردن SRT / VTT / JSON<input type="file" accept=".srt,.vtt,.json,text/vtt,application/json" className="sr-only" onChange={(e) => { void importTiming(e.target.files?.[0]); e.target.value = ""; }} /></label>
                {imported ? <button type="button" className={chip(false)} onClick={() => updateMeta({ timing: null })}><Trash2 className="size-3.5" /> حذف زمان‌بندی</button> : null}
                <button type="button" className={chip(false)} disabled={!timed} onClick={exportSrt}><Download className="size-3.5" /> دانلود SRT</button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs">تنظیم هایلایت:</span>
                <button type="button" className={chip(false)} onClick={() => updateMeta({ offset: Math.round((offset - 0.5) * 10) / 10 })} aria-label="هایلایت زودتر">−۰٫۵ ث</button>
                <span className="min-w-12 text-center text-xs font-bold" dir="ltr">{offset > 0 ? "+" : ""}{offset.toFixed(1)}s</span>
                <button type="button" className={chip(false)} onClick={() => updateMeta({ offset: Math.round((offset + 0.5) * 10) / 10 })} aria-label="هایلایت دیرتر">+۰٫۵ ث</button>
                {offset ? <button type="button" className={chip(false)} onClick={() => updateMeta({ offset: 0 })}>صفر</button> : null}
              </div>
              <p className="text-xs leading-6 text-muted-foreground">اگر هایلایت از صدا جلوتر است عدد را مثبت کن؛ اگر عقب‌تر است منفی.</p>
            </section>
            <ShadowingSettingsPanel api={sh} chip={chip} onStatus={setStatus} />
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-foreground/[0.035] p-2" dir="rtl">
              <span className="text-xs font-semibold">کنترل تمرین:</span>
              <button type="button" aria-pressed={repeatAll} className={chip(repeatAll)} onClick={() => { setRepeatAll((value) => { updateMeta({ repeatAll: !value }); return !value; }); }}>تکرار کل فایل</button>
              <button type="button" aria-pressed={autoScroll} className={chip(autoScroll)} onClick={() => updateMeta({ autoScroll: !autoScroll })}><ScrollText className="size-3.5" /> دنبال‌کردن متن</button>
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-foreground/[0.035] p-2" dir="rtl">
              <span className="text-xs font-semibold">مکث بین جمله‌ها:</span>
              <button type="button" className={chip(pauseMode === "off")} aria-pressed={pauseMode === "off"} onClick={() => setPauseMode("off")}>خاموش</button>
              <button type="button" className={chip(pauseMode === "sentence")} aria-pressed={pauseMode === "sentence"} onClick={() => setPauseMode("sentence")}>به‌اندازه طول جمله</button>
              <button type="button" className={chip(pauseMode === "configured")} aria-pressed={pauseMode === "configured"} onClick={() => setPauseMode("configured")}>مکث‌های تنظیم‌شده</button>
              {pauseMode === "configured" ? <span className="w-full text-[11px] leading-5 text-muted-foreground">مدت جمله {settings.pauses.sentence}ث · پاراگراف {settings.pauses.paragraph}ث · عبارت {settings.pauses.phrase}ث (در «مکث‌های Shadowing» بالا قابل ویرایش)</span> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-foreground/[0.035] p-2" dir="rtl">
              <span className="text-xs font-semibold">سرعت پخش:</span>
              {PLAYER_RATES.map((value) => <button key={value} type="button" aria-pressed={Math.abs(rate - value) < 0.001} className={chip(Math.abs(rate - value) < 0.001)} onClick={() => changeRate(value)}>{value.toFixed(2)}×</button>)}
            </div>
          </div>}

          {status ? <p className="rounded-lg bg-foreground/[0.05] px-3 py-1.5 text-xs leading-6" role="status">{status}</p> : null}

          {url ? <div className="shrink-0 z-20 mt-auto space-y-1 border-t border-border/70 bg-background/95 px-1 pb-1 pt-1 shadow-[0_-8px_20px_rgba(0,0,0,.08)]">
            {audioLoading ? <p className="px-1 text-[11px] text-muted-foreground" role="status">در حال بارگذاری فایل صوتی…</p>
              : pausing ? <p className="px-1 text-[11px] text-primary" role="status">مکث Shadowing…</p>
              : activeCue ? <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground" dir="rtl"><span>جمله {activeIndex + 1} از {cues.length}</span><span className="min-w-0 flex-1 truncate text-end" dir="auto">{activeCue.text}</span></div> : null}
            <div className="flex items-center gap-2" dir="ltr">
              {settings.player.showCurrentTime ? <span className="w-11 text-end text-[11px] tabular-nums text-muted-foreground" aria-label="زمان سپری‌شده">{formatClock(shown)}</span> : null}
              {settings.player.showProgressBar ? <input type="range" min={0} max={duration || 0} step={0.1} value={Math.min(shown, duration || 0)} disabled={!duration} aria-label="موقعیت پخش"
                aria-valuetext={`${formatClock(shown)} از ${formatClock(duration)}`} className="h-6 min-w-0 flex-1 cursor-pointer accent-primary disabled:opacity-40"
                onPointerDown={() => {
                  draggingRef.current = true;
                  // Commit even when the finger/mouse is released outside the slider or the browser cancels the gesture.
                  window.addEventListener("pointerup", endDrag, { once: true });
                  window.addEventListener("pointercancel", endDrag, { once: true });
                }}
                onChange={(e) => { const value = Number(e.target.value); if (draggingRef.current) { seekRef.current = value; setSeekValue(value); } else seekTo(value); }}
                onBlur={endDrag} /> : <span className="flex-1" />}
              {settings.player.showTotalTime ? <button type="button" onClick={() => setShowRemaining((value) => !value)} className="w-11 text-start text-[11px] tabular-nums text-muted-foreground" aria-label={showRemaining ? "مدت باقی‌مانده (لمس برای نمایش مدت کل)" : "مدت کل (لمس برای نمایش باقی‌مانده)"}>{audioLoading ? "…" : showRemaining ? `−${formatClock(Math.max(0, duration - shown))}` : formatClock(duration)}</button> : null}
            </div>
            <div className="flex items-center justify-center gap-2" dir="ltr">
              <button type="button" className={btn} onClick={() => jumpCue(-1)} aria-label="جمله قبل" disabled={!timed}><SkipBack className="size-4" /></button>
              <button type="button" className={`${btn} gap-1 text-xs font-bold`} onClick={() => skip(-5)} aria-label="۵ ثانیه عقب"><Rewind className="size-4" />۵</button>
              <button type="button" onClick={toggle} aria-label={playing ? "توقف" : "پخش"} className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow transition active:scale-95">{playing ? <Pause className="size-6" /> : <Play className="size-6 translate-x-0.5" />}</button>
              <button type="button" className={`${btn} gap-1 text-xs font-bold`} onClick={() => skip(5)} aria-label="۵ ثانیه جلو">۵<FastForward className="size-4" /></button>
              <button type="button" className={btn} onClick={() => jumpCue(1)} aria-label="جمله بعد" disabled={!timed}><SkipForward className="size-4" /></button>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5 pb-0.5" dir="rtl">
              <div className="flex items-center gap-1" dir="ltr" role="group" aria-label="سرعت پخش">
                <button type="button" className={`${btn} min-h-8 min-w-8`} onClick={() => changeRate(rate - settings.player.rateStep)} disabled={rate <= RATE_MIN} aria-label="کاهش سرعت"><Minus className="size-3.5" /></button>
                <span className="min-w-14 text-center text-xs font-bold tabular-nums" aria-live="polite">{rate.toFixed(2)}×</span>
                <button type="button" className={`${btn} min-h-8 min-w-8`} onClick={() => changeRate(rate + settings.player.rateStep)} disabled={rate >= RATE_MAX} aria-label="افزایش سرعت"><Plus className="size-3.5" /></button>
              </div>
              {settings.player.restartSentence ? <button type="button" className={chip(false)} onClick={restartSentence} disabled={!timed} title="برگشت به ابتدای جمله جاری"><RotateCcw className="size-3.5" /> ابتدای جمله</button> : null}
              {settings.player.repeatSentence ? <button type="button" aria-pressed={loop} className={chip(loop)} onClick={() => setLoop((value) => !value)} disabled={!timed} title="تکرار جمله جاری"><Repeat1 className="size-3.5" /> تکرار جمله</button> : null}
            </div>
          </div> : null}
      </div>
    </div>
  </div>;
}
