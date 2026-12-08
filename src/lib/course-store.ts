import { useCallback, useEffect, useState } from "react";

import { finalReview, lessons, seedGrammar, TOTAL_LESSONS, type Lesson } from "@/lib/course-data";

export type NoteItem = {
  id: string; title: string; content: string; folder: string; updatedAt: number;
  /** Tree metadata retained from the classic library. Optional for old flat notes. */
  parentId?: string | null; type?: "folder" | "note"; order?: number; libraryId?: string;
};
export type GrammarItem = {
  id: string; title: string; category: string; content: string;
  /** Tree metadata retained from the classic grammar database. */
  parentId?: string | null; type?: "folder" | "grammar"; order?: number;
};
export type SubtitleCue = { id: number; start: number; end: number; text: string };
export type SubtitleAlignedRow = { start: number; end: number; en: string; fa: string; enCount: number; faCount: number };
export type SubtitleTable = { id: string; title: string; english: string[]; persian: string[]; englishSource?: string; persianSource?: string; englishCues?: SubtitleCue[]; persianCues?: SubtitleCue[]; alignedRows?: SubtitleAlignedRow[]; updatedAt: number };
export type ActivityDay = { actions: number; reviews: number; quizAttempts: number };
export type CourseState = {
  version: 3;
  completedLessons: number[];
  currentLesson: number;
  bookmarkedWords: string[];
  reviewWords: string[];
  notes: NoteItem[];
  grammar: GrammarItem[];
  subtitles: SubtitleTable[];
  sessionEdits: Record<string, Lesson>;
  finalReviewEdit: typeof finalReview | null;
  quizBest: number;
  activity: Record<string, ActivityDay>;
  legacyImported: boolean;
  legacyIndexedDbImported: boolean;
};

export const STORE_KEY = "englishPassportModernState";
const LEGACY_APP_KEY = "englishPassportAppState";
const LEGACY_SUBTITLES_KEY = "englishPassportSubtitleAlignerSavedV1";
const LEGACY_SUBTITLE_DRAFT_KEY = "englishPassportSubtitleAlignerV1";
const LEGACY_SESSION_EDITS_KEY = "englishPassportFullSessionEdits_v1";
const LEGACY_CARD_EDITS_KEY = "epCardEdits_v1";
const LEGACY_GRAMMAR_KEY = "englishPassportGrammarDB";
const LEGACY_NOTE_KEYS = ["englishPassportEnglishNotesDB", "englishPassportBimNotesDB", "englishPassportSubtitleFilesDB"];

export const defaultCourseState: CourseState = {
  version: 3,
  completedLessons: [],
  currentLesson: 1,
  bookmarkedWords: [],
  reviewWords: [],
  notes: [],
  grammar: seedGrammar,
  subtitles: [],
  sessionEdits: {},
  finalReviewEdit: null,
  quizBest: 0,
  activity: {},
  legacyImported: false,
  legacyIndexedDbImported: false,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
const isObj = (value: unknown): value is Loose => !!value && typeof value === "object" && !Array.isArray(value);
const num = (value: unknown) => Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))) : 0;
const validLesson = (value: unknown) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= TOTAL_LESSONS;
const safeArray = <T,>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];

export function todayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function normalizeLessonEdit(raw: unknown, base: Lesson): Lesson | null {
  if (!isObj(raw)) return null;
  const sections = Array.isArray(raw.sections) ? raw.sections : Array.isArray(raw.cats) ? raw.cats.map((category: Loose) => ({
    name: String(category?.name || "بخش بدون عنوان"),
    grammar: String(category?.grammar || ""),
    items: safeArray<Loose>(category?.items).filter(isObj).map((item) => ({
      en: String(item.en || ""), fa: String(item.fa || ""),
      ...(item.reply ? { reply: String(item.reply) } : {}),
      ...(item.note ? { note: String(item.note) } : {}),
    })),
  })) : null;
  if (!sections) return null;
  return {
    ...base,
    ...raw,
    id: base.id,
    legacyId: base.legacyId,
    title: String(raw.title || base.title),
    topic: String(raw.topic || raw.title || base.topic),
    subtitleFa: String(raw.subtitleFa || raw.descriptionFa || base.subtitleFa),
    proverbEn: String(raw.proverbEn || raw.proverb || base.proverbEn),
    proverbFa: String(raw.proverbFa || raw.proverbTranslation || base.proverbFa),
    overview: String(raw.overview || raw.description || base.overview),
    sections: sections.map((section: Loose) => ({ name: String(section.name || ""), grammar: String(section.grammar || ""), items: safeArray(section.items) })),
    summary: String(raw.summary || base.summary),
    vocabulary: base.vocabulary,
  } as Lesson;
}

function normalizeFinalReviewEdit(raw: unknown): typeof finalReview | null {
  if (!isObj(raw)) return null;
  const sourceSections = Array.isArray(raw.sections) ? raw.sections : Array.isArray(raw.cats) ? raw.cats.map((category: Loose) => ({
    name: String(category?.name || "بخش بدون عنوان"), grammar: String(category?.grammar || ""),
    items: safeArray<Loose>(category?.items).filter(isObj).map((item) => ({ en: String(item.en || ""), fa: String(item.fa || ""), ...(item.reply ? { reply: String(item.reply) } : {}), ...(item.note ? { note: String(item.note) } : {}) })),
  })) : null;
  if (!sourceSections) return null;
  return {
    ...finalReview, ...raw,
    title: String(raw.title || finalReview.title), topic: String(raw.topic || raw.title || finalReview.topic),
    subtitleFa: String(raw.subtitleFa || raw.descriptionFa || finalReview.subtitleFa),
    proverbEn: String(raw.proverbEn || raw.proverb || finalReview.proverbEn),
    proverbFa: String(raw.proverbFa || raw.proverbTranslation || finalReview.proverbFa),
    overview: String(raw.overview || raw.description || finalReview.overview),
    sections: sourceSections.map((section: Loose) => ({ name: String(section.name || ""), grammar: String(section.grammar || ""), items: safeArray(section.items).filter(isObj).map((item) => ({ en: String(item.en || ""), fa: String(item.fa || ""), ...(item.reply ? { reply: String(item.reply) } : {}), ...(item.note ? { note: String(item.note) } : {}) })) })),
  } as typeof finalReview;
}


/** Canonical identifiers for the three built-in libraries and legacy aliases. */
export function canonicalLibraryId(value: unknown): string {
  const raw = String(value || "notes-main").trim();
  const key = raw.toLocaleLowerCase();
  if (["bim", "bimlibrary", "englishpassportbimnotesdb", "englishpassport_bimnotesdb"].includes(key)) return "englishPassportBimNotesDB";
  if (["subtitlelibrary", "subtitlefiles", "englishpassportsubtitlefilesdb"].includes(key)) return "englishPassportSubtitleFilesDB";
  if (["english", "englishnotes", "englishpassportenglishnotesdb"].includes(key)) return "englishPassportEnglishNotesDB";
  if (["main", "notes-main", "englishpassportnotesdb"].includes(key)) return "notes-main";
  return raw;
}

const normalizeNoteText = (value: unknown) => String(value || "")
  .replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ")
  .split("\n").map((line) => line.replace(/[ \t]+$/g, "")).join("\n").trim();
const normalizeNoteTitle = (value: unknown) => String(value || "")
  .normalize("NFKC").replace(/[\u200c\u200f\u202a-\u202e]/g, "")
  .replace(/\s+/g, " ").trim().toLocaleLowerCase();

/**
 * Merge copies from the modern store and legacy per-library stores. Identity is
 * library + full folder path + node type + normalized title. Content is merged
 * losslessly when two copies differ, so a restore cannot silently discard edits.
 */
export function dedupeNoteItems(items: NoteItem[], libraryAliases: Record<string, string> = {}): NoteItem[] {
  const validItems = items.filter((item): item is NoteItem => !!item && typeof item.id === "string" && !!item.id.trim());
  const rootNames = new Map<string, Set<string>>();
  validItems.filter((item) => !item.parentId && item.type === "folder").forEach((item) => {
    const library = canonicalLibraryId(libraryAliases[item.libraryId || ""] || item.libraryId);
    if (!rootNames.has(library)) rootNames.set(library, new Set());
    rootNames.get(library)!.add(normalizeNoteTitle(item.title));
  });
  const rootSignatureOwner = new Map<string, string>(); const inferredAliases: Record<string, string> = { ...libraryAliases };
  for (const [library, names] of rootNames) {
    // A single top-level root with the same title in two differently named
    // custom library IDs is a legacy duplicate library, not a second workspace.
    if (names.size !== 1) continue;
    const signature = [...names][0]!;
    const existing = rootSignatureOwner.get(signature);
    if (existing) inferredAliases[library] = existing;
    else rootSignatureOwner.set(signature, library);
  }
  const source = validItems.map((item) => ({
    ...item,
    title: String(item.title || "یادداشت بدون عنوان").trim(),
    content: String(item.content || ""),
    libraryId: canonicalLibraryId(inferredAliases[item.libraryId || ""] || item.libraryId),
    parentId: item.parentId || null,
    type: item.type === "folder" ? "folder" as const : "note" as const,
  }));
  const byId = new Map(source.map((item) => [item.id, item]));
  const pathOf = (item: NoteItem, seen = new Set<string>()): string[] => {
    if (seen.has(item.id)) return [normalizeNoteTitle(item.title)];
    seen.add(item.id);
    const parent = item.parentId ? byId.get(item.parentId) : undefined;
    return parent ? [...pathOf(parent, seen), normalizeNoteTitle(item.title)] : [normalizeNoteTitle(item.title)];
  };
  const depth = (item: NoteItem) => pathOf(item).length;
  const ordered = [...source].sort((a, b) => depth(a) - depth(b) || (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
  const buckets = new Map<string, NoteItem>();
  const aliases = new Map<string, string>();
  const result: NoteItem[] = [];
  for (const item of ordered) {
    const library = canonicalLibraryId(item.libraryId);
    const path = pathOf(item).join("/");
    const type = item.type === "folder" ? "folder" : "note";
    const identity = `${library}\u0000${path}\u0000${type}\u0000${normalizeNoteTitle(item.title)}`;
    const previous = buckets.get(identity);
    if (!previous) {
      const stored = { ...item, libraryId: library };
      buckets.set(identity, stored); result.push(stored); continue;
    }
    aliases.set(item.id, previous.id);
    const oldContent = normalizeNoteText(previous.content);
    const newContent = normalizeNoteText(item.content);
    if (!oldContent && newContent) {
      previous.content = item.content;
      previous.updatedAt = Math.max(Number(previous.updatedAt) || 0, Number(item.updatedAt) || 0);
    } else if (newContent && oldContent && newContent !== oldContent) {
      const oldNorm = oldContent.toLocaleLowerCase(); const newNorm = newContent.toLocaleLowerCase();
      if (oldNorm.includes(newNorm)) { /* previous already contains the imported copy */ }
      else if (newNorm.includes(oldNorm)) { previous.content = item.content; }
      else {
        const pieces = [previous.content.trim(), item.content.trim()].filter(Boolean);
        const unique = pieces.filter((value, index) => pieces.findIndex((other) => normalizeNoteText(other) === normalizeNoteText(value)) === index);
        previous.content = unique.join("\n\n---\n\n### متن دیگر از نسخه پشتیبان\n\n");
      }
      previous.updatedAt = Math.max(Number(previous.updatedAt) || 0, Number(item.updatedAt) || 0);
    } else {
      previous.updatedAt = Math.max(Number(previous.updatedAt) || 0, Number(item.updatedAt) || 0);
    }
    previous.order = Math.min(Number(previous.order ?? item.order ?? 0), Number(item.order ?? previous.order ?? 0));
  }
  const resolve = (id: string | null | undefined) => {
    let value = id || null; const visited = new Set<string>();
    while (value && aliases.has(value) && !visited.has(value)) { visited.add(value); value = aliases.get(value) || null; }
    return value;
  };
  return result.map((item) => ({ ...item, parentId: resolve(item.parentId) }));
}

/** Merge repeated grammar tree nodes imported from localStorage and IndexedDB. */
export function dedupeGrammarItems(items: GrammarItem[]): GrammarItem[] {
  const source = items.filter((item) => item && typeof item.id === "string" && item.id.trim());
  const byId = new Map(source.map((item) => [item.id, item]));
  const titleKey = (value: unknown) => String(value || "").normalize("NFKC").replace(/[\u200c\u200f\u202a-\u202e]/g, "").replace(/\s+/g, " ").trim().toLocaleLowerCase();
  const pathOf = (item: GrammarItem, seen = new Set<string>()): string[] => {
    if (seen.has(item.id)) return [titleKey(item.title)];
    seen.add(item.id); const parent = item.parentId ? byId.get(item.parentId) : undefined;
    return parent ? [...pathOf(parent, seen), titleKey(item.title)] : [titleKey(item.title)];
  };
  const ordered = [...source].sort((a, b) => pathOf(a).length - pathOf(b).length || (a.order ?? 0) - (b.order ?? 0));
  const buckets = new Map<string, GrammarItem>(); const aliases = new Map<string, string>(); const result: GrammarItem[] = [];
  for (const item of ordered) {
    const type = item.type === "folder" ? "folder" : "grammar";
    const identity = `${pathOf(item).join("/")}\u0000${type}\u0000${titleKey(item.title)}`;
    const existing = buckets.get(identity);
    if (!existing) { const stored = { ...item }; buckets.set(identity, stored); result.push(stored); continue; }
    aliases.set(item.id, existing.id);
    const oldText = normalizeNoteText(existing.content); const newText = normalizeNoteText(item.content);
    if (!oldText && newText) existing.content = item.content;
    else if (newText && oldText && newText !== oldText && !oldText.toLocaleLowerCase().includes(newText.toLocaleLowerCase())) {
      if (newText.toLocaleLowerCase().includes(oldText.toLocaleLowerCase())) existing.content = item.content;
      else existing.content = [existing.content.trim(), item.content.trim()].filter(Boolean).join("\n\n---\n\n### متن دیگر از منبع دیگر\n\n");
    }
    existing.order = Math.min(Number(existing.order ?? item.order ?? 0), Number(item.order ?? existing.order ?? 0));
  }
  const resolve = (id: string | null | undefined) => { let value = id || null; const seen = new Set<string>(); while (value && aliases.has(value) && !seen.has(value)) { seen.add(value); value = aliases.get(value) || null; } return value; };
  return result.map((item) => ({ ...item, parentId: resolve(item.parentId) }));
}

function dedupeByKey<T>(items: T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => { const key = keyOf(item); if (!key || seen.has(key)) return false; seen.add(key); return true; });
}

function migrate(raw: unknown): CourseState | null {
  if (!isObj(raw) || !Array.isArray(raw.completedLessons)) return null;
  const p = raw as Partial<CourseState> & Loose;
  const completed = safeArray<number>(p.completedLessons).filter(validLesson);
  const seeded = completed.length === 32 && completed.every((n, i) => n === i + 1) && p.currentLesson === 33;
  const sessionEdits: Record<string, Lesson> = {};
  if (isObj(p.sessionEdits)) Object.entries(p.sessionEdits).forEach(([id, value]) => {
    const base = lessons.find((lesson) => String(lesson.legacyId) === id || String(lesson.id) === id);
    if (base) { const normalized = normalizeLessonEdit(value, base); if (normalized) sessionEdits[String(base.id)] = normalized; }
  });
  return {
    ...defaultCourseState,
    ...p,
    version: 3,
    completedLessons: seeded ? [] : [...new Set(completed)],
    currentLesson: seeded || !validLesson(p.currentLesson) ? 1 : Number(p.currentLesson),
    bookmarkedWords: safeArray<string>(p.bookmarkedWords),
    reviewWords: safeArray<string>(p.reviewWords),
    notes: dedupeNoteItems(safeArray<NoteItem>(p.notes)),
    grammar: dedupeGrammarItems(Array.isArray(p.grammar) ? p.grammar : seedGrammar),
    subtitles: dedupeByKey(safeArray<SubtitleTable>(p.subtitles), (item) => {
      const rows = (Array.isArray(item.alignedRows) ? item.alignedRows : []).map((row) => `${row.start}|${row.end}|${row.en}|${row.fa}`).join("\n");
      return `${String(item.title || "").trim().toLocaleLowerCase()}|${String(item.englishSource || "")}|${String(item.persianSource || "")}|${rows || `${(Array.isArray(item.english) ? item.english : []).join("\n")}|${(Array.isArray(item.persian) ? item.persian : []).join("\n")}`}`;
    }),
    sessionEdits,
    finalReviewEdit: normalizeFinalReviewEdit(p.finalReviewEdit),
    activity: isObj(p.activity) ? p.activity as CourseState["activity"] : {},
    legacyImported: Number(p.version) >= 3 && p.legacyImported === true,
    legacyIndexedDbImported: p.legacyIndexedDbImported === true,
  };
}

/** One-time, additive migration from the classic HTML app. Existing modern data wins. */
function importLegacy(state: CourseState): CourseState {
  if (state.legacyImported) {
    // A previous app version imported lesson edits but did not retain the special "final" editor entry.
    // Recover that one independently without replaying the rest of the legacy migration.
    if (!state.finalReviewEdit) {
      try {
        const edits = JSON.parse(window.localStorage.getItem(LEGACY_SESSION_EDITS_KEY) || "null");
        if (isObj(edits) && isObj(edits.final)) {
          const finalReviewEdit = normalizeFinalReviewEdit(edits.final);
          if (finalReviewEdit) return { ...state, finalReviewEdit };
        }
      } catch { /* ignore malformed legacy final-review edit */ }
    }
    return state;
  }
  const next: CourseState = { ...state, legacyImported: true, sessionEdits: { ...state.sessionEdits } };
  try {
    const app = JSON.parse(window.localStorage.getItem(LEGACY_APP_KEY) || "null");
    if (isObj(app)) {
      const seenLegacyIds = new Set(Object.keys(isObj(app.seen) ? app.seen : {}).map((key) => key.split("::")[0]));
      const seenModernIds = lessons.filter((lesson) => seenLegacyIds.has(String(lesson.legacyId))).map((lesson) => lesson.id);
      if (seenModernIds.length && next.completedLessons.length === 0 && next.currentLesson === 1) next.currentLesson = Math.max(...seenModernIds);
      if (isObj(app.activity) && isObj(app.activity.days)) {
        for (const [day, value] of Object.entries(app.activity.days)) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !isObj(value) || next.activity[day]) continue;
          next.activity[day] = { actions: num(value.actions), reviews: num(value.reviews), quizAttempts: num(value.quizAttempts) };
        }
      }
      if (isObj(app.favorites)) {
        const words = Object.keys(app.favorites).filter((key) => app.favorites[key] && key.startsWith("dict::")).map((key) => key.slice(6));
        next.bookmarkedWords = [...new Set([...next.bookmarkedWords, ...words])];
      }
    }
  } catch { /* keep other imported state */ }

  try {
    const legacyGrammar = JSON.parse(window.localStorage.getItem(LEGACY_GRAMMAR_KEY) || "null");
    if (isObj(legacyGrammar) && Array.isArray(legacyGrammar.nodes) && legacyGrammar.nodes.length) {
      const nodes = legacyGrammar.nodes.filter(isObj);
      const byId = new Map<string, Loose>(nodes.map((node: Loose) => [String(node.id), node] as [string, Loose]));
      const categoryPath = (node: Loose) => {
        const parents: string[] = []; let parent = node.parentId; const visited = new Set<string>();
        while (parent != null && !visited.has(String(parent))) {
          visited.add(String(parent)); const parentNode = byId.get(String(parent));
          if (!parentNode) break;
          if (parentNode.type === "folder") parents.push(String(parentNode.title || "پوشه"));
          parent = parentNode.parentId;
        }
        return ["گرامر قدیمی", ...parents.reverse()].join(" / ");
      };
      const migrated = nodes.map((node: Loose, index: number) => ({
        id: `legacy-grammar-${String(node.id || index)}`,
        title: String(node.title || "بدون عنوان"),
        category: categoryPath(node),
        content: String(node.content || ""),
        parentId: node.parentId == null ? null : `legacy-grammar-${String(node.parentId)}`,
        type: node.type === "folder" ? "folder" as const : "grammar" as const,
        order: Number.isFinite(Number(node.order)) ? Number(node.order) : index,
      }));
      const existing = new Set(next.grammar.map((item) => item.id));
      next.grammar = dedupeGrammarItems([...next.grammar, ...migrated.filter((item: GrammarItem) => !existing.has(item.id))]);
    }
  } catch { /* ignore malformed legacy grammar data */ }

  const noteKeys = new Set(LEGACY_NOTE_KEYS);
  let customWorkspaceConfigs: Loose[] = [];
  const libraryAliases: Record<string, string> = {};
  const normalizedLibraryTitle = (value: unknown) => String(value || "").normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase();
  try {
    const configs = JSON.parse(window.localStorage.getItem("englishPassportWorkspaceSections") || "[]");
    if (Array.isArray(configs)) {
      const byTitle = new Map<string, Loose>();
      for (const config of configs.filter(isObj)) {
        if (typeof config.key !== "string") continue;
        const canonical = canonicalLibraryId(config.key);
        const titleKey = normalizedLibraryTitle(config.title || config.faTitle);
        const existing = byTitle.get(`${canonical}::${titleKey}`) || byTitle.get(`${canonical}::`);
        if (existing) { libraryAliases[config.key] = existing.key; continue; }
        const normalized = { ...config, key: canonical };
        byTitle.set(`${canonical}::${titleKey}`, normalized);
        if (["englishPassportBimNotesDB", "englishPassportEnglishNotesDB", "englishPassportSubtitleFilesDB"].includes(canonical)) byTitle.set(`${canonical}::`, normalized);
        libraryAliases[config.key] = canonical;
      }
      customWorkspaceConfigs = [...new Map([...byTitle.values()].map((config: Loose) => [config.key, config])).values()];
      customWorkspaceConfigs.forEach((config: Loose) => { if (typeof config.key === "string") noteKeys.add(config.key); });
    }
    for (let index = 0; index < window.localStorage.length; index++) {
      const key = window.localStorage.key(index);
      if (key && /(NotesDB|FilesDB)$/i.test(key) && key !== LEGACY_GRAMMAR_KEY) noteKeys.add(key);
    }
  } catch { /* known note keys are still imported */ }
  for (const key of noteKeys) {
    try {
      const database = JSON.parse(window.localStorage.getItem(key) || "null");
      if (!isObj(database) || !Array.isArray(database.nodes)) continue;
      const nodes = database.nodes.filter(isObj);
      const byId = new Map<string, Loose>(nodes.map((node: Loose) => [String(node.id), node] as [string, Loose]));
      const canonicalKey = canonicalLibraryId(libraryAliases[key] || key);
      const customConfig = customWorkspaceConfigs.find((config: Loose) => config.key === canonicalKey);
      const library = customConfig?.title || (key.includes("Bim") ? "BIM" : key.includes("Subtitle") ? "زیرنویس‌ها" : key.includes("English") ? "English" : key.replace(/^englishPassport|DB$/gi, ""));
      const folderPath = (node: Loose) => {
        const parents: string[] = []; let parent = node.parentId; const visited = new Set<string>();
        while (parent != null && !visited.has(String(parent))) {
          visited.add(String(parent)); const parentNode = byId.get(String(parent));
          if (!parentNode) break;
          if (parentNode.type === "folder") parents.push(String(parentNode.title || "پوشه"));
          parent = parentNode.parentId;
        }
        return [library, ...parents.reverse()].join(" / ");
      };
      const imported = nodes.map((node: Loose, index: number) => ({
        id: `legacy-${key}-${String(node.id || index)}`,
        title: String(node.title || "یادداشت قدیمی"),
        content: String(node.content || ""),
        folder: folderPath(node),
        updatedAt: num(node.updatedAt) || Date.now(),
        parentId: node.parentId == null ? null : `legacy-${key}-${String(node.parentId)}`,
        type: node.type === "folder" ? "folder" as const : "note" as const,
        order: Number.isFinite(Number(node.order)) ? Number(node.order) : index,
        libraryId: canonicalLibraryId(libraryAliases[key] || key),
      }));
      const ids = new Set(next.notes.map((note) => note.id));
      next.notes = [...next.notes, ...imported.filter((note: NoteItem) => !ids.has(note.id))];
    } catch { /* ignore malformed note libraries */ }
  }

  try {
    const edits = JSON.parse(window.localStorage.getItem(LEGACY_SESSION_EDITS_KEY) || "null");
    if (isObj(edits)) Object.entries(edits).forEach(([legacyId, raw]) => {
      if (legacyId === "final" && !next.finalReviewEdit) { next.finalReviewEdit = normalizeFinalReviewEdit(raw); return; }
      const base = lessons.find((lesson) => String(lesson.legacyId) === legacyId || String(lesson.id) === legacyId);
      if (!base || next.sessionEdits[String(base.id)]) return;
      const normalized = normalizeLessonEdit(raw, base);
      if (normalized) next.sessionEdits[String(base.id)] = normalized;
    });
  } catch { /* ignore invalid session overrides */ }

  try {
    const draft = JSON.parse(window.localStorage.getItem(LEGACY_SUBTITLE_DRAFT_KEY) || "null");
    if (isObj(draft) && Array.isArray(draft.rows) && draft.rows.length && !next.subtitles.some((table) => table.id === "legacy-subtitle-draft")) {
      const rows = draft.rows.filter(isObj);
      next.subtitles.unshift({
        id: "legacy-subtitle-draft",
        title: "جدول زیرنویس منتقل‌شده",
        english: rows.map((row: Loose) => String(row["en"] ?? "")),
        persian: rows.map((row: Loose) => String(row["fa"] ?? "")),
        alignedRows: rows.map((row: Loose) => ({ start: num(row.start), end: num(row.end), en: String(row.en ?? ""), fa: String(row.fa ?? ""), enCount: num(row.enCount), faCount: num(row.faCount) })),
        updatedAt: Date.parse(String(draft.savedAt)) || Date.now(),
      });
    }
  } catch { /* ignore malformed subtitle draft */ }

  try {
    const cardEdits = JSON.parse(window.localStorage.getItem(LEGACY_CARD_EDITS_KEY) || "null");
    if (isObj(cardEdits)) Object.entries(cardEdits).forEach(([identity, raw]) => {
      if (!isObj(raw) || !isObj(raw.f)) return;
      const [legacyId, sectionRaw, itemRaw] = identity.split("|");
      const base = lessons.find((lesson) => String(lesson.legacyId) === legacyId);
      const sectionIndex = Number(sectionRaw), itemIndex = Number(itemRaw);
      if (!base || !Number.isInteger(sectionIndex) || !Number.isInteger(itemIndex)) return;
      const current = next.sessionEdits[String(base.id)] || base;
      const sections = current.sections.map((section, index) => index === sectionIndex ? {
        ...section,
        items: section.items.map((item, itemIndexInSection) => itemIndexInSection === itemIndex ? {
          ...item,
          ...(typeof raw.f.en === "string" ? { en: raw.f.en } : {}),
          ...(typeof raw.f.fa === "string" ? { fa: raw.f.fa } : {}),
          ...(typeof raw.f.reply === "string" ? { reply: raw.f.reply } : {}),
          ...(typeof raw.f.note === "string" ? { note: raw.f.note } : {}),
        } : item),
      } : section);
      next.sessionEdits[String(base.id)] = { ...current, sections };
    });
  } catch { /* ignore malformed per-card edits */ }

  try {
    const subtitles = JSON.parse(window.localStorage.getItem(LEGACY_SUBTITLES_KEY) || "[]");
    if (Array.isArray(subtitles)) {
      const known = new Set(next.subtitles.map((table) => table.id));
      for (const table of subtitles) {
        if (!isObj(table) || typeof table.id !== "string" || known.has(table.id)) continue;
        const rows = safeArray<Loose>(table.rows).filter(isObj);
        next.subtitles.push({
          id: table.id, title: String(table.name || "Subtitle Table"),
          english: rows.map((row) => String(row.en ?? row.english ?? "")),
          persian: rows.map((row) => String(row.fa ?? row.persian ?? "")),
          alignedRows: rows.some((row) => Number.isFinite(Number(row.start)) && Number.isFinite(Number(row.end))) ? rows.map((row) => ({ start: num(row.start), end: num(row.end), en: String(row.en ?? row.english ?? ""), fa: String(row.fa ?? row.persian ?? ""), enCount: num(row.enCount) || 1, faCount: num(row.faCount) || 1 })) : undefined,
          englishSource: typeof table.english === "string" ? table.english : undefined,
          persianSource: typeof table.persian === "string" ? table.persian : undefined,
          updatedAt: Date.parse(String(table.savedAt)) || Date.now(),
        } as (typeof next.subtitles)[number]);
      }
    }
  } catch { /* ignore corrupt legacy subtitle tables */ }
  next.notes = dedupeNoteItems(next.notes);
  next.grammar = dedupeByKey(next.grammar, (item) => `${String(item.category || "").trim().toLocaleLowerCase()}|${String(item.title || "").trim().toLocaleLowerCase()}|${String(item.content || "").replace(/\r\n?/g, "\n").trim()}`);
  next.subtitles = dedupeByKey(next.subtitles, (item) => {
    const rows = (Array.isArray(item.alignedRows) ? item.alignedRows : []).map((row) => `${row.start}|${row.end}|${row.en}|${row.fa}`).join("\n");
    return `${String(item.title || "").trim().toLocaleLowerCase()}|${String(item.englishSource || "")}|${String(item.persianSource || "")}|${rows || `${(Array.isArray(item.english) ? item.english : []).join("\n")}|${(Array.isArray(item.persian) ? item.persian : []).join("\n")}`}`;
  });
  next.notes = dedupeNoteItems(next.notes, libraryAliases);
  return next;
}

function bumpActivity(state: CourseState): CourseState {
  const key = todayKey();
  const current = state.activity[key] ?? { actions: 0, reviews: 0, quizAttempts: 0 };
  return { ...state, activity: { ...state.activity, [key]: { ...current, actions: current.actions + 1 } } };
}

export function useCourseStore() {
  const [state, setState] = useState<CourseState>(defaultCourseState);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    const load = async () => {
      let saved: CourseState | null = null;
      try { saved = migrate(JSON.parse(window.localStorage.getItem(STORE_KEY) || "null")); } catch { saved = null; }
      let loaded = importLegacy(saved ?? defaultCourseState);
      // The classic grammar library used IndexedDB as a second durable store.
      // Read it explicitly: importing only localStorage would silently miss data
      // from installations where the IDB copy is newer or the local key is absent.
      if (!loaded.legacyIndexedDbImported && window.indexedDB) {
        try {
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = window.indexedDB.open("EnglishPassportGrammarDB", 1);
            request.onupgradeneeded = () => { const database = request.result; if (!database.objectStoreNames.contains("database")) database.createObjectStore("database"); };
            request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
          });
          const payload = await new Promise<{ nodes?: Array<Record<string, unknown>> } | undefined>((resolve, reject) => {
            const transaction = db.transaction("database", "readonly"); const request = transaction.objectStore("database").get("current");
            request.onsuccess = () => resolve(request.result as { nodes?: Array<Record<string, unknown>> } | undefined); request.onerror = () => reject(request.error);
          });
          if (Array.isArray(payload?.nodes) && payload.nodes.length) {
            const existing = new Set(loaded.grammar.map((item) => item.id));
            const imported: GrammarItem[] = payload.nodes.filter((node) => node && typeof node["id"] === "string").map((node, index) => ({
              id: `legacy-grammar-${String(node["id"])}`, title: String(node["title"] || "بدون عنوان"), category: "گرامر قدیمی", content: String(node["content"] || ""),
              parentId: node["parentId"] == null ? null : `legacy-grammar-${String(node["parentId"])}`,
              type: node["type"] === "folder" ? "folder" as const : "grammar" as const, order: Number.isFinite(Number(node["order"])) ? Number(node["order"]) : index,
            })).filter((item) => !existing.has(item.id));
            loaded = { ...loaded, grammar: [...loaded.grammar, ...imported] };
          }
          db.close();
          loaded = { ...loaded, legacyIndexedDbImported: true };
        } catch (error) { console.warn("Legacy grammar IndexedDB migration could not be completed; it will be retried next launch", error); }
      }
      loaded = {
        ...loaded,
        notes: dedupeNoteItems(loaded.notes),
        grammar: dedupeGrammarItems(loaded.grammar),
        subtitles: dedupeByKey(loaded.subtitles, (item) => {
          const rows = (Array.isArray(item.alignedRows) ? item.alignedRows : []).map((row) => `${row.start}|${row.end}|${row.en}|${row.fa}`).join("\n");
          return `${String(item.title || "").trim().toLocaleLowerCase()}|${String(item.englishSource || "")}|${String(item.persianSource || "")}|${rows || `${(Array.isArray(item.english) ? item.english : []).join("\n")}|${(Array.isArray(item.persian) ? item.persian : []).join("\n")}`}`;
        }),
      };
      try { window.localStorage.setItem(STORE_KEY, JSON.stringify(loaded)); } catch (error) { console.warn("Course state could not be persisted", error); }
      if (active) { setState(loaded); setReady(true); }
    };
    void load();
    return () => { active = false; };
  }, []);
  const update = useCallback((updater: (current: CourseState) => CourseState) => setState((current) => {
    const next = bumpActivity(updater(current));
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch (error) { console.warn("Course state could not be persisted", error); }
    window.dispatchEvent(new CustomEvent("english-passport-state"));
    return next;
  }), []);
  const replace = useCallback((next: CourseState) => {
    const safe = migrate(next) ?? defaultCourseState;
    setState(safe);
    window.localStorage.setItem(STORE_KEY, JSON.stringify(safe));
  }, []);
  return { state, update, replace, ready };
}

export function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}
