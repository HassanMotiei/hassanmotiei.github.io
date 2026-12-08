import { useCallback, useEffect, useState } from "react";

/**
 * Install helpers. The `beforeinstallprompt` event fires once, early, so it is captured at import time
 * (this module is imported by the root route) and handed to the install card whenever it is shown.
 */
type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let deferred: PromptEvent | null = null;
let installedFlag = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); deferred = event as PromptEvent; emit(); });
  window.addEventListener("appinstalled", () => { deferred = null; installedFlag = true; emit(); });
}

export type InstallCheck = { id: string; label: string; ok: boolean; detail?: string };
export type InstallEnv = { standalone: boolean; host: string; isPreviewHost: boolean };

const PREVIEW_HOST = /(^|\.)id-preview--/;

function isPreviewContext(): boolean {
  // The editor iframe and local development are not installable app origins.
  return import.meta.env.DEV || window.self !== window.top || PREVIEW_HOST.test(location.hostname);
}

export function readInstallEnv(): InstallEnv {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    standalone: Boolean(window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone === true),
    host: location.hostname,
    isPreviewHost: isPreviewContext(),
  };
}

/** What Chrome needs before it offers a real install (WebAPK → "Uninstall") instead of a home-screen shortcut ("Remove"). */
export async function runInstallChecks(): Promise<InstallCheck[]> {
  const checks: InstallCheck[] = [];
  const secure = location.protocol === "https:" || location.hostname === "localhost";
  checks.push({ id: "https", label: "آدرس امن (HTTPS)", ok: secure, detail: secure ? undefined : "نصب فقط روی آدرس https کار می‌کند." });
  const preview = isPreviewContext();
  checks.push({ id: "published", label: "نسخه منتشرشده برنامه", ok: !preview, detail: preview ? "این صفحه در پیش‌نمایش یا محیط توسعه باز شده است؛ از اینجا نصب نکن و گزینه Add to Home screen را هم انتخاب نکن. برای نصب به‌شکل برنامه، نشانی اصلیِ منتشرشده را مستقیماً در Chrome باز کن." : undefined });
  const ua = navigator.userAgent;
  const inApp = /; wv\)|FBAN|FBAV|Instagram|Telegram|Line\//i.test(ua);
  const chromeLike = /Chrome\/\d+/.test(ua) && !/EdgA|OPR\/|SamsungBrowser/.test(ua);
  checks.push({ id: "browser", label: "مرورگر Chrome (نه مرورگر داخل اپ)", ok: chromeLike && !inApp, detail: inApp ? "این صفحه داخل مرورگر یک اپ دیگر باز شده؛ آن را در Chrome باز کن." : !chromeLike ? "برای نصب واقعی روی اندروید از Chrome استفاده کن." : undefined });
  try {
    const href = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href;
    if (!href) throw new Error("لینک manifest در صفحه نیست");
    const response = await fetch(href, { cache: "no-store" });
    if (!response.ok) throw new Error(`manifest باز نشد (${response.status})`);
    const manifest = await response.json() as { name?: string; short_name?: string; start_url?: string; display?: string; icons?: Array<{ sizes?: string; purpose?: string }> };
    const sizes = (manifest.icons ?? []).filter((icon) => !icon.purpose || /any/.test(icon.purpose)).map((icon) => icon.sizes ?? "").join(" ");
    const problems = [!(manifest.name || manifest.short_name) && "نام", !manifest.start_url && "start_url", !["standalone", "fullscreen", "minimal-ui"].includes(manifest.display ?? "") && "display", !/192x192/.test(sizes) && "آیکن ۱۹۲", !/512x512/.test(sizes) && "آیکن ۵۱۲"].filter(Boolean);
    checks.push({ id: "manifest", label: "فایل manifest معتبر", ok: problems.length === 0, detail: problems.length ? `کم یا نامعتبر: ${problems.join("، ")}` : undefined });
  } catch (error) { checks.push({ id: "manifest", label: "فایل manifest معتبر", ok: false, detail: (error as Error).message }); }
  try {
    const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    const active = Boolean(registration?.active);
    checks.push({ id: "sw", label: "سرویس‌ورکر فعال", ok: active, detail: active ? undefined : preview ? "در پیش‌نمایش عمداً غیرفعال است؛ اینجا نصب انجام نده." : "فعال نیست؛ صفحه را یک‌بار کامل ببند و دوباره باز کن." });
  } catch { checks.push({ id: "sw", label: "سرویس‌ورکر فعال", ok: false, detail: "سرویس‌ورکر در این مرورگر در دسترس نیست." }); }
  return checks;
}

export function usePwaInstall() {
  const [, setTick] = useState(0);
  const [env, setEnv] = useState<InstallEnv>({ standalone: false, host: "", isPreviewHost: false });
  useEffect(() => {
    setEnv(readInstallEnv());
    const listener = () => { setEnv(readInstallEnv()); setTick((n) => n + 1); };
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  const install = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    if (!deferred) return "unavailable";
    const event = deferred;
    await event.prompt();
    const choice = await event.userChoice;
    deferred = null; emit();
    return choice.outcome;
  }, []);
  return { env, canPrompt: deferred !== null, installed: installedFlag, install };
}
