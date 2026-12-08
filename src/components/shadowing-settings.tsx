import { Copy, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  GENERATION_DEFAULTS, GENERATION_LANGUAGES, PAUSE_DEFAULTS, PLAYER_DEFAULTS, PLAYER_RATES, RATE_STEPS, SAMPLE_RATES, SHADOWING_SETTINGS_KEY,
  DEFAULT_SETTINGS, generationSummary, loadSettings, normalizeSettings, saveSettings,
} from "@/lib/shadowing-settings";
import type { GenerationSettings, PauseSettings, PlayerSettings, ShadowingSettings } from "@/lib/shadowing-settings";

/** Shadowing settings, read after mount (the page is server-rendered) and kept in sync between tabs. update() saves immediately. */
export function useShadowingSettings() {
  const [settings, setSettings] = useState<ShadowingSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const ref = useRef<ShadowingSettings>(DEFAULT_SETTINGS);
  const readyRef = useRef(false);

  useEffect(() => {
    const loaded = loadSettings();
    ref.current = loaded; readyRef.current = true; setSettings(loaded); setReady(true);
    const onStorage = (event: StorageEvent) => { if (event.key === SHADOWING_SETTINGS_KEY) { const next = loadSettings(); ref.current = next; setSettings(next); } };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const update = useCallback((change: (current: ShadowingSettings) => ShadowingSettings) => {
    if (!readyRef.current) { ref.current = loadSettings(); readyRef.current = true; } // never overwrite stored values with defaults
    const next = normalizeSettings(change(ref.current));
    ref.current = next; setSettings(next); saveSettings(next);
  }, []);
  return { settings, ready, update, ref, readyRef };
}
export type ShadowingSettingsApi = ReturnType<typeof useShadowingSettings>;

const field = "min-h-9 rounded-lg border bg-background px-2 text-sm";

/** Number box that lets you type freely and commits on blur/Enter (the value is then clamped by the settings normaliser). */
function NumField({ label, value, step = 0.1, unit, onCommit }: { label: string; value: number; step?: number; unit?: string; onCommit: (value: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); }, [value]);
  const commit = () => { const n = Number(text.replace(",", ".")); if (text.trim() !== "" && Number.isFinite(n)) onCommit(n); else setText(String(value)); };
  return <label className="flex items-center justify-between gap-2 text-xs">
    <span>{label}</span>
    <span className="flex items-center gap-1"><input type="number" inputMode="decimal" dir="ltr" step={step} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className={`${field} w-20 text-center`} />{unit ? <span className="w-8 text-muted-foreground" dir="ltr">{unit}</span> : null}</span>
  </label>;
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="flex cursor-pointer items-start gap-2 text-xs leading-6">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1.5 size-4 shrink-0 accent-primary" />
    <span><b className="font-semibold">{label}</b>{hint ? <span className="block text-muted-foreground">{hint}</span> : null}</span>
  </label>;
}

const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <details className="group rounded-xl border bg-background/60 open:bg-background">
    <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-bold">{title}<span className="text-xs text-muted-foreground transition group-open:rotate-180" aria-hidden="true">▾</span></summary>
    <div className="space-y-2.5 border-t px-3 py-3">{children}</div>
  </details>
);

/** The three groups added to the player settings: audio generation reference, Shadowing pauses, player behaviour. */
export function ShadowingSettingsPanel({ api, chip, onStatus }: { api: ShadowingSettingsApi; chip: (on: boolean) => string; onStatus: (text: string) => void }) {
  const { settings, update } = api;
  const g = settings.generation, p = settings.pauses, pl = settings.player;
  const setG = (patch: Partial<GenerationSettings>) => update((s) => ({ ...s, generation: { ...s.generation, ...patch } }));
  const setP = (patch: Partial<PauseSettings>) => update((s) => ({ ...s, pauses: { ...s.pauses, ...patch } }));
  const setPl = (patch: Partial<PlayerSettings>) => update((s) => ({ ...s, player: { ...s.player, ...patch } }));
  const reset = (group: "generation" | "pauses" | "player") => {
    // Resets only this group; the remembered speed and everything outside the group stay as they are.
    if (group === "generation") update((s) => ({ ...s, generation: { ...GENERATION_DEFAULTS } }));
    else if (group === "pauses") update((s) => ({ ...s, pauses: { ...PAUSE_DEFAULTS } }));
    else update((s) => ({ ...s, player: { ...PLAYER_DEFAULTS, lastRate: s.player.lastRate, autoPauseMode: s.player.autoPauseMode } }));
    onStatus("مقادیر پیش‌فرض این گروه برگردانده شد.");
  };
  const copySummary = async () => {
    try { await navigator.clipboard.writeText(generationSummary(g)); onStatus("خلاصهٔ تنظیمات تولید صوت کپی شد."); } catch { onStatus("کپی انجام نشد."); }
  };
  const resetBtn = (group: "generation" | "pauses" | "player") => <button type="button" className={chip(false)} onClick={() => reset(group)}><RotateCcw className="size-3.5" /> پیش‌فرض</button>;
  const rateOptions = Array.from(new Set([...PLAYER_RATES, pl.defaultRate])).sort((a, b) => a - b);

  return <section className="space-y-2" aria-label="تنظیمات Shadowing">
    <h3 className="font-bold">تنظیمات Shadowing</h3>

    <Group title="تولید صوت (TTSMaker)">
      <p className="text-xs leading-6 text-muted-foreground">مقادیر مرجع برای ساخت فایل صوتی در سایت TTSMaker. برنامه به TTSMaker وصل نیست و این مقادیر را خودکار روی سایت اعمال نمی‌کند؛ هنگام ساخت فایل، خودت همین مقادیر را در سایت انتخاب کن. این بخش از تنظیمات پخش جداست و تغییر سرعت پلیر هرگز فایل را دوباره نمی‌سازد.</p>
      <label className="flex items-center justify-between gap-2 text-xs"><span>زبان</span>
        <select value={g.language} onChange={(e) => setG({ language: e.target.value })} className={`${field} w-44`} aria-label="زبان تولید صوت">
          {GENERATION_LANGUAGES.some((item) => item.id === g.language) ? null : <option value={g.language}>{g.language}</option>}
          {GENERATION_LANGUAGES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select></label>
      <NumField label="سرعت پایه" value={g.baseSpeed} step={0.05} unit="×" onCommit={(v) => setG({ baseSpeed: v })} />
      <NumField label="سرعت آهسته" value={g.slowSpeed} step={0.05} unit="×" onCommit={(v) => setG({ slowSpeed: v })} />
      <NumField label="سرعت طبیعی (فایل اصلی)" value={g.naturalSpeed} step={0.05} unit="×" onCommit={(v) => setG({ naturalSpeed: v })} />
      <NumField label="سرعت چالشی" value={g.challengeSpeed} step={0.05} unit="×" onCommit={(v) => setG({ challengeSpeed: v })} />
      <NumField label="Pitch (۰ = Normal)" value={g.pitch} step={1} onCommit={(v) => setG({ pitch: v })} />
      <NumField label="Volume" value={g.volume} step={5} unit="%" onCommit={(v) => setG({ volume: v })} />
      <label className="flex items-center justify-between gap-2 text-xs"><span>فرمت</span>
        <select value={g.format} onChange={(e) => setG({ format: e.target.value === "wav" ? "wav" : "mp3" })} className={`${field} w-28`} aria-label="فرمت صوتی"><option value="mp3">MP3</option><option value="wav">WAV</option></select></label>
      <label className="flex items-center justify-between gap-2 text-xs"><span>Sample Rate</span>
        <select value={g.sampleRate} onChange={(e) => setG({ sampleRate: Number(e.target.value) })} className={`${field} w-28`} aria-label="Sample Rate">{SAMPLE_RATES.map((rate) => <option key={rate} value={rate}>{(rate / 1000).toFixed(1)} kHz</option>)}</select></label>
      <p className="text-xs leading-6 text-muted-foreground">فایل اصلی را با سرعت طبیعی {g.naturalSpeed.toFixed(2)}× بساز؛ سرعت {pl.defaultRate.toFixed(2)}× فقط سرعت پیش‌فرض پخش در پلیر است.</p>
      <div className="flex flex-wrap gap-2"><button type="button" className={chip(false)} onClick={() => void copySummary()}><Copy className="size-3.5" /> کپی خلاصه</button>{resetBtn("generation")}</div>
    </Group>

    <Group title="مکث‌های Shadowing (ثانیه)">
      <NumField label="بین عبارت‌ها" value={p.phrase} unit="ث" onCommit={(v) => setP({ phrase: v })} />
      <NumField label="بین جمله‌ها" value={p.sentence} unit="ث" onCommit={(v) => setP({ sentence: v })} />
      <NumField label="بین پاراگراف‌ها" value={p.paragraph} unit="ث" onCommit={(v) => setP({ paragraph: v })} />
      <NumField label="قبل از شروع متن" value={p.beforeStart} unit="ث" onCommit={(v) => setP({ beforeStart: v })} />
      <NumField label="بعد از پایان متن" value={p.afterEnd} unit="ث" onCommit={(v) => setP({ afterEnd: v })} />
      <p className="text-xs leading-6 text-muted-foreground">این مکث‌ها وقتی اعمال می‌شوند که پایین، «مکث بین جمله‌ها» روی «مکث‌های تنظیم‌شده» باشد. سکوتی که از قبل داخل خود فایل (زمان‌بندی واردشده) هست از مکث کم می‌شود تا دوبار مکث نشود. مکث بین عبارت‌ها بر اساس تخمین محل ویرگول/نقطه‌ویرگول است؛ با فایل زمان‌بندی دقیق‌تر می‌شود. «بعد از پایان متن» پیش از شروع دوبارهٔ «تکرار کل فایل» اعمال می‌شود.</p>
      <div className="flex flex-wrap gap-2">{resetBtn("pauses")}</div>
    </Group>

    <Group title="رفتار پلیر">
      <label className="flex items-center justify-between gap-2 text-xs"><span>سرعت پیش‌فرض پخش</span>
        <select value={pl.defaultRate} onChange={(e) => setPl({ defaultRate: Number(e.target.value) })} className={`${field} w-28`} aria-label="سرعت پیش‌فرض پخش">{rateOptions.map((rate) => <option key={rate} value={rate}>{rate.toFixed(2)}×</option>)}</select></label>
      <label className="flex items-center justify-between gap-2 text-xs"><span>گام تغییر سرعت</span>
        <select value={pl.rateStep} onChange={(e) => setPl({ rateStep: Number(e.target.value) })} className={`${field} w-28`} aria-label="گام تغییر سرعت">{Array.from(new Set([...RATE_STEPS, pl.rateStep])).sort((a, b) => a - b).map((step) => <option key={step} value={step}>{step.toFixed(2)}×</option>)}</select></label>
      <Toggle label="حفظ سرعت انتخابی" hint="آخرین سرعت در همهٔ درس‌ها بازیابی می‌شود؛ اگر خاموش باشد، سرعت پیش‌فرض اعمال می‌شود." checked={pl.keepRate} onChange={(v) => setPl({ keepRate: v })} />
      <Toggle label="دکمهٔ شروع مجدد جمله" checked={pl.restartSentence} onChange={(v) => setPl({ restartSentence: v })} />
      <Toggle label="دکمهٔ تکرار جمله" checked={pl.repeatSentence} onChange={(v) => setPl({ repeatSentence: v })} />
      <Toggle label="نمایش زمان فعلی" checked={pl.showCurrentTime} onChange={(v) => setPl({ showCurrentTime: v })} />
      <Toggle label="نمایش زمان کل" checked={pl.showTotalTime} onChange={(v) => setPl({ showTotalTime: v })} />
      <Toggle label="نمایش نوار پیشرفت" checked={pl.showProgressBar} onChange={(v) => setPl({ showProgressBar: v })} />
      <div className="flex flex-wrap gap-2">{resetBtn("player")}</div>
    </Group>
  </section>;
}
