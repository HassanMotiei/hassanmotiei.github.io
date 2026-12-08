import { TOTAL_DAYS } from "@/lib/plan-store";
import { STORE_KEY } from "@/lib/course-store";
import { exportRecordings, replaceRecordings } from "@/lib/audio-storage";

export const FORMAT = "English Passport Complete Workspace Backup";
export const LAST_BACKUP_KEY = "englishPassportLastBackupAt";
/** Credentials that must never be written to a backup file nor wiped by a restore:
 *  the GitHub sync config, Supabase/auth sessions, and keys named token/password/secret.
 *  (The old /auth/ pattern also matched any user key that merely contained "auth".) */
export const SECRET_RE = /^epSyncCfg$|^sb-.*-auth-token|(?:^|[_.:-])(?:token|password|secret|credential)s?(?:$|[_.:-])|supabase\.auth/i;

export type BackupReport = { storageEntries: number; recordings: number; recordingsError: string | null; missingRecordingKeys: string[] };
/** Details of the latest backup / restore, so the UI can warn instead of silently claiming "complete". */
export let lastBackupReport: BackupReport | null = null;
export let lastRestoreReport: { recordingsRestored: number; recordingsSkipped: number; recordingsError: string | null; integrity: "ok" | "mismatch" | "absent" } | null = null;

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Old per-library copies (pre course-store). The "NotesSeeded_*" markers also end in NotesDB but are NOT legacy data:
 *  treating them as legacy copies made every restore of a modern backup re-run the one-time migration. */
const isLegacyLibraryKey = (key: string) => !key.startsWith("englishPassportNotesSeeded_") && (key === "englishPassportGrammarDB" || /(NotesDB|FilesDB)$/i.test(key));

async function checksum(text: string): Promise<string> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (subtle) {
      const digest = await subtle.digest("SHA-256", new TextEncoder().encode(text));
      return `sha256:${Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
    }
  } catch { /* fall through to the simple hash */ }
  let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `djb2:${text.length}:${(h >>> 0).toString(36)}`;
}
const canonicalSnapshot = (snapshot: Record<string, unknown>) => JSON.stringify(Object.keys(snapshot).sort().map((key) => [key, snapshot[key]]));

/** Every `recordingKey` referenced anywhere in the stored JSON (Speaking Studio attempts etc.). */
function referencedRecordingKeys(snapshot: Record<string, string>): string[] {
  const found = new Set<string>();
  const walk = (value: unknown) => {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) { if (k === "recordingKey" && typeof v === "string") found.add(v); else walk(v); }
  };
  for (const raw of Object.values(snapshot)) { if (raw.length < 2 || (raw[0] !== "{" && raw[0] !== "[") || !raw.includes("recordingKey")) continue; try { walk(JSON.parse(raw)); } catch { /* not JSON */ } }
  return [...found];
}

export async function buildBackupPayload() {
  const storageSnapshot: Record<string, string> = {};
  let courseState: Loose | null = null;
  try { courseState = JSON.parse(localStorage.getItem(STORE_KEY) || "null") as Loose | null; } catch { /* ignore */ }
  const legacyLibraryKey = isLegacyLibraryKey;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || SECRET_RE.test(key)) continue;
    // Once migration completed, the modern course store is canonical. Do not
    // export the old per-library copies as well; that was the source of repeat imports.
    if (courseState?.["legacyImported"] === true && legacyLibraryKey(key)) continue;
    const value = localStorage.getItem(key);
    if (value !== null) storageSnapshot[key] = value;
  }
  // A restored backup is a snapshot, not a request to auto-create starter folders.
  // Mark built-in note libraries as intentionally initialized even when empty.
  for (const key of ["englishPassportEnglishNotesDB", "englishPassportBimNotesDB", "englishPassportSubtitleFilesDB"]) {
    storageSnapshot[`englishPassportNotesSeeded_${key}`] = "1";
  }
  let recordings: Record<string, { data: string; type: string; size: number; savedAt: number }> = {};
  let recordingsError: string | null = null;
  try { recordings = await exportRecordings(); } catch (error) { recordingsError = String((error as Error)?.message || error); console.warn("Audio recordings could not be included in backup", error); }
  // Cross-check: recordings that the saved data points to but the file does not contain.
  const missingRecordingKeys = recordingsError ? [] : referencedRecordingKeys(storageSnapshot).filter((key) => !(key in recordings));
  const recordingKeys = Object.keys(recordings).sort();
  lastBackupReport = { storageEntries: Object.keys(storageSnapshot).length, recordings: recordingKeys.length, recordingsError, missingRecordingKeys };
  return {
    format: FORMAT, schemaVersion: 4, exportedAt: new Date().toISOString(), storageSnapshot, courseState, recordings,
    // Lets a restore detect a truncated/corrupted/partially-downloaded file before replacing anything.
    integrity: { algorithm: "sha256", storageSnapshot: await checksum(canonicalSnapshot(storageSnapshot)), storageEntries: Object.keys(storageSnapshot).length, recordingKeys },
    metadata: { app: "English Passport", storageEntries: Object.keys(storageSnapshot).length, recordings: recordingKeys.length, recordingsError, missingRecordingKeys },
  };
}
export async function downloadBackup() {
  const payload = await buildBackupPayload();
  if (payload.metadata.recordingsError) console.warn("Backup was created WITHOUT audio recordings:", payload.metadata.recordingsError);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `English_Passport_COMPLETE_BACKUP_${new Date().toISOString().slice(0, 10)}.json`; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  try { localStorage.setItem(LAST_BACKUP_KEY, String(Date.now())); } catch { /* ignore */ }
  return Object.keys(payload.storageSnapshot).length;
}

/** Restore any supported backup text. Returns "restored" | "cancelled" | "invalid". */
export async function restoreBackupText(text: string, confirmFn: (message: string) => boolean = (m) => window.confirm(m)): Promise<"restored" | "cancelled" | "invalid"> {
  let parsed: Loose;
  try { parsed = JSON.parse(text); } catch { return "invalid"; }
  const snapshot = parsed["storageSnapshot"] as Record<string, unknown> | undefined;
  const fallback = (parsed["courseState"] || parsed["state"]) as Loose | undefined;
  const isFull = parsed["format"] === FORMAT && !!snapshot && typeof snapshot === "object" && !Array.isArray(snapshot);
  const isLegacy = parsed["format"] === FORMAT && !!parsed["appState"] && !!parsed["grammar"]?.nodes && !!parsed["noteLibraries"];
  const isModern = !!fallback && Array.isArray(fallback["completedLessons"]);
  // The former standalone roadmap PWA exported only { app, exportVersion, state }.
  // Restore that file into the roadmap key without clearing the user's other app data.
  const legacyPlanState = (parsed["state"] || parsed) as Loose | undefined;
  const hasLegacyPlanShape = !!legacyPlanState && Array.isArray(legacyPlanState["completed"])
    && !!legacyPlanState["metrics"] && typeof legacyPlanState["metrics"] === "object"
    && !!legacyPlanState["tasks"] && typeof legacyPlanState["tasks"] === "object";
  const isLegacyPlanOnly = hasLegacyPlanShape && (
    (parsed["app"] === "English Passport PWA" && parsed["exportVersion"] === 1)
    || (Array.isArray(parsed["completed"]) && !parsed["format"] && !parsed["courseState"])
  );
  if (!isFull && !isLegacy && !isModern && !isLegacyPlanOnly) return "invalid";
  lastRestoreReport = { recordingsRestored: 0, recordingsSkipped: 0, recordingsError: null, integrity: "absent" };
  if (isFull && snapshot && typeof parsed["integrity"]?.storageSnapshot === "string") {
    const actual = await checksum(canonicalSnapshot(snapshot));
    const expected = parsed["integrity"].storageSnapshot as string;
    // Different algorithms (crypto.subtle missing) cannot be compared: treat as absent.
    if (actual.split(":")[0] === expected.split(":")[0]) {
      lastRestoreReport.integrity = actual === expected ? "ok" : "mismatch";
      if (actual !== expected && !confirmFn("هشدار: مجموع‌کنترل (checksum) این فایل با محتوای آن نمی‌خواند؛ فایل ممکن است ناقص، خراب یا دستی ویرایش‌شده باشد. با این حال بازیابی شود؟ (اطلاعات فعلی جایگزین می‌شود.)")) return "cancelled";
    }
  }
  if (isLegacyPlanOnly) {
    if (!confirmFn("این فایل شامل پشتیبان مستقل نقشه راه است. فقط اطلاعات نقشه راه جایگزین می‌شود و درس‌ها، واژگان، گرامر و سایر اطلاعات فعلی دست‌نخورده می‌مانند. ادامه می‌دهی؟")) return "cancelled";
    try {
      const current = JSON.parse(localStorage.getItem("englishPassportProgress.v1") || "null") as Loose | null;
      const incoming = legacyPlanState;
      const completedSet = new Set((incoming["completed"] as unknown[]).map(Number).filter((day) => Number.isInteger(day) && day >= 1 && day <= TOTAL_DAYS));
      const sequentialCompleted: number[] = [];
      for (let day = 1; day <= TOTAL_DAYS && completedSet.has(day); day += 1) sequentialCompleted.push(day);
      const normalized = {
        ...(current && typeof current === "object" ? current : {}),
        ...incoming,
        version: 4,
        completed: sequentialCompleted,
        metrics: incoming["metrics"] && typeof incoming["metrics"] === "object" ? incoming["metrics"] : {},
        tasks: incoming["tasks"] && typeof incoming["tasks"] === "object" ? incoming["tasks"] : {},
        notes: incoming["notes"] && typeof incoming["notes"] === "object" ? incoming["notes"] : {},
        doneAt: incoming["doneAt"] && typeof incoming["doneAt"] === "object" ? incoming["doneAt"] : {},
        dayEdits: incoming["dayEdits"] && typeof incoming["dayEdits"] === "object" ? incoming["dayEdits"] : {},
        journal: incoming["journal"] && typeof incoming["journal"] === "object" ? incoming["journal"] : {},
        tools: incoming["tools"] && typeof incoming["tools"] === "object" ? incoming["tools"] : {},
        startDate: typeof incoming["startDate"] === "string" ? incoming["startDate"] : null,
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem("englishPassportProgress.v1", JSON.stringify(normalized));
      return "restored";
    } catch { return "invalid"; }
  }
  const restoreMessage = isModern && !isFull && !isLegacy
    ? "این فایل فقط وضعیت دوره (جلسات، واژگان، گرامر و یادداشت‌های داخل Course Store) را دارد و پشتیبان کامل برنامه نیست. فقط همین بخش جایگزین می‌شود؛ نقشه راه، تنظیمات و سایر ذخیره‌ها حفظ می‌شوند. ادامه می‌دهی؟"
    : "تمام اطلاعات فعلی برنامه با اطلاعات فایل پشتیبان جایگزین می‌شود. اگر داده‌ای در این نصب وجود دارد، قبل از ادامه از آن بکاپ بگیر. بازیابی روی نصب تازه و خالی نیز پشتیبانی می‌شود. ادامه می‌دهی؟";
  if (!confirmFn(restoreMessage)) return "cancelled";
  const entries: Record<string, string> = {};
  if (isFull && snapshot) {
    for (const [k, v] of Object.entries(snapshot)) if (typeof v === "string" && !SECRET_RE.test(k)) entries[k] = v;
  } else if (isLegacy) {
    const put = (k: string, v: unknown) => { if (v !== undefined && v !== null) entries[k] = JSON.stringify(v); };
    // Some classic backups included the raw storage snapshot alongside the legacy fields.
    const legacySnapshot = parsed["storageSnapshot"];
    if (legacySnapshot && typeof legacySnapshot === "object" && !Array.isArray(legacySnapshot)) {
      for (const [key, value] of Object.entries(legacySnapshot as Record<string, unknown>)) {
        if (typeof value === "string" && !SECRET_RE.test(key)) entries[key] = value;
      }
    }
    put("englishPassportAppState", parsed["appState"]); put("englishPassportWorkspaceDashboard", parsed["dashboard"]);
    put("englishPassportWorkspaceSections", parsed["customSections"]); put("englishPassportGrammarDB", parsed["grammar"]);
    for (const lib of Object.values((parsed["noteLibraries"] || {}) as Loose)) { const k = lib?.config?.key; if (k && Array.isArray(lib.nodes)) put(k, { version: 1, nodes: lib.nodes }); }
    put("englishPassportSubtitleAlignerV1", parsed["subtitleAligner"]); put("englishPassportSubtitleAlignerSavedV1", parsed["subtitleSaved"]);
    if (parsed["leitner"]) { put("englishPassportLeitnerBox_v1", parsed["leitner"].items || []); put("englishPassportLeitnerFolders_v1", parsed["leitner"].folders || []); }
    put("englishPassportProgress.v1", parsed["epPlan300"] || parsed["epPlan180"]); put("epCardEdits_v1", parsed["epCardEdits"]); put("epCardPos_v1", parsed["epCardPos"]);
  }
  // A courseState-only file is not a complete workspace backup. Do not erase
  // roadmap, subtitle, Leitner, recordings, or settings when restoring it.
  if (isModern && !isFull && !isLegacy) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(fallback)); return "restored"; }
    catch { return "invalid"; }
  }

  // Validate the payload before clearing storage. This is important for a fresh
  // installation: an empty/malformed backup must never leave the app blank.
  if (!Object.keys(entries).length && !isModern) return "invalid";
  if (isFull) {
    const hasLegacyLibraryCopies = Object.keys(entries).some(isLegacyLibraryKey);
    let restoredCourse: Loose | null = fallback && Array.isArray(fallback["completedLessons"]) ? fallback : null;
    if (!restoredCourse && typeof entries[STORE_KEY] === "string") {
      try { const candidate = JSON.parse(entries[STORE_KEY]); if (candidate && Array.isArray(candidate.completedLessons)) restoredCourse = candidate; } catch { /* fallback remains null */ }
    }
    if (restoredCourse) {
      // If legacy copies are in the backup, run the one-time migration exactly
      // once even if its embedded courseState already had legacyImported=true.
      // The note/grammar merge is idempotent and resolves old IDs and aliases.
      entries[STORE_KEY] = JSON.stringify({ ...restoredCourse, legacyImported: hasLegacyLibraryCopies ? false : restoredCourse["legacyImported"] === true, legacyIndexedDbImported: true });
    }
  }
  if (isFull || isLegacy) {
    for (const key of ["englishPassportEnglishNotesDB", "englishPassportBimNotesDB", "englishPassportSubtitleFilesDB"]) entries[`englishPassportNotesSeeded_${key}`] = "1";
  }
  // Everything below is transactional: remember the current state, and if any write fails
  // (quota exceeded, storage blocked...) put it back instead of leaving a half-restored app.
  const previous: Array<[string, string]> = [];
  for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); const value = key === null ? null : localStorage.getItem(key); if (key !== null && value !== null) previous.push([key, value]); }
  // Credentials (sync token, login session) are never part of a backup, so a restore must keep them.
  const kept = previous.filter(([key]) => SECRET_RE.test(key));
  try {
    localStorage.clear();
    for (const [k, v] of kept) localStorage.setItem(k, v);
    for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
    if (fallback && !isFull) localStorage.setItem(STORE_KEY, JSON.stringify(fallback));
  } catch (error) {
    console.warn("Restore failed while writing; previous data is being put back", error);
    try { localStorage.clear(); for (const [k, v] of previous) localStorage.setItem(k, v); } catch (rollbackError) { console.error("Rollback failed", rollbackError); }
    return "invalid";
  }
  try {
    if (typeof indexedDB !== "undefined") {
      await new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase("EnglishPassportGrammarDB");
        request.onsuccess = () => resolve(); request.onerror = () => resolve(); request.onblocked = () => resolve();
      });
    }
  } catch { /* a blocked legacy DB must not prevent the rest of the restore */ }
  // Recordings are replaced only when the backup actually carries a `recordings` section.
  // (Older backups have none; the previous code wiped the user's local audio for them.)
  if (parsed["recordings"] && typeof parsed["recordings"] === "object" && !Array.isArray(parsed["recordings"])) {
    try {
      const result = await replaceRecordings(parsed["recordings"]);
      if (lastRestoreReport) { lastRestoreReport.recordingsRestored = result.restored; lastRestoreReport.recordingsSkipped = result.skipped; }
    } catch (error) {
      if (lastRestoreReport) lastRestoreReport.recordingsError = String((error as Error)?.message || error);
      console.warn("Audio recordings could not be restored; existing recordings were kept", error);
    }
  }
  return "restored";
}
