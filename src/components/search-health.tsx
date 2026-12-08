import { Link, useNavigate } from "@tanstack/react-router";
import { Copy, History, RefreshCw, SearchX, ShieldCheck, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { AppShell, SearchField } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { loadAppState, mutateAppState } from "@/lib/app-state";
import { dictionaryEntries, finalReview, lessons } from "@/lib/course-data";
import { getCardKey } from "@/lib/legacy-fsrs";
import { useCourseStore } from "@/lib/course-store";

const norm = (s: unknown) => String(s ?? "").toLocaleLowerCase("fa-IR").replace(/[يى]/g, "ی").replace(/ك/g, "ک").trim();
type Hit = { kind: string; title: string; text: string; to: string; params?: Record<string, string>; meta?: string };
const SEARCH_HISTORY_KEY = "englishPassportSearchHistory_v1";
const SEARCH_HISTORY_LIMIT = 6;

export function SearchPage() {
  const { state } = useCourseStore();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [kindFilter, setKindFilter] = useState("همه");
  const [history, setHistory] = useState<string[]>([]);
  useEffect(() => { const t = window.setTimeout(() => setDebounced(query), 120); return () => window.clearTimeout(t); }, [query]);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || "[]");
      if (Array.isArray(saved)) setHistory(saved.filter((item): item is string => typeof item === "string").slice(0, SEARCH_HISTORY_LIMIT));
    } catch { setHistory([]); }
  }, []);
  const index = useMemo<Hit[]>(() => {
    const items: Hit[] = [];
    state.grammar.forEach((g) => items.push({ kind: "گرامر", title: g.title, text: `${g.category} ${g.content}`, to: "/grammar" }));
    state.notes.forEach((n) => items.push({ kind: "یادداشت", title: n.title, text: `${n.folder} ${n.content}`, to: "/notes" }));
    state.subtitles.forEach((s) => items.push({ kind: "زیرنویس", title: s.title, text: [...s.english, ...s.persian].join(" "), to: "/subtitles" }));
    lessons.forEach((lesson) => {
      items.push({ kind: "کلاس زبان", title: `${lesson.title} — ${lesson.topic}`, text: `${lesson.subtitleFa} ${lesson.proverbEn} ${lesson.proverbFa} ${lesson.overview}`, to: "/sessions/$sessionId", params: { sessionId: String(lesson.id) }, meta: `Session ${lesson.legacyId}` });
      lesson.sections.forEach((sec) => sec.items.forEach((it, i) => items.push({ kind: "کارت", title: it.en, text: `${it.fa} ${it.reply || ""} ${it.note || ""} ${sec.name}`, to: "/sessions/$sessionId", params: { sessionId: String(lesson.id) }, meta: `جلسه ${lesson.legacyId} · ${sec.name} · ${i + 1}` })));
    });
    finalReview.sections.forEach((sec) => sec.items.forEach((it) => items.push({ kind: "مرور نهایی", title: it.en, text: `${it.fa} ${it.reply || ""} ${it.note || ""} ${sec.name}`, to: "/final-review", meta: sec.name })));
    dictionaryEntries.forEach((e) => items.push({ kind: "واژه‌نامه", title: e.word, text: [e.meaning, e.pron, e.syn && `≈ ${e.syn}`, e.ant && `≠ ${e.ant}`, e.example].filter(Boolean).join(" · "), to: "/dictionary" }));
    return items.map((x) => ({ ...x, _t: norm(x.title), _x: norm(x.text) }) as Hit & { _t: string; _x: string });
  }, [state.grammar, state.notes, state.subtitles]);
  const hits = useMemo(() => {
    const q = norm(debounced); if (!q) return [] as Hit[];
    const best: Array<{ x: Hit; i: number; score: number }> = [];
    (index as Array<Hit & { _t: string; _x: string }>).forEach((x, i) => {
      if (kindFilter !== "همه" && x.kind !== kindFilter) return;
      const score = (x._t.includes(q) ? 100 : 0) + (x._x.includes(q) ? 50 : 0);
      if (!score) return;
      const candidate = { x, i, score };
      let at = best.findIndex((item) => score > item.score || (score === item.score && i < item.i));
      if (at < 0) at = best.length;
      if (at < 50) best.splice(at, 0, candidate);
      if (best.length > 50) best.pop();
    });
    return best.map((item) => item.x);
  }, [index, debounced, kindFilter]);
  const groups = hits.reduce<Record<string, Hit[]>>((acc, h) => { (acc[h.kind] ||= []).push(h); return acc; }, {});
  const kinds = useMemo(() => ["همه", ...Array.from(new Set((index as Hit[]).map((item) => item.kind)))], [index]);
  const rememberSearch = (value: string) => {
    const clean = value.trim(); if (clean.length < 2) return;
    const next = [clean, ...history.filter((item) => norm(item) !== norm(clean))].slice(0, SEARCH_HISTORY_LIMIT);
    setHistory(next);
    try { localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next)); } catch { /* Search history is optional. */ }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.key === "/" || (e.ctrlKey && e.key.toLowerCase() === "k")) && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) { e.preventDefault(); void navigate({ to: "/search" }); } };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);
  return <AppShell title="جست‌وجوی سراسری" subtitle="گرامر، یادداشت‌ها، زیرنویس‌ها، جلسه‌ها، کارت‌ها و واژه‌نامه" actions={<DataHealthButton />}>
    <div className="glass-panel p-3 sm:p-4">
      <div className="flex gap-2">
        <SearchField autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") rememberSearch(query); }} placeholder="جستجو در همه‌چیز…" className="min-w-0 flex-1" aria-label="جست‌وجو در محتوای برنامه" />
        {query ? <Button variant="glass" size="icon" aria-label="پاک کردن جست‌وجو" onClick={() => { setQuery(""); setDebounced(""); }}><X /></Button> : null}
      </div>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="فیلتر نوع محتوا">
        {kinds.map((kind) => <Button key={kind} size="sm" variant={kindFilter === kind ? "default" : "glass"} className="shrink-0" aria-pressed={kindFilter === kind} onClick={() => setKindFilter(kind)}>{kind}</Button>)}
      </div>
    </div>
    {!debounced && history.length ? <section className="mt-4"><div className="mb-2 flex items-center justify-between"><h2 className="flex items-center gap-2 text-sm font-bold"><History className="size-4" /> جست‌وجوهای اخیر</h2><Button size="sm" variant="ghost" onClick={() => { setHistory([]); try { localStorage.removeItem(SEARCH_HISTORY_KEY); } catch { /* Ignore unavailable storage. */ } }}>پاک کردن</Button></div><div className="flex flex-wrap gap-2">{history.map((item) => <Button key={item} size="sm" variant="glass" onClick={() => { setQuery(item); setDebounced(item); }}>{item}</Button>)}</div></section> : null}
    {debounced ? <p className="mt-4 text-sm font-bold" role="status" aria-live="polite">{hits.length ? `${hits.length === 50 ? "۵۰+" : hits.length} نتیجه` : "نتیجه‌ای پیدا نشد"}{kindFilter !== "همه" ? ` در ${kindFilter}` : ""}</p> : <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><SearchX className="size-4" /> برای جست‌وجو عبارت وارد کنید؛ برای فیلتر، نوع محتوا را انتخاب کنید.</p>}
    {debounced && !hits.length ? <div className="glass-panel mt-3 p-6 text-center"><SearchX className="mx-auto size-7 text-muted-foreground" /><p className="mt-2 font-bold">نتیجه‌ای پیدا نشد</p><p className="mt-1 text-sm text-muted-foreground">املای عبارت را بررسی کنید یا فیلتر نوع محتوا را روی «همه» بگذارید.</p></div> : null}
    <div className="mt-3 space-y-4">{Object.entries(groups).map(([kind, arr]) => <section key={kind} className="glass-panel p-4"><h2 className="flex items-center justify-between text-sm font-extrabold"><span>{kind}</span><b className="text-xs text-muted-foreground">{arr.length}</b></h2><div className="mt-2 space-y-1">{arr.map((h, i) => <Link key={`${h.kind}-${h.title}-${i}`} to={h.to as never} params={h.params as never} onClick={() => rememberSearch(debounced)} className="block rounded-lg bg-foreground/[0.04] p-3 text-sm transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><b dir="auto" className="block">{h.title}</b>{h.text ? <span className="mt-1 line-clamp-2 block text-xs text-muted-foreground">{snip(h.text, debounced)}</span> : null}{h.meta ? <small className="text-[11px] text-primary">{h.meta}</small> : null}</Link>)}</div></section>)}</div>
  </AppShell>;
}
function snip(text: string, q: string) { const raw = text.replace(/\s+/g, " ").trim(); const i = norm(raw).indexOf(norm(q)); if (i < 0) return raw.slice(0, 150); const a = Math.max(0, i - 55); const b = Math.min(raw.length, i + Math.max(95, q.length + 20)); return (a ? "…" : "") + raw.slice(a, b) + (b < raw.length ? "…" : ""); }

type Report = { errors: string[]; warnings: string[]; info: string[]; counts: Record<string, number> };
function collect(): Report {
  const report: Report = { errors: [], warnings: [], info: [], counts: {} };
  const valid = new Set<string>();
  let cards = 0; const dup = new Set<string>(); let dups = 0;
  const addSections = (sid: string, sections: Array<{ name: string; items: unknown[] }>) => sections.forEach((s) => s.items.forEach((_x, i) => { const k = getCardKey(sid, s.name, i); cards++; if (dup.has(k)) dups++; dup.add(k); valid.add(k); }));
  lessons.forEach((l) => addSections(String(l.legacyId), l.sections)); addSections("final", finalReview.sections);
  dictionaryEntries.forEach((e) => { valid.add(`dict::${e.word}`); valid.add(`dict::${e.word.toLowerCase()}`); });
  const st = loadAppState();
  (["seen", "progress", "reviews", "recall", "favorites"] as const).forEach((name) => {
    const obj = st[name] as Record<string, unknown>; const keys = Object.keys(obj);
    report.counts[name] = keys.length; const orphan = keys.filter((k) => !valid.has(k)).length;
    if (orphan) report.warnings.push(`${name}: ${orphan} داده برای کارت‌هایی دارد که دیگر در محتوای فعلی وجود ندارند.`);
  });
  if (dups) report.errors.push(`کلید کارت تکراری: ${dups}`);
  report.counts["cards"] = cards; report.counts["sessions"] = lessons.length; report.counts["dictionary"] = dictionaryEntries.length;
  for (const key of ["englishPassportGrammarDB", "englishPassportModernState", "englishPassportProgress.v1", "englishPassportLeitnerBox_v1"]) {
    try { const raw = localStorage.getItem(key); if (raw) JSON.parse(raw); } catch { report.errors.push(`${key} قابل خواندن نیست.`); }
  }
  try {
    let bytes = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) || ""; bytes += (k.length + (localStorage.getItem(k) || "").length) * 2; }
    report.counts["localStorageKB"] = Math.round(bytes / 1024);
    if (bytes > 4.5 * 1024 * 1024) report.warnings.push("حجم localStorage به محدوده‌ای نزدیک شده که ممکن است در بعضی مرورگرها محدودیت ایجاد کند.");
  } catch { report.warnings.push("حجم localStorage قابل اندازه‌گیری نیست."); }
  if (!window.indexedDB) report.warnings.push("IndexedDB در این مرورگر در دسترس نیست.");
  if (!report.errors.length && !report.warnings.length) report.info.push("هیچ ناسازگاری شناخته‌شده‌ای در داده‌های ذخیره‌شده پیدا نشد.");
  return report;
}
function repair() {
  const valid = new Set<string>();
  const add = (sid: string, sections: Array<{ name: string; items: unknown[] }>) => sections.forEach((s) => s.items.forEach((_x, i) => valid.add(getCardKey(sid, s.name, i))));
  lessons.forEach((l) => add(String(l.legacyId), l.sections)); add("final", finalReview.sections);
  dictionaryEntries.forEach((e) => { valid.add(`dict::${e.word}`); valid.add(`dict::${e.word.toLowerCase()}`); });
  let removed = 0;
  mutateAppState((s) => { for (const name of ["seen", "progress", "reviews", "recall", "favorites"] as const) { const obj = s[name] as Record<string, unknown>; for (const k of Object.keys(obj)) if (!valid.has(k)) { delete obj[k]; removed++; } } });
  return removed;
}
export function DataHealthButton() {
  const [open, setOpen] = useState(false);
  return <><Button variant="glass" onClick={() => setOpen(true)}><ShieldCheck /> سلامت داده‌ها</Button><DataHealthDialog open={open} onOpenChange={setOpen} /></>;
}
export function DataHealthDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [report, setReport] = useState<Report>(() => ({ errors: [], warnings: [], info: [], counts: {} }));
  const [note, setNote] = useState("");
  useEffect(() => { if (open) { setReport(collect()); setNote(""); } }, [open]);
  const status = report.errors.length ? "نیاز به بررسی" : report.warnings.length ? "نیاز به توجه" : "سالم";
  const text = ["English Passport — گزارش سلامت داده‌ها", `وضعیت: ${status}`, ...Object.entries(report.counts).map(([k, v]) => `${k}: ${v}`), ...report.errors.map((x) => `خطا: ${x}`), ...report.warnings.map((x) => `هشدار: ${x}`), ...report.info].join("\n");
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>سلامت داده‌ها</DialogTitle></DialogHeader>
    <p className="text-xs leading-6 text-muted-foreground">بررسی ساختار ذخیره‌سازی، داده‌های یتیم و ارجاع‌های شکسته؛ بدون تغییر در محتوای آموزشی.</p>
    <div className="rounded-xl bg-foreground/[0.04] p-3"><b>{report.errors.length ? "⚠ " : report.warnings.length ? "! " : "✓ "}{status}</b></div>
    <div className="grid grid-cols-2 gap-2 text-xs">{Object.entries(report.counts).map(([k, v]) => <div key={k} className="flex justify-between rounded-lg bg-foreground/[0.04] p-2"><span dir="ltr">{k}</span><b>{v}</b></div>)}</div>
    {[...report.errors.map((x) => ["×", x]), ...report.warnings.map((x) => ["!", x]), ...report.info.map((x) => ["✓", x])].map(([i, x], n) => <p key={n} className="text-sm leading-7"><b>{i}</b> {x}</p>)}
    {note ? <p className="text-sm font-bold" role="status">{note}</p> : null}
    <div className="flex flex-wrap gap-2"><Button variant="destructive" disabled={!report.warnings.length} onClick={() => { if (!window.confirm("فقط داده‌های یتیم پاک شوند؟ محتوای آموزشی و درس‌ها حذف نمی‌شوند.")) return; const n = repair(); setNote(`${n} رکورد یتیم پاک شد.`); setReport(collect()); }}>پاک‌سازی داده‌های یتیم</Button><Button variant="soft" onClick={() => setReport(collect())}><RefreshCw /> بررسی مجدد</Button><Button variant="soft" onClick={async () => { try { await navigator.clipboard.writeText(text); setNote("✓ کپی شد"); } catch { window.alert(text); } }}><Copy /> کپی گزارش</Button></div>
  </DialogContent></Dialog>;
}
