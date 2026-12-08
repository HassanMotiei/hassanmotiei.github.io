import { Cloud, Database, Download, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { downloadBackup, lastBackupReport, lastRestoreReport, restoreBackupText } from "@/lib/backup";
import { loadAppState } from "@/lib/app-state";
import { backupStatus, clearPaused, readSyncCfg, saveSyncCfg, startAutoSync, syncCfgValid, syncPull, syncPush, type SyncCfg } from "@/lib/sync";

const fmt = (t: number) => new Date(t).toLocaleString("fa-IR");
const reload = () => window.setTimeout(() => window.location.reload(), 600);

function useMounted() { const [m, setM] = useState(false); useEffect(() => setM(true), []); return m; }

export function SyncPanel({ onDone }: { onDone?: (() => void) | undefined }) {
  const mounted = useMounted();
  if (!mounted) return <div className="min-h-40" />;
  return <SyncPanelInner onDone={onDone} />;
}
function SyncPanelInner({ onDone }: { onDone?: (() => void) | undefined }) {
  const [cfg, setCfg] = useState<SyncCfg>(() => ({ ...readSyncCfg(), token: "" }));
  const [hasToken, setHasToken] = useState(() => !!readSyncCfg().token);
  const [status, setStatus] = useState(() => { const x = readSyncCfg(); return `${x.lastAt ? `آخرین ارسال موفق: ${fmt(x.lastAt)} — ` : "هنوز ارسالی انجام نشده — "}${x.status && x.status !== "ok" ? x.status : "وضعیت: سالم"}`; });
  const [conflict, setConflict] = useState(false);
  const collect = (): SyncCfg => { const old = readSyncCfg(); return { ...old, owner: cfg.owner.trim(), repo: cfg.repo.trim(), branch: cfg.branch.trim() || "main", path: cfg.path.trim() || "backup.json", token: cfg.token.trim() || old.token, enabled: cfg.enabled }; };
  const set = (name: keyof SyncCfg, value: string | boolean) => setCfg((c) => ({ ...c, [name]: value }));
  const run = async (label: string, fn: () => Promise<string>) => {
    setStatus(`${label}…`);
    try {
      const r = await fn(); const x = readSyncCfg(); x.status = "ok"; saveSyncCfg(x);
      setStatus(`✅ ${({ pushed: "ارسال شد.", unchanged: "تغییری برای ارسال نبود.", pulled: "بارگذاری شد.", cancelled: "انصراف داده شد.", conflict: "تداخل: لازم است تصمیم بگیری.", busy: "در حال انجام…" } as Record<string, string>)[r] || "انجام شد."}`);
      if (r === "conflict") setConflict(true);
      if (r === "pulled") reload();
    } catch (e) { const x = readSyncCfg(); x.status = (e as Error).message; saveSyncCfg(x); setStatus(`❌ ${(e as Error).message}`); }
  };
  const field = (name: "owner" | "repo" | "branch" | "path", label: string) => <label className="block text-xs font-bold">{label}<Input dir="ltr" className="mt-1 bg-glass-strong" value={cfg[name]} onChange={(e) => set(name, e.target.value)} /></label>;
  return <div className="space-y-3">
    <p className="text-xs leading-6 text-muted-foreground">توکن در فضای ذخیره‌سازی همین مرورگر نگهداری می‌شود و داخل فایل پشتیبان برنامه قرار نمی‌گیرد. اگر مخزن GitHub عمومی باشد، فایل بکاپی که به آن ارسال می‌کنی برای همه قابل مشاهده است؛ برای داده‌های شخصی از مخزن خصوصی استفاده کن.</p>
    {field("owner", "نام کاربری گیت‌هاب")}{field("repo", "نام مخزن")}{field("branch", "شاخه (branch)")}{field("path", "نام فایل")}
    <label className="block text-xs font-bold">توکن (Fine-grained)<Input dir="ltr" type="password" autoComplete="off" className="mt-1 bg-glass-strong" placeholder={hasToken ? "ذخیره شده — برای تغییر، توکن جدید بنویس" : "github_pat_..."} value={cfg.token} onChange={(e) => set("token", e.target.value)} /></label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cfg.enabled} onChange={(e) => set("enabled", e.target.checked)} /> ارسال خودکار تغییرات (حداکثر هر ۱۰ دقیقه)</label>
    <p className="min-h-5 text-xs" role="status">{status}</p>
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => { const x = collect(); if (x.enabled && !syncCfgValid(x)) { setStatus("❌ اطلاعات یا توکن کامل نیست."); return; } saveSyncCfg(x); clearPaused(); setHasToken(!!x.token); setCfg((c) => ({ ...c, token: "" })); setStatus("✅ تنظیمات ذخیره شد."); }}>ذخیرهٔ تنظیمات</Button>
      <Button variant="soft" onClick={() => { const x = collect(); if (!syncCfgValid(x)) { setStatus("❌ اطلاعات یا توکن کامل نیست."); return; } saveSyncCfg(x); void run("در حال ارسال", () => syncPush(false)); }}>ارسال به مخزن همین حالا</Button>
      <Button variant="soft" onClick={() => { const x = collect(); if (!syncCfgValid(x)) { setStatus("ابتدا نام مخزن، شاخه، مسیر فایل و توکن دسترسی را تکمیل کن. بکاپ عمومیِ حاوی داده شخصی عمداً غیرفعال شده است."); return; } saveSyncCfg(x); void run("در حال بارگذاری", () => syncPull()); }}>بارگذاری از مخزن</Button>
      <Button variant="destructive" onClick={() => { const x = readSyncCfg(); x.token = ""; x.enabled = false; saveSyncCfg(x); setHasToken(false); setCfg((c) => ({ ...c, token: "", enabled: false })); setStatus("✅ توکن از این دستگاه حذف شد."); }}>حذف توکن</Button>
      {onDone ? <Button variant="glass" onClick={onDone}>بستن</Button> : null}
    </div>
    <ConflictDialog open={conflict} onClose={() => setConflict(false)} />
  </div>;
}

export function ConflictDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [msg, setMsg] = useState("");
  return <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>⚠️ تداخل در بکاپ مخزن</DialogTitle></DialogHeader>
    <p className="text-sm leading-7">فایل بکاپ در مخزن از دستگاه یا زمان دیگری تغییر کرده است. برای اینکه چیزی از دست نرود، نوشتن خودکار متوقف شد. چه کنم؟</p>
    {msg ? <p className="text-sm font-bold" role="status">{msg}</p> : null}
    <div className="flex flex-wrap gap-2">
      <Button onClick={async () => { try { const r = await syncPull(); if (r === "pulled") { setMsg("✅ از مخزن بارگذاری شد."); reload(); } else setMsg("انصراف داده شد."); } catch (e) { setMsg((e as Error).message); } }}>بارگذاری از مخزن (ایمن‌تر)</Button>
      <Button variant="destructive" onClick={async () => { if (!window.confirm("بکاپ مخزن با داده‌های همین دستگاه جایگزین شود؟ نسخهٔ قبلی فقط در تاریخچهٔ گیت‌هاب می‌ماند.")) return; try { await syncPush(true); setMsg("✅ مخزن به‌روز شد."); } catch (e) { setMsg((e as Error).message); } }}>جایگزین کردن مخزن با این دستگاه</Button>
      <Button variant="soft" onClick={onClose}>بعداً</Button></div>
  </DialogContent></Dialog>;
}

export function BackupCenterDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [view, setView] = useState<"home" | "sync">("home");
  const [msg, setMsg] = useState("");
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setView("home"); setMsg(""); } }, [open]);
  const st = open ? backupStatus() : { ok: true, last: 0, days: null as number | null, syncOn: false, syncAt: 0, syncStatus: "" };
  const row = (icon: ReactNode, title: string, desc: string, onClick: () => void) => <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-xl bg-foreground/[0.04] p-3 text-right ring-1 ring-border"><span className="text-primary">{icon}</span><span className="flex-1"><b className="block">{title}</b><small className="text-muted-foreground">{desc}</small></span></button>;
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{view === "sync" ? "☁ همگام‌سازی خودکار با گیت‌هاب" : "🗄️ مرکز بکاپ و همگام‌سازی"}</DialogTitle></DialogHeader>
    {view === "sync" ? <SyncPanel onDone={() => setView("home")} /> : <div className="space-y-2">
      <div className="rounded-xl bg-foreground/[0.04] p-3 text-xs leading-7"><p>{st.ok ? "🟢 " : "🟠 "}{st.last ? `آخرین بکاپ: ${fmt(st.last)}${st.days !== null && st.days >= 1 ? ` (${st.days} روز پیش)` : ""}` : "هنوز بکاپی گرفته نشده است."}</p><p>☁ گیت‌هاب: {st.syncOn ? `فعال${st.syncAt ? ` — آخرین ارسال ${fmt(st.syncAt)}` : ""}${st.syncStatus && st.syncStatus !== "ok" ? ` — ${st.syncStatus}` : ""}` : "غیرفعال"}</p></div>
      {row(<Download />, "دریافت بکاپ کامل", "همه چیز، شامل فایل‌های ضبط‌شده Speaking، در یک فایل JSON ذخیره می‌شود.", () => { void downloadBackup().then((n) => setMsg(lastBackupReport?.recordingsError ? `⚠️ بکاپ با ${n} بخش ساخته شد، ولی ضبط‌ها خوانده نشدند و در آن نیستند: ${lastBackupReport.recordingsError}` : `بکاپ با ${n} بخش و ${lastBackupReport?.recordings ?? 0} فایل ضبط‌شده آماده شد.`)).catch((error) => setMsg(`خطا در تهیه بکاپ: ${(error as Error).message}`)); })}
      {row(<Upload />, "بازیابی بکاپ کامل", "داده‌های فعلی با فایل بکاپ جایگزین می‌شوند (قبلش تأیید می‌گیرد).", () => file.current?.click())}
      {row(<Cloud />, "همگام‌سازی با گیت‌هاب", "ارسال خودکار بکاپ به مخزن و بارگذاری از آن.", () => setView("sync"))}
      <input ref={file} hidden type="file" accept="application/json,.json" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const r = await restoreBackupText(await f.text()); setMsg(r === "restored" ? (lastRestoreReport?.recordingsError ? `بازیابی شد، ولی ضبط‌ها بازیابی نشدند (ضبط‌های قبلی حفظ شد): ${lastRestoreReport.recordingsError}` : "بازیابی شد؛ برنامه دوباره بارگذاری می‌شود.") : r === "invalid" ? "فایل پشتیبان معتبر نیست یا نوشتن داده‌ها ناموفق بود؛ اطلاعات قبلی دست‌نخورده ماند." : "انصراف داده شد."); if (r === "restored") reload(); e.target.value = ""; }} />
      {msg ? <p className="text-sm font-bold" role="status">{msg}</p> : null}
      <p className="text-xs leading-6 text-muted-foreground">بکاپ کامل شامل: کلاس زبان، گرامر، یادداشت‌ها، کتابخانهٔ زیرنویس، جدول‌های ذخیره‌شده، جعبهٔ لایتنر، نقشه راه و بخش‌های سفارشی.</p>
    </div>}
  </DialogContent></Dialog>;
}

/** Mounted once at the root: auto-sync loop, 14-day reminder, and persistent storage. */
export function BackupRuntime() {
  const [banner, setBanner] = useState("");
  const [conflict, setConflict] = useState(false);
  useEffect(() => {
    try { void navigator.storage?.persist?.(); } catch { /* ignore */ }
    const stop = startAutoSync((m) => { setBanner(`⚠️ ارسال خودکار بکاپ به گیت‌هاب ناموفق بود: ${m}`); window.setTimeout(() => setBanner(""), 12000); }, () => setConflict(true));
    const t1 = window.setTimeout(() => {
      try {
        if (Object.keys(loadAppState().seen).length < 30) return;
        const last = Number(localStorage.getItem("englishPassportLastBackupAt")) || 0;
        if (Date.now() - last > 14 * 86400000) { setBanner("🗂️ بیش از ۱۴ روز از آخرین پشتیبان‌گیری گذشته؛ یک فایل JSON پشتیبان بگیر."); window.setTimeout(() => setBanner(""), 15000); }
      } catch { /* ignore */ }
    }, 4000);
    return () => { stop(); window.clearTimeout(t1); };
  }, []);
  return <>
    {banner ? <button type="button" onClick={() => setBanner("")} className="fixed inset-x-3 top-3 z-[60] rounded-xl bg-foreground p-3 text-center text-sm font-bold text-background shadow-lg" dir="rtl">{banner}</button> : null}
    <ConflictDialog open={conflict} onClose={() => setConflict(false)} />
  </>;
}

export function BackupDotButton() {
  const [open, setOpen] = useState(false);
  const mounted = useMounted();
  const st = mounted ? backupStatus() : { ok: true };
  return <><Button variant="glass" size="icon" aria-label="مرکز بکاپ" title={st.ok ? "بکاپ به‌روز است" : "بکاپ انجام نشده یا قدیمی است"} onClick={() => setOpen(true)} className="relative"><Database /><span className={`absolute right-1 top-1 size-2 rounded-full ${st.ok ? "bg-success" : "bg-amber-500"}`} /></Button><BackupCenterDialog open={open} onOpenChange={setOpen} /></>;
}
