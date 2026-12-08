import { Cloud, CloudDownload, CloudUpload, LogOut, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  cloudClient, currentCloudUser, deleteDayAudioRemote, downloadDayAudio, getRemoteAudio, isCloudConfigured, listRemoteCustomTracks, onCloudUserChange,
  sendLoginCode, signOutCloud, uploadDayAudio, verifyLoginCode,
} from "@/lib/day-audio-cloud";
import type { CloudUser, RemoteAudio } from "@/lib/day-audio-cloud";

const AUTO_KEY = "epDayAudioCloudAuto";
const readAuto = () => { try { return localStorage.getItem(AUTO_KEY) !== "0"; } catch { return true; } };
const fmtSize = (bytes: number) => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : bytes ? `${Math.max(1, Math.round(bytes / 1024))} KB` : "";
const message = (error: unknown) => error instanceof Error ? error.message : "خطای ناشناخته.";

export type CloudRestore = { blob: Blob; name: string; settings: Record<string, unknown> | null };

/** Supabase Storage state for one day: login, what exists in the bucket, and upload/download/delete actions. */
export function useDayAudioCloud(day: number, track = "listening") {
  const [configured] = useState(() => isCloudConfigured());
  const [user, setUser] = useState<CloudUser | null>(null);
  const [checking, setChecking] = useState(configured);
  const [remote, setRemote] = useState<RemoteAudio | null | undefined>(undefined);
  const [busy, setBusy] = useState<"" | "login" | "upload" | "download" | "delete">("");
  const [auto, setAutoState] = useState(readAuto);

  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    void currentCloudUser().then((u) => { if (!cancelled) { setUser(u); setChecking(false); } }).catch(() => { if (!cancelled) setChecking(false); });
    const stop = onCloudUserChange((u) => { if (!cancelled) setUser(u); });
    return () => { cancelled = true; stop(); };
  }, [configured]);

  const refresh = useCallback(async () => {
    const client = cloudClient();
    if (!client || !user) { setRemote(undefined); return null; }
    try { const info = await getRemoteAudio(client, user.id, day, track); setRemote(info); return info; }
    catch { setRemote(undefined); return null; }
  }, [user, day, track]);
  useEffect(() => { setRemote(undefined); void refresh(); }, [refresh]);

  const run = async <T,>(kind: "login" | "upload" | "download" | "delete", action: () => Promise<T>): Promise<T> => {
    setBusy(kind);
    try { return await action(); } finally { setBusy(""); }
  };
  const client = () => { const c = cloudClient(); if (!c || !user) throw new Error("اول وارد حساب شو."); return { c, id: user.id }; };

  return {
    configured, user, checking, remote, busy, auto,
    setAuto: (value: boolean) => { setAutoState(value); try { localStorage.setItem(AUTO_KEY, value ? "1" : "0"); } catch { /* ignore */ } },
    sendCode: (email: string) => run("login", () => sendLoginCode(email)),
    verifyCode: (email: string, code: string) => run("login", () => verifyLoginCode(email, code)),
    signOut: () => run("login", async () => { await signOutCloud(); setRemote(undefined); }),
    refresh,
    upload: (blob: Blob, name: string, settings: object) => run("upload", async () => { const { c, id } = client(); await uploadDayAudio(c, id, day, blob, name, settings, track); await refresh(); }),
    download: (): Promise<CloudRestore | null> => run("download", async () => { const { c, id } = client(); return downloadDayAudio(c, id, day, track); }),
    remove: () => run("delete", async () => { const { c, id } = client(); await deleteDayAudioRemote(c, id, day, track); await refresh(); }),
    /** Custom texts of this day that exist in the account (to recreate them on a new device). */
    listCustomTracks: async () => { const c = cloudClient(); if (!c || !user) return []; return listRemoteCustomTracks(c, user.id, day); },
  };
}
export type DayAudioCloud = ReturnType<typeof useDayAudioCloud>;

/** The "ذخیره ابری (Supabase)" block inside the player's settings view. */
export function DayAudioCloudPanel({ cloud, hasLocal, onUpload, onRestore, onStatus }: {
  cloud: DayAudioCloud; hasLocal: boolean; onUpload: () => Promise<void>; onRestore: () => Promise<void>; onStatus: (text: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const chip = "inline-flex min-h-8 shrink-0 items-center justify-center gap-1 rounded-full border bg-background px-3 text-xs font-bold transition hover:bg-foreground/5 disabled:opacity-40";
  const field = "min-h-10 w-full rounded-lg border bg-background px-3 text-sm";
  const guard = async (action: () => Promise<unknown>) => { try { await action(); } catch (error) { onStatus(message(error)); } };

  return <section className="space-y-2" aria-label="ذخیره ابری Supabase">
    <h3 className="flex items-center gap-1.5 font-bold"><Cloud className="size-4 text-primary" /> ذخیره ابری (Supabase Storage)</h3>
    {!cloud.configured ? <p className="text-xs leading-6 text-muted-foreground">Supabase برای این نسخه از برنامه تنظیم نشده است؛ ذخیره محلی همچنان کار می‌کند.</p>
    : cloud.checking ? <p className="text-xs text-muted-foreground">در حال بررسی ورود…</p>
    : !cloud.user ? <div className="space-y-2">
      <p className="text-xs leading-6 text-muted-foreground">با ایمیل خودت وارد شو تا فایل‌های صوتی روی همه دستگاه‌هایت در دسترس باشد. یک کد ورود به ایمیلت می‌آید.</p>
      <input type="email" dir="ltr" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={field} aria-label="ایمیل" />
      {codeSent ? <input type="text" dir="ltr" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\s+/g, ""))} placeholder="کد ورود از ایمیل" className={field} aria-label="کد ورود" /> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={chip} disabled={cloud.busy !== "" || !/^\S+@\S+\.\S+$/.test(email.trim())} onClick={() => void guard(async () => { await cloud.sendCode(email); setCodeSent(true); onStatus("کد ورود به ایمیل فرستاده شد. اگر فقط لینک آمد، همان لینک را باز کن."); })}>{codeSent ? "ارسال دوباره کد" : "ارسال کد ورود"}</button>
        {codeSent ? <button type="button" className={chip} disabled={cloud.busy !== "" || code.length < 6} onClick={() => void guard(async () => { await cloud.verifyCode(email, code); setCode(""); setCodeSent(false); onStatus("وارد شدی."); })}>تأیید و ورود</button> : null}
      </div>
    </div> : <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs"><span className="min-w-0 break-all font-bold" dir="ltr">{cloud.user.email || cloud.user.id}</span>
        <button type="button" className={chip} disabled={cloud.busy !== ""} onClick={() => void guard(cloud.signOut)}><LogOut className="size-3.5" /> خروج</button></div>
      <p className="text-xs leading-6" role="status">{cloud.remote === undefined ? "وضعیت ابر نامشخص است." : cloud.remote ? `در ابر: ${cloud.remote.originalName}${cloud.remote.size ? ` · ${fmtSize(cloud.remote.size)}` : ""}` : "برای این متن فایلی در ابر نیست."}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={chip} disabled={cloud.busy !== "" || !hasLocal} onClick={() => void guard(onUpload)}><CloudUpload className="size-3.5" /> {cloud.busy === "upload" ? "در حال ارسال…" : "ارسال به ابر"}</button>
        <button type="button" className={chip} disabled={cloud.busy !== "" || !cloud.remote} onClick={() => void guard(onRestore)}><CloudDownload className="size-3.5" /> {cloud.busy === "download" ? "در حال دریافت…" : "دریافت از ابر"}</button>
        <button type="button" className={chip} disabled={cloud.busy !== "" || !cloud.remote} onClick={() => { if (window.confirm("فایل صوتی این متن از ابر حذف شود؟ (نسخه محلی می‌ماند)")) void guard(cloud.remove); }}><Trash2 className="size-3.5" /> حذف از ابر</button>
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-xs"><input type="checkbox" checked={cloud.auto} onChange={(e) => cloud.setAuto(e.target.checked)} className="size-4 accent-primary" /> بعد از انتخاب فایل، خودکار به ابر هم ارسال شود</label>
      <p className="text-xs leading-6 text-muted-foreground">اگر این متن روی این دستگاه فایل نداشته باشد و در ابر باشد، خودکار دریافت می‌شود. تنظیمات متن و زمان‌بندی هم با «ارسال به ابر» همراه فایل ذخیره می‌شود.</p>
    </div>}
  </section>;
}
