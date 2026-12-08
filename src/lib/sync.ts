import { buildBackupPayload, LAST_BACKUP_KEY, restoreBackupText } from "@/lib/backup";

const KEY = "epSyncCfg";
export type SyncCfg = { enabled: boolean; owner: string; repo: string; branch: string; path: string; token: string; lastSha: string; lastHash: string; lastAt: number; status: string };
let busy = false, paused = false, lastTry = 0;
export const isPaused = () => paused;
export const clearPaused = () => { paused = false; };

export function readSyncCfg(): SyncCfg {
  let c: Partial<SyncCfg> = {};
  try { c = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { /* ignore */ }
  const m = /^([^.]+)\.github\.io$/.exec(location.hostname);
  const seg = location.pathname.split("/").filter(Boolean)[0] || "";
  return { enabled: false, owner: m?.[1] ?? "", repo: m ? (seg && !/\./.test(seg) ? seg : location.hostname) : "", branch: "main", path: "backup.json", token: "", lastSha: "", lastHash: "", lastAt: 0, status: "", ...c };
}
export const saveSyncCfg = (c: SyncCfg) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* ignore */ } };
export const syncCfgValid = (c: SyncCfg) => !!c.token && /^[\w.-]+$/.test(c.owner) && /^[\w.-]+$/.test(c.repo) && /^[\w./-]+$/.test(c.branch) && /^[\w./-]+$/.test(c.path) && !c.path.startsWith("/") && !c.path.includes("..");
const apiPath = (c: SyncCfg) => `/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}/contents/${c.path.split("/").map(encodeURIComponent).join("/")}`;
async function gh(method: string, url: string, body?: unknown, accept?: string) {
  const c = readSyncCfg();
  return fetch(`https://api.github.com${url}`, { method, cache: "no-store", headers: { Authorization: `Bearer ${c.token}`, Accept: accept || "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
async function ghError(r: Response) {
  const messages: Record<number, string> = { 401: "توکن نامعتبر یا منقضی شده است.", 403: "توکن دسترسی کافی ندارد (Contents: Read and write لازم است) یا محدودیت نرخ فعال شده.", 404: "مخزن/شاخه پیدا نشد یا توکن به این مخزن دسترسی ندارد.", 409: "تداخل نسخه (فایل در مخزن تغییر کرده).", 429: "محدودیت نرخ گیت‌هاب فعال شده؛ کمی بعد دوباره تلاش می‌شود.", 422: "درخواست نامعتبر برای گیت‌هاب." };
  return new Error(messages[r.status] || `خطای گیت‌هاب ${r.status}`);
}
function b64(text: string) { const bytes = new TextEncoder().encode(text); let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000))); return btoa(s); }
function hash(text: string) { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0; return `${text.length}:${(h >>> 0).toString(36)}`; }
const payloadHash = (p: object) => hash(JSON.stringify({ ...p, exportedAt: "" }));
async function remoteSha(c: SyncCfg) {
  const r = await gh("GET", `${apiPath(c)}?ref=${encodeURIComponent(c.branch)}`);
  if (r.status === 404) return null;
  if (!r.ok) throw await ghError(r);
  return ((await r.json()) as { sha?: string }).sha || null;
}
export type PushResult = "pushed" | "unchanged" | "conflict" | "busy";
export async function syncPush(force = false): Promise<PushResult> {
  const c = readSyncCfg();
  if (!syncCfgValid(c)) throw new Error("تنظیمات همگام‌سازی کامل نیست.");
  if (busy) return "busy";
  busy = true;
  try {
    const payload = await buildBackupPayload();
    // Never overwrite a good remote backup with one that silently lost the audio files.
    if (payload.metadata.recordingsError) throw new Error(`فایل‌های ضبط‌شده خوانده نشدند (${payload.metadata.recordingsError})؛ برای جلوگیری از جایگزینی بکاپ سالم، ارسال انجام نشد.`);
    const h = payloadHash(payload);
    if (!force && h === c.lastHash) return "unchanged";
    const remote = await remoteSha(c);
    if (!force && remote !== null && remote !== c.lastSha) { paused = true; return "conflict"; }
    const body: Record<string, unknown> = { message: `Auto backup ${new Date().toISOString()}`, content: b64(JSON.stringify(payload)), branch: c.branch };
    if (remote) body["sha"] = remote;
    const r = await gh("PUT", apiPath(c), body);
    // 409 = the file changed between our check and the write: report a conflict, never retry blindly over it.
    if (r.status === 409) { paused = true; return "conflict"; }
    if (!r.ok) throw await ghError(r);
    const j = (await r.json()) as { content?: { sha?: string } };
    const c2 = readSyncCfg(); c2.lastSha = j.content?.sha || ""; c2.lastHash = h; c2.lastAt = Date.now(); c2.status = "ok"; saveSyncCfg(c2); paused = false;
    try { localStorage.setItem(LAST_BACKUP_KEY, String(Date.now())); } catch { /* ignore */ }
    return "pushed";
  } finally { busy = false; }
}
export async function syncPull(): Promise<"pulled" | "cancelled"> {
  const c = readSyncCfg();
  if (!syncCfgValid(c)) throw new Error("تنظیمات همگام‌سازی کامل نیست.");
  const sha = await remoteSha(c);
  if (sha === null) throw new Error("فایل بکاپ هنوز در مخزن نیست.");
  const r = await gh("GET", `${apiPath(c)}?ref=${encodeURIComponent(c.branch)}`, undefined, "application/vnd.github.raw+json");
  if (!r.ok) throw await ghError(r);
  const result = await restoreBackupText(await r.text());
  if (result === "invalid") throw new Error("فایل بکاپ مخزن معتبر نیست.");
  if (result === "cancelled") return "cancelled";
  const c2 = readSyncCfg(); c2.lastSha = sha; c2.status = "ok"; c2.lastHash = ""; saveSyncCfg(c2); paused = false;
  return "pulled";
}

export function backupStatus() {
  const last = Number(localStorage.getItem(LAST_BACKUP_KEY)) || 0; const c = readSyncCfg();
  const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
  const syncOn = !!(c.enabled && syncCfgValid(c));
  const fresh = syncOn && c.status === "ok" && c.lastAt && Date.now() - c.lastAt < 14 * 86400000;
  return { last, days, syncOn, syncAt: c.lastAt, syncStatus: c.status, ok: (days !== null && days < 14) || !!fresh };
}
/** Auto-push loop: every minute, at most every 10 min (2 min when the tab is hidden). */
export function startAutoSync(onError: (message: string) => void, onConflict: () => void) {
  if (!/^https?:$/.test(location.protocol)) return () => {};
  const tick = async (reason: "timer" | "hide") => {
    const c = readSyncCfg();
    if (!c.enabled || !syncCfgValid(c) || paused || busy || navigator.onLine === false) return;
    const gap = reason === "hide" ? 120000 : 600000;
    if (Date.now() - lastTry < gap) return; lastTry = Date.now();
    try { if ((await syncPush(false)) === "conflict") onConflict(); } catch (e) { const x = readSyncCfg(); x.status = (e as Error).message; saveSyncCfg(x); onError((e as Error).message); }
  };
  const id = window.setInterval(() => void tick("timer"), 60000);
  const vis = () => { if (document.visibilityState === "hidden") void tick("hide"); };
  document.addEventListener("visibilitychange", vis);
  return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", vis); };
}
