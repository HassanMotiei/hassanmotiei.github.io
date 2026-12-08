import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { lessons } from "@/lib/course-data";
import { canonicalLibraryId, dedupeNoteItems, todayKey, useCourseStore } from "@/lib/course-store";
import { DEFAULT_PLAN_START_DATE, usePlan } from "@/lib/plan-store";
import {
  ArrowLeft,
  ArrowLeftRight,
  AudioLines,
  BookOpen,
  BrainCircuit,
  CalendarDays,
  Check,
  ChevronLeft,
  CircleUserRound,
  FileText,
  Flame,
  Gauge,
  GraduationCap,
  Headphones,
  Home,
  LibraryBig,
  Play,
  Search,
  Sparkles,
  Trophy,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { useTheme } from "@/lib/theme";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "English Passport — فضای کار یادگیری زبان" },
      {
        name: "description",
        content: "داشبورد حرفه‌ای دوره English Passport با جلسات، گرامر، دیکشنری، مرور هوشمند و ابزار زیرنویس.",
      },
      { property: "og:title", content: "English Passport — فضای کار یادگیری زبان" },
      {
        property: "og:description",
        content: "مسیر یکپارچه یادگیری انگلیسی با مرور هوشمند، آزمون و ابزارهای پیشرفته.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EnglishPassportDashboard,
});

const workspaces = [
  { to: "/library", title: "کتابخانه", detail: "کتابخانه‌ها و فضاهای سفارشی", icon: LibraryBig, tone: "workspace-violet" },
  { to: "/grammar", title: "گرامر", detail: "مباحث و یادداشت‌های گرامری", icon: BookOpen, tone: "workspace-violet" },
  { to: "/final-review", title: "مرور نهایی", detail: "جمع‌بندی جمله‌ها و ساختارها", icon: GraduationCap, tone: "workspace-amber" },
  { to: "/reverse-translation", title: "ترجمه معکوس", detail: "تمرین فارسی و انگلیسی", icon: ArrowLeftRight, tone: "workspace-teal" },
  { to: "/dictionary", title: "دیکشنری", detail: "جست‌وجو و مرور واژگان", icon: Search, tone: "workspace-sky" },
  { to: "/review", title: "مرور هوشمند", detail: "کارت‌های آماده مرور", icon: BrainCircuit, tone: "workspace-mint" },
  { to: "/quiz", title: "آزمون", detail: "تمرین و مرور نهایی", icon: Trophy, tone: "workspace-amber" },
  { to: "/notes", title: "یادداشت‌ها", detail: "دفترچه شخصی انگلیسی", icon: FileText, tone: "workspace-rose" },
  { to: "/subtitles", title: "زیرنویس‌ها", detail: "تطبیق English ↔ فارسی", icon: Headphones, tone: "workspace-teal" },
  { to: "/leitner", title: "جعبه لایتنر", detail: "فلش‌کارت‌های شخصی", icon: BrainCircuit, tone: "workspace-mint" },
  { to: "/plan", title: "نقشه راه ۷۲۰ روزه", detail: "برنامه روزانه و پومودورو", icon: Trophy, tone: "workspace-amber" },
  { to: "/speaking-studio", title: "آزمایشگاه روانی گفتار", detail: "تمرین قطعه‌بندی، اتصال کلمات و ضبط Speaking", icon: AudioLines, tone: "workspace-teal" },
] as const;

type CustomDashboardCard = { id: string; title: string; detail: string; icon: string; libraryId?: string; visible?: boolean; tags?: string[]; stamp?: string };
type DashboardPreferences = { hidden: string[]; order: string[]; custom: CustomDashboardCard[]; overrides: Record<string, { title?: string; detail?: string; icon?: string; tags?: string[]; stamp?: string }> };
const DASHBOARD_PREF_KEY = "englishPassportModernDashboard_v1";
const defaultDashboardPreferences: DashboardPreferences = { hidden: [], order: [], custom: [], overrides: {} };
const dedupeDashboardCards = (items: CustomDashboardCard[]) => {
  const seen = new Set<string>();
  return items.filter((item) => {
    const libraryId = item.libraryId ? canonicalLibraryId(item.libraryId) : "";
    const title = String(item.title || "").normalize("NFKC").replace(/[\u200c\s]+/g, " ").trim().toLocaleLowerCase();
    const identity = libraryId && ["englishPassportBimNotesDB", "englishPassportEnglishNotesDB", "englishPassportSubtitleFilesDB", "notes-main"].includes(libraryId)
      ? `library:${libraryId}` : `title:${title || item.id}`;
    if (!identity || seen.has(identity)) return false;
    seen.add(identity); return true;
  }).map((item) => item.libraryId ? { ...item, libraryId: canonicalLibraryId(item.libraryId) } : item);
};

function EnglishPassportDashboard() {
  useTheme();
  const { state, update, ready } = useCourseStore();
  const { state: planState } = usePlan();
  const [preferences, setPreferences] = useState<DashboardPreferences>(defaultDashboardPreferences);
  const [manageDashboard, setManageDashboard] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customDetail, setCustomDetail] = useState("");
  const [dashboardFilter, setDashboardFilter] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  useEffect(() => {
    try { setViewMode(localStorage.getItem("englishPassportWorkspaceView") === "list" ? "list" : "grid"); } catch { /* Keep the default view when storage is unavailable. */ }
    try {
      const saved = localStorage.getItem(DASHBOARD_PREF_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        const normalized: DashboardPreferences = { hidden: Array.isArray(parsed.hidden) ? [...new Set((parsed.hidden as unknown[]).map(String))] : [], order: Array.isArray(parsed.order) ? [...new Set((parsed.order as unknown[]).map(String))] : [], custom: dedupeDashboardCards(Array.isArray(parsed.custom) ? parsed.custom.filter((item: unknown) => item && typeof item === "object" && typeof (item as CustomDashboardCard).id === "string").map((item: CustomDashboardCard) => item.libraryId === "bim" ? { ...item, libraryId: "englishPassportBimNotesDB" } : item) : []), overrides: parsed.overrides && typeof parsed.overrides === "object" ? parsed.overrides : {} };
        setPreferences(normalized);
        localStorage.setItem(DASHBOARD_PREF_KEY, JSON.stringify(normalized));
        return;
      }
      // One-time bridge from the classic dashboard preferences and custom workspaces.
      const oldDashboard = JSON.parse(localStorage.getItem("englishPassportWorkspaceDashboard") || "{}");
      const oldSections = JSON.parse(localStorage.getItem("englishPassportWorkspaceSections") || "[]");
      const idMap: Record<string, string> = { englishPassport180: "/plan", englishClass: "/sessions", grammar: "/grammar", subtitleAligner: "/subtitles", dictionary: "/dictionary", leitner: "/leitner", bim: "legacy-bim-workspace" };
      const hidden = Object.entries(idMap).filter(([oldId]) => oldDashboard?.[oldId]?.visible === false).map(([, id]) => id);
      const order = Array.isArray(oldDashboard?.order) ? oldDashboard.order.map((id: string) => idMap[id] || id).filter((id: string) => typeof id === "string") : [];
      const overrides: DashboardPreferences["overrides"] = {};
      Object.entries(idMap).forEach(([oldId, newId]) => { const old = oldDashboard?.[oldId]; if (old && (old.title || old.description)) overrides[newId] = { title: old.title, detail: old.description }; });
      const custom: CustomDashboardCard[] = Array.isArray(oldSections) ? oldSections.filter((item: unknown) => item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string").map((item: { id: string; key?: string; title?: string; description?: string; icon?: string; visible?: boolean }) => ({ id: item.id, title: item.title || "بخش سفارشی", detail: item.description || "کتابخانه سفارشی", icon: item.icon || "📚", ...(item.key ? { libraryId: item.key } : {}), ...(item.visible !== undefined ? { visible: item.visible } : {}) })) : [];
      const oldBim = oldDashboard?.bim;
      if (oldBim && !custom.some((item) => item.libraryId === "englishPassportBimNotesDB")) custom.unshift({ id: "legacy-bim-workspace", title: oldBim.title || "BIM", detail: oldBim.description || "فضای تخصصی BIM", icon: oldBim.icon || "🏗️", libraryId: "englishPassportBimNotesDB" });
      const uniqueCustom = dedupeDashboardCards(custom.map((item) => item.libraryId === "bim" ? { ...item, libraryId: "englishPassportBimNotesDB" } : item));
      if (oldBim?.visible === false) hidden.push("legacy-bim-workspace");
      custom.forEach((item: CustomDashboardCard & { visible?: boolean }) => { if (item.visible === false) hidden.push(item.id); });
      const migrated = { hidden, order, custom: uniqueCustom, overrides };
      setPreferences(migrated); localStorage.setItem(DASHBOARD_PREF_KEY, JSON.stringify(migrated));
    } catch { setPreferences(defaultDashboardPreferences); }
  }, []);
  const savePreferences = (next: DashboardPreferences) => { const normalized = { ...next, custom: dedupeDashboardCards(next.custom) }; setPreferences(normalized); localStorage.setItem(DASHBOARD_PREF_KEY, JSON.stringify(normalized)); };
  const dashboardCards = useMemo(() => {
    const base = [...workspaces, ...preferences.custom.map((item) => ({ to: "/notes" as const, title: item.title, detail: item.detail, icon: item.icon, tone: "workspace-mint", id: item.id, libraryId: item.libraryId, tags: item.tags || [], stamp: item.stamp || "" }))];
    const rank = new Map<string, number>(preferences.order.map((id, index): [string, number] => [id, index]));
    return base.map((item) => { const id = "id" in item ? item.id : item.to; const override = preferences.overrides[id]; return { ...item, id, title: override?.title || item.title, detail: override?.detail || item.detail, icon: override?.icon || item.icon, tags: override?.tags || ("tags" in item ? item.tags : []), stamp: override?.stamp || ("stamp" in item ? item.stamp : "") }; }).sort((a, b) => (rank.get(a.id) ?? 9999) - (rank.get(b.id) ?? 9999));
  }, [preferences]);
  const moveDashboardCard = (id: string, direction: -1 | 1) => {
    const ids = dashboardCards.map((item) => item.id); const index = ids.indexOf(id); const target = index + direction;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]]; savePreferences({ ...preferences, order: ids });
  };
  const editDashboardCard = (item: (typeof dashboardCards)[number]) => {
    const title = window.prompt("عنوان کارت:", item.title); if (title === null || !title.trim()) return;
    const detail = window.prompt("توضیح کارت:", item.detail); if (detail === null) return;
    const icon = window.prompt("آیکون یا ایموجی:", typeof item.icon === "string" ? item.icon : "📚"); if (icon === null) return;
    const tagsText = window.prompt("برچسب‌ها را با ویرگول جدا کن:", Array.isArray(item.tags) ? item.tags.join(", ") : ""); if (tagsText === null) return;
    const stamp = window.prompt("مهر کوچک کارت:", item.stamp || ""); if (stamp === null) return;
    const tags = tagsText.split(",").map((value) => value.trim()).filter(Boolean).slice(0, 6);
    if (item.id.startsWith("custom") || item.id === "legacy-bim-workspace") {
      savePreferences({ ...preferences, custom: preferences.custom.map((card) => card.id === item.id ? { ...card, title: title.trim(), detail: detail.trim(), icon: icon.trim() || "📚", tags, stamp: stamp.trim() } : card) });
      const libraryId = preferences.custom.find((card) => card.id === item.id)?.libraryId;
      if (libraryId) update((current) => ({ ...current, notes: current.notes.map((note) => note.libraryId === libraryId && note.parentId == null ? { ...note, title: title.trim(), folder: title.trim(), updatedAt: Date.now() } : note) }));
      try { const sections = JSON.parse(localStorage.getItem("englishPassportWorkspaceSections") || "[]"); localStorage.setItem("englishPassportWorkspaceSections", JSON.stringify(sections.map((section: { id: string; title?: string; faTitle?: string; description?: string; icon?: string; tags?: string[]; stamp?: string }) => section.id === item.id ? { ...section, title: title.trim(), faTitle: title.trim(), description: detail.trim(), icon: icon.trim(), tags, stamp: stamp.trim() } : section))); } catch { /* ignore */ }
      return;
    }
    savePreferences({ ...preferences, overrides: { ...preferences.overrides, [item.id]: { title: title.trim(), detail: detail.trim(), icon: icon.trim(), tags, stamp: stamp.trim() } } });
  };
  const deleteDashboardCard = (item: (typeof dashboardCards)[number]) => {
    if (!item.id.startsWith("custom") && item.id !== "legacy-bim-workspace") return;
    if (!window.confirm(`کارت «${item.title}» و کتابخانه و تمام یادداشت‌های داخل آن حذف شود؟ این کار قابل بازگشت نیست؛ قبل از ادامه بکاپ بگیر.`)) return;
    const custom = preferences.custom.filter((card) => card.id !== item.id); const libraryId = preferences.custom.find((card) => card.id === item.id)?.libraryId;
    savePreferences({ ...preferences, custom, hidden: preferences.hidden.filter((id) => id !== item.id), order: preferences.order.filter((id) => id !== item.id) });
    if (libraryId) update((current) => ({ ...current, notes: current.notes.filter((note) => canonicalLibraryId(note.libraryId) !== canonicalLibraryId(libraryId)) }));
    try { const sections = JSON.parse(localStorage.getItem("englishPassportWorkspaceSections") || "[]"); localStorage.setItem("englishPassportWorkspaceSections", JSON.stringify(sections.filter((section: { id?: string }) => section.id !== item.id))); if (libraryId) localStorage.removeItem(libraryId); } catch { /* ignore */ }
  };
  const moveDashboardCardTo = (sourceId: string, targetId: string) => {
    const ids = dashboardCards.map((item) => item.id); const source = ids.indexOf(sourceId); const target = ids.indexOf(targetId); if (source < 0 || target < 0 || source === target) return;
    const [moved] = ids.splice(source, 1); ids.splice(target, 0, moved); savePreferences({ ...preferences, order: ids });
  };
  const restoreDashboardDefaults = () => {
    savePreferences({ ...preferences, hidden: [], order: [] });
    try { const old = JSON.parse(localStorage.getItem("englishPassportWorkspaceDashboard") || "{}"); Object.keys(old).forEach((key) => { if (old[key] && typeof old[key] === "object") old[key].visible = true; }); localStorage.setItem("englishPassportWorkspaceDashboard", JSON.stringify(old)); } catch { /* ignore */ }
  };
  const addDashboardCard = () => {
    if (!customTitle.trim()) return;
    const title = customTitle.trim();
    const normalizedTitle = title.normalize("NFKC").replace(/[\u200c\s]+/g, " ").toLocaleLowerCase();
    const duplicate = preferences.custom.find((item) => item.title.trim().normalize("NFKC").replace(/[\u200c\s]+/g, " ").toLocaleLowerCase() === normalizedTitle);
    if (duplicate) { window.alert("این فضا از قبل در صفحه خانه وجود دارد؛ همان میانبر را باز کن."); setCustomTitle(""); return; }
    let sections: Array<{ id: string; key: string; title?: string; faTitle?: string; [key: string]: unknown }> = [];
    try { const raw = JSON.parse(localStorage.getItem("englishPassportWorkspaceSections") || "[]"); if (Array.isArray(raw)) sections = raw; } catch { /* start with an empty custom library list */ }
    const existingSection = sections.find((item) => String(item.title || item.faTitle || "").normalize("NFKC").replace(/[\u200c\s]+/g, " ").trim().toLocaleLowerCase() === normalizedTitle);
    const existingRoot = state.notes.find((note) => note.type === "folder" && !note.parentId && note.title.trim().normalize("NFKC").replace(/[\u200c\s]+/g, " ").toLocaleLowerCase() === normalizedTitle);
    const builtIn = [
      { key: "englishPassportEnglishNotesDB", title: "یادداشت‌های زبان انگلیسی" },
      { key: "englishPassportBimNotesDB", title: "کتابخانه BIM" },
      { key: "englishPassportSubtitleFilesDB", title: "کتابخانه فایل‌های زیرنویس" },
    ].find((item) => item.title.normalize("NFKC").replace(/[\u200c\s]+/g, " ").toLocaleLowerCase() === normalizedTitle);
    const id = existingSection?.id || `custom-${Date.now()}`;
    const libraryId = builtIn?.key || existingSection?.key || (existingRoot ? canonicalLibraryId(existingRoot.libraryId) : `dashboard-library-${id}`);
    const custom = [...preferences.custom, { id, title, detail: customDetail.trim() || "بخش سفارشی یادگیری", icon: "📚", libraryId, tags: ["Custom", "Notes"], stamp: "Workspace" }];
    if (!existingSection && !builtIn && !existingRoot) {
      update((current) => ({ ...current, notes: dedupeNoteItems([...current.notes, { id: `folder-${id}`, title, content: "", folder: title, updatedAt: Date.now(), parentId: null, type: "folder", order: 0, libraryId }]) }));
      const config = { id, key: libraryId, title, faTitle: title, icon: "📚", tags: ["Custom", "Nested folders", "JSON"], description: customDetail.trim() || "کتابخانه سفارشی با پوشه‌های تو در تو و یادداشت‌های قابل جابه‌جایی.", stamp: `${title} / Workspace`, seeds: [] };
      localStorage.setItem("englishPassportWorkspaceSections", JSON.stringify([...sections, config]));
    }
    savePreferences({ ...preferences, custom }); setCustomTitle(""); setCustomDetail("");
  };
  const itemStamp = (id: string, cards: typeof dashboardCards) => cards.find((item) => item.id === id)?.stamp || "";
  const itemTags = (id: string, cards: typeof dashboardCards) => cards.find((item) => item.id === id)?.tags || [];
  const done = state.completedLessons.length;
  const percent = Math.round((done / lessons.length) * 100);
  const current = lessons.find((l) => l.id === state.currentLesson) ?? lessons[0];
  // "Continue" = the first session after the last finished one that is not finished yet.
  const lastDone = state.completedLessons.length ? Math.max(...state.completedLessons) : 0;
  const continueId = lessons.find((l) => l.id > lastDone && !state.completedLessons.includes(l.id))?.id ?? lessons.find((l) => !state.completedLessons.includes(l.id))?.id ?? lessons.length;
  const continueLesson = lessons.find((l) => l.id === continueId) ?? lessons[lessons.length - 1];
  const setActiveLesson = (id: number) => { if (ready && lessons.some((l) => l.id === id)) update((s) => ({ ...s, currentLesson: id })); };
  const nextWord = current?.vocabulary[0];
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86400000);
    const key = todayKey(d);
    const a = state.activity?.[key];
    return { key, label: d.toLocaleDateString("fa-IR", { weekday: "narrow" }), count: a ? a.actions + a.reviews + a.quizAttempts : 0 };
  });
  const weekTotal = week.reduce((n, d) => n + d.count, 0);
  const weekMax = Math.max(1, ...week.map((d) => d.count));
  const planNextDay = Math.min(720, planState.completed.length + 1);
  const firstPlanDayEdit = planState.dayEdits["1"] as { date?: unknown } | undefined;
  const planStartDate = typeof firstPlanDayEdit?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(firstPlanDayEdit.date) ? firstPlanDayEdit.date : planState.startDate || DEFAULT_PLAN_START_DATE;
  const todayLocal = new Date();
  const todayLocalISO = `${todayLocal.getFullYear()}-${String(todayLocal.getMonth() + 1).padStart(2, "0")}-${String(todayLocal.getDate()).padStart(2, "0")}`;
  const planTodayDay = planStartDate ? Math.round((Date.parse(`${todayLocalISO}T12:00:00`) - Date.parse(`${planStartDate}T12:00:00`)) / 86400000) + 1 : null;

  return (
    <main className="aurora-shell min-h-dvh" dir="rtl">
      <div className="app-content relative mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 lg:px-8">
        <header className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="font-display text-base font-extrabold leading-none">English Passport</p>
            <p className="mt-1 text-xs text-muted-foreground">فضای کار یکپارچه یادگیری</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="glass" size="icon" aria-label="جست‌وجوی سراسری" title="جست‌وجوی سراسری" asChild>
              <Link to="/search"><Search /></Link>
            </Button>
          </div>
        </header>

        <section className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm text-muted-foreground">سلام، آماده‌ای ادامه بدی؟</p>
            <h1 className="mt-1 font-display text-2xl font-black sm:text-3xl">مسیر امروزت آماده است</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="status-pill text-primary"><Flame className="size-3.5" /> {done} جلسه کامل</span>
            <span className="status-pill text-success"><Gauge className="size-3.5" /> {state.bookmarkedWords.length} واژه نشان‌شده</span>
          </div>
        </section>

        <div className="mt-5 grid gap-5 lg:grid-cols-[1.25fr_.75fr]">
          <section className="glass-panel overflow-hidden p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="grid size-11 place-items-center rounded-2xl bg-primary-soft text-primary"><GraduationCap /></div>
                <div>
                  <h2 className="font-display text-sm font-extrabold sm:text-base">دوره جامع انگلیسی</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">مسیر اصلی · سطح B1</p>
                </div>
              </div>
              <span className="rounded-full bg-success-soft px-2.5 py-1 text-[11px] font-bold text-success">در حال پیشرفت</span>
            </div>

            <div className="mt-5">
              <div className="flex justify-between text-xs font-semibold"><span>{done} جلسه از {lessons.length}</span><span className="text-muted-foreground">{percent}٪</span></div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-foreground/10"><div className="progress-value h-full rounded-full" style={{ width: `${percent}%` }} /></div>
            </div>

            <div className="mt-4 rounded-2xl bg-glass-strong p-3 ring-1 ring-glass-border">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><Play className="size-4 fill-current" /></div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-muted-foreground">جلسه فعال{state.completedLessons.includes(current?.id ?? 0) ? " · کامل‌شده" : ""}</p>
                  <p className="text-sm font-bold">جلسه {current?.legacyId}</p>
                  <p dir="ltr" className="truncate text-left font-display text-sm font-bold">{current?.topic}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{current?.sections.reduce((n, sec) => n + sec.items.length, 0)} جمله · {current?.vocabulary.length} واژه</p>
                </div>
                <Button variant="ink" size="sm" className="shrink-0" asChild><Link to="/sessions/$sessionId" params={{ sessionId: String(current?.id ?? 1) }}>باز کردن <ArrowLeft /></Link></Button>
              </div>
              <label className="mt-3 block text-[11px] font-semibold text-muted-foreground" htmlFor="active-lesson">انتخاب جلسه فعال</label>
              <select id="active-lesson" aria-label="انتخاب جلسه فعال" disabled={!ready} className="mt-1 h-10 w-full min-w-0 rounded-xl border bg-background px-3 text-sm" value={current?.id ?? 1} onChange={(event) => setActiveLesson(Number(event.target.value))}>
                {lessons.map((l) => <option key={l.id} value={l.id}>{state.completedLessons.includes(l.id) ? "✓ " : ""}جلسه {l.legacyId} — {l.topic}</option>)}
              </select>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Button size="sm" variant="soft" disabled={!ready || current?.id === 1} onClick={() => setActiveLesson(1)}>از جلسه اول</Button>
                <Button size="sm" variant="soft" disabled={!ready || current?.id === continueId} onClick={() => setActiveLesson(continueId)}>{lastDone ? `ادامه (جلسه ${continueLesson?.legacyId ?? continueId})` : "ادامه از آخرین"}</Button>
              </div>
            </div>
          </section>

          <section className="glass-panel p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-xl bg-success-soft text-success"><Sparkles className="size-4" /></span><h2 className="font-display text-sm font-extrabold">مرور هوشمند</h2></div>
              <span className="rounded-full bg-success-soft px-2.5 py-1 text-[11px] font-bold text-success">{state.reviewWords.length} کارت</span>
            </div>
            <div className="review-card mt-3 p-3">
              <p className="text-[11px] font-semibold text-success">NEXT CARD · VOCABULARY</p>
              <p dir="ltr" className="mt-1 text-left font-display text-xl font-black">{nextWord?.word}</p>
              <p className="mt-1 text-xs text-muted-foreground">{nextWord?.meaning}</p>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="soft" size="sm" asChild><Link to="/dictionary">دیکشنری</Link></Button>
              <Button variant="success" size="sm" asChild><Link to="/review"><Check /> شروع مرور</Link></Button>
            </div>
          </section>
        </div>

        <section className="mt-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-extrabold">فضاهای کاری</h2>
            <div className="flex flex-wrap justify-end gap-2"><Button variant="glass" size="sm" onClick={() => { const next = viewMode === "grid" ? "list" : "grid"; setViewMode(next); localStorage.setItem("englishPassportWorkspaceView", next); }}>{viewMode === "grid" ? "نمای فهرستی" : "نمای شبکه‌ای"}</Button><Button variant="glass" size="sm" onClick={() => setManageDashboard((value) => !value)}>{manageDashboard ? "پایان مدیریت" : "مدیریت داشبورد"}</Button><Button variant="link" size="sm" asChild><Link to="/library">مشاهده همه <ChevronLeft /></Link></Button></div>
          </div>
          {manageDashboard ? <section className="glass-panel mb-3 space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold">مدیریت کارت‌های داشبورد</p><Button size="sm" variant="glass" onClick={restoreDashboardDefaults}>بازیابی کارت‌های پیش‌فرض</Button></div>
            <input className="h-10 w-full rounded-lg border bg-background px-3 text-sm" value={dashboardFilter} onChange={(event) => setDashboardFilter(event.target.value)} placeholder="فیلتر کارت‌های داشبورد…" />
            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input className="h-10 rounded-lg border bg-background px-3 text-sm" value={customTitle} onChange={(event) => setCustomTitle(event.target.value)} placeholder="عنوان بخش جدید" /><input className="h-10 rounded-lg border bg-background px-3 text-sm" value={customDetail} onChange={(event) => setCustomDetail(event.target.value)} placeholder="توضیح کوتاه" /><Button onClick={addDashboardCard} disabled={!customTitle.trim()}>افزودن بخش</Button></div>
            <div className="space-y-2">{dashboardCards.filter((item) => !dashboardFilter.trim() || `${item.title} ${item.detail} ${(item.tags || []).join(" ")}`.toLowerCase().includes(dashboardFilter.toLowerCase())).map((item, index) => <div key={item.id} draggable className="flex flex-wrap items-center gap-2 rounded-xl bg-glass-strong p-2" onDragStart={(event) => event.dataTransfer.setData("text/dashboard-card", item.id)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); moveDashboardCardTo(event.dataTransfer.getData("text/dashboard-card"), item.id); }}><span className="min-w-0 flex-1 cursor-grab text-sm font-semibold">⠿ {item.title}</span><Button size="sm" variant="glass" onClick={() => editDashboardCard(item)}>ویرایش</Button><Button size="sm" variant="glass" onClick={() => moveDashboardCard(item.id, -1)} disabled={index === 0}>↑</Button><Button size="sm" variant="glass" onClick={() => moveDashboardCard(item.id, 1)} disabled={index === dashboardCards.length - 1}>↓</Button><Button size="sm" variant="soft" onClick={() => savePreferences({ ...preferences, hidden: preferences.hidden.includes(item.id) ? preferences.hidden.filter((id) => id !== item.id) : [...preferences.hidden, item.id] })}>{preferences.hidden.includes(item.id) ? "نمایش" : "مخفی"}</Button>{item.id.startsWith("custom") || item.id === "legacy-bim-workspace" ? <Button size="sm" variant="destructive" onClick={() => deleteDashboardCard(item)}>حذف</Button> : null}</div>)}</div>
          </section> : null}
          <div className={viewMode === "grid" ? "workspace-grid grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" : "workspace-list flex flex-col gap-2"}>
            {dashboardCards.filter((item) => !preferences.hidden.includes(item.id) && (!dashboardFilter.trim() || `${item.title} ${item.detail} ${(item.tags || []).join(" ")}`.toLowerCase().includes(dashboardFilter.toLowerCase()))).map(({ to, title, detail, icon: Icon, tone, id }) => (
              <Link key={id} to={to} onClick={() => { if ((dashboardCards.find((card) => card.id === id) as { libraryId?: string } | undefined)?.libraryId) localStorage.setItem("englishPassportNotesLibrary_v1", String((dashboardCards.find((card) => card.id === id) as { libraryId?: string }).libraryId)); }} className="workspace-card text-right">
                <span className={`workspace-icon ${tone}`}>{typeof Icon === "string" ? <span>{Icon}</span> : <Icon />}</span>
                <span className="mt-3 block text-sm font-extrabold">{title}</span>
                <span className="mt-1 block text-[11px] leading-5 text-muted-foreground">{detail}</span>
                {itemStamp(id, dashboardCards) ? <small className="mt-2 block text-[11px] font-bold uppercase tracking-wide text-primary">{itemStamp(id, dashboardCards)}</small> : null}
                {itemTags(id, dashboardCards).length ? <span className="mt-1 flex flex-wrap gap-1">{itemTags(id, dashboardCards).slice(0, 3).map((tag) => <small key={tag} className="rounded-full bg-foreground/5 px-2 py-0.5 text-[11px] text-muted-foreground">{tag}</small>)}</span> : null}
                {id === "/plan" ? <span className="mt-2 block text-[11px] font-bold text-primary">{new Intl.NumberFormat("fa-IR").format(planState.completed.length)} از ۷۲۰ روز · {Math.round(planState.completed.length / 720 * 100)}٪<span className="mt-1 block text-muted-foreground">ادامه از روز {new Intl.NumberFormat("fa-IR").format(planNextDay)}{planTodayDay && planTodayDay >= 1 && planTodayDay <= 720 ? ` · امروز روز ${new Intl.NumberFormat("fa-IR").format(planTodayDay)}` : ""}</span></span> : null}
              </Link>
            ))}
          </div>
        </section>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section className="glass-panel p-4 sm:p-5">
            <div className="flex items-center justify-between"><h2 className="font-display text-sm font-extrabold">روند این هفته</h2><span className="text-xs text-muted-foreground">{weekTotal ? `${weekTotal} فعالیت` : "هنوز داده‌ای ثبت نشده"}</span></div>
            {weekTotal ? (
              <div className="mt-5 flex h-28 items-end gap-2">{week.map((d) => (<div key={d.key} className="flex flex-1 flex-col items-center gap-1"><div className="progress-value w-full rounded-md" style={{ height: `${Math.max(4, (d.count / weekMax) * 96)}px` }} title={`${d.count}`} /><span className="text-[11px] text-muted-foreground">{d.label}</span></div>))}</div>
            ) : (
              <p className="mt-5 rounded-2xl bg-foreground/[0.04] p-6 text-center text-sm text-muted-foreground">نمودار فعالیت پس از ثبت اولین فعالیت‌های مطالعه نمایش داده می‌شود.</p>
            )}
          </section>

          <section className="glass-panel p-4 sm:p-5">
            <div className="flex items-center justify-between"><h2 className="font-display text-sm font-extrabold">زیرنویس تطبیق‌شده</h2><span className="text-[11px] font-semibold text-muted-foreground">{state.subtitles.length} جدول</span></div>
            {state.subtitles[0] ? (<>
              <div dir="ltr" className="mt-4 rounded-2xl bg-foreground/[0.04] p-4 text-left ring-1 ring-border"><p className="font-display text-sm font-semibold">{state.subtitles[0].english[0]}</p><p className="mt-2 text-[11px] font-medium text-success">{state.subtitles[0].title}</p></div>
              <p className="mt-3 text-xs leading-6 text-muted-foreground">{state.subtitles[0].persian[0]}</p>
            </>) : (<p className="mt-4 rounded-2xl bg-foreground/[0.04] p-4 text-center text-sm text-muted-foreground">هنوز جدول زیرنویسی ذخیره نشده است.</p>)}
            <Button className="mt-3 w-full" variant="soft" size="sm" asChild><Link to="/subtitles">باز کردن ابزار زیرنویس</Link></Button>
          </section>
        </div>
      </div>

      <nav aria-label="بخش‌های اصلی" className="app-bottom-nav fixed inset-x-0 bottom-0 z-[90] border-t border-glass-border bg-glass-nav backdrop-blur-xl">
        <div className="mx-auto grid max-w-xl grid-cols-5 px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-2">
          <Button variant="navActive" size="nav" asChild><Link to="/"><Home /><span>خانه</span></Link></Button>
          <Button variant="nav" size="nav" asChild><Link to="/plan"><CalendarDays /><span>نقشه راه</span></Link></Button>
          <Button variant="nav" size="nav" asChild><Link to="/sessions"><BookOpen /><span>جلسات</span></Link></Button>
          <Button variant="nav" size="nav" asChild><Link to="/review"><BrainCircuit /><span>مرور</span></Link></Button>
          <Button variant="nav" size="nav" asChild><Link to="/tools"><CircleUserRound /><span>بیشتر</span></Link></Button>
        </div>
      </nav>
    </main>
  );
}
