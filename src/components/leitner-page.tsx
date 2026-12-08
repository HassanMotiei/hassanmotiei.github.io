import { FolderPlus, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { AppShell, EmptyState, SearchField } from "@/components/app-shell";
import { LeitnerCardForm } from "@/components/quick-add";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createErrorText, createLeitnerCard, defaultLeitnerSettings, emptyLeitnerDraft, GENERAL_FOLDER, LEITNER_TYPE_LABELS, leitnerNewToday,
  readLeitnerCards, readLeitnerFolders, readLeitnerSettings, subscribeLeitner, writeLeitner, writeLeitnerSettings,
  type LeitnerCard as Card, type LeitnerDraft, type LeitnerFolder as Folder, type LeitnerSettings,
} from "@/lib/leitner-store";

// Same storage keys and scheduling as the classic Leitner box (v14), so both stay in sync.
const DAILY_KEY = "englishPassportLeitnerDailyReviews_v1";
const DAY = 86400000;
const card = "glass-panel p-4 sm:p-5";
const uid = (p: string) => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
const typeLabel: Record<string, string> = LEITNER_TYPE_LABELS;

export function LeitnerPage() {
  const [items, setItems] = useState<Card[]>([]);
  const [folders, setFolders] = useState<Folder[]>([GENERAL_FOLDER]);
  const [typeFilter, setTypeFilter] = useState("all");
  const [active, setActive] = useState("all");
  const [q, setQ] = useState("");
  const [form, setForm] = useState<LeitnerDraft | null>(null);
  const [formError, setFormError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [settings, setSettings] = useState<LeitnerSettings>(defaultLeitnerSettings);
  const [showSettings, setShowSettings] = useState(false);
  const todayDate = new Date(); const todayKey = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, "0")}-${String(todayDate.getDate()).padStart(2, "0")}`;
  const [dailyReviewCount, setDailyReviewCount] = useState(0);

  // Load after mount (server HTML has no saved data) and reload whenever any part of the app changes the box.
  useEffect(() => {
    const load = () => {
      setItems(readLeitnerCards()); setFolders(readLeitnerFolders()); setSettings(readLeitnerSettings());
      try { const value = JSON.parse(localStorage.getItem(DAILY_KEY) || "{}"); setDailyReviewCount(value.date === todayKey ? Number(value.count) || 0 : 0); } catch { setDailyReviewCount(0); }
    };
    load();
    return subscribeLeitner(load);
  }, [todayKey]);

  const persist = (nextItems: Card[], nextFolders = folders) => {
    setItems(nextItems); setFolders(nextFolders);
    if (!writeLeitner(nextItems, nextFolders)) window.alert("ذخیره انجام نشد؛ حافظه مرورگر پر است.");
  };
  const folderName = (id: string) => folders.find((f) => f.id === id)?.name ?? "عمومی";
  const now = Date.now();
  const newToday = leitnerNewToday(items);
  const reviewsToday = dailyReviewCount;
  const due = items.filter((c) => !c.due || c.due <= now);
  const saveSettings = (next: LeitnerSettings) => { setSettings(next); writeLeitnerSettings(next); };
  const visible = useMemo(() => items.filter((c) => (active === "all" || c.folderId === active) && (typeFilter === "all" || (c.type || "word") === typeFilter) && (!q || [c.word, c.meaning, c.source, c.note, c.example].join(" ").toLowerCase().includes(q.toLowerCase()))), [items, active, q, typeFilter]);

  const addFolder = () => {
    const name = window.prompt("نام پوشه جدید:")?.trim(); if (!name) return;
    if (folders.some((f) => f.name.toLowerCase() === name.toLowerCase())) return;
    const f = { id: uid("lf"), name, createdAt: Date.now() }; persist(items, [...folders, f]); setActive(f.id);
  };
  const renameFolder = () => {
    const folder = folders.find((item) => item.id === active); if (!folder || folder.id === "all") return;
    const name = window.prompt("نام جدید پوشه:", folder.name)?.trim(); if (!name) return;
    if (folders.some((item) => item.id !== folder.id && item.name.toLowerCase() === name.toLowerCase())) { window.alert("پوشه‌ای با این نام وجود دارد."); return; }
    persist(items, folders.map((item) => item.id === folder.id ? { ...item, name } : item));
  };
  const deleteFolder = () => {
    const folder = folders.find((item) => item.id === active); if (!folder || folder.id === "general") return;
    if (!window.confirm(`پوشه «${folder.name}» حذف شود؟ کارت‌های آن به پوشه عمومی منتقل می‌شوند.`)) return;
    persist(items.map((item) => item.folderId === folder.id ? { ...item, folderId: "general" } : item), folders.filter((item) => item.id !== folder.id)); setActive("all");
  };
  const save = (andReview: boolean) => {
    if (!form || !form.word.trim()) return;
    let id = editing;
    if (editing) {
      const duplicate = items.some((c) => c.id !== editing && c.word.trim().toLowerCase() === form.word.trim().toLowerCase());
      if (duplicate) { setFormError("کارت دیگری با همین متن وجود دارد."); return; }
      persist(items.map((c) => (c.id === editing ? { ...c, ...form, word: form.word.trim() } : c)));
      toast.success("کارت ویرایش شد");
    } else {
      const result = createLeitnerCard(form);
      if (!result.ok) { setFormError(createErrorText(result)); return; }
      id = result.card.id; setItems(readLeitnerCards()); toast.success("کارت به جعبه لایتنر اضافه شد");
    }
    setForm(null); setEditing(null); setFormError("");
    if (andReview && id) { setReviewId(id); setFlipped(false); }
  };
  const startReview = () => {
    if (reviewsToday >= settings.dailyReviewLimit) { window.alert(`سقف ${settings.dailyReviewLimit} مرور امروز تکمیل شده است.`); return; }
    const pool = active === "all" ? items : items.filter((c) => c.folderId === active);
    const next = pool.filter((c) => !c.due || c.due <= Date.now()).sort((a, b) => (a.due || 0) - (b.due || 0))[0];
    if (next) { setReviewId(next.id); setFlipped(false); }
  };
  const rate = (r: "again" | "hard" | "good" | "easy") => {
    const next = items.map((c) => {
      if (c.id !== reviewId) return c;
      let box = Number(c.box) || 1; let d: number;
      if (r === "again") { box = 1; d = Date.now() + 10 * 60000; }
      else if (r === "hard") d = Date.now() + Math.max(10 * 60000, Math.round((settings.intervals[box] || 1) * DAY * 0.5));
      else if (r === "good") { box = Math.min(6, box + 1); d = Date.now() + (settings.intervals[box] || 60) * DAY; }
      else { box = Math.min(6, box + 2); d = Date.now() + (settings.intervals[box] || 60) * DAY; }
      return { ...c, box, due: d, lastReview: Date.now(), reviews: (c.reviews || 0) + 1 };
    });
    persist(next);
    const reviewCount = reviewsToday + 1; setDailyReviewCount(reviewCount); try { localStorage.setItem(DAILY_KEY, JSON.stringify({ date: todayKey, count: reviewCount })); } catch { /* storage full */ }
    const remaining = next.filter((c) => c.id !== reviewId && (active === "all" || c.folderId === active) && (!c.due || c.due <= Date.now()));
    setReviewId(reviewsToday + 1 >= settings.dailyReviewLimit ? null : remaining[0]?.id ?? null); setFlipped(false);
  };
  const reviewing = items.find((c) => c.id === reviewId);

  return <AppShell title="جعبه لایتنر" subtitle={`${items.length} کارت · ${due.length} آماده مرور`} actions={<div className="flex flex-wrap gap-2"><Button variant="glass" onClick={() => setShowSettings((value) => !value)}>تنظیمات مرور</Button><Button onClick={() => { setForm(emptyLeitnerDraft(active === "all" ? folders[0]?.id ?? "general" : active)); setEditing(null); setFormError(""); }}><Plus /> افزودن کارت</Button><Button variant="success" onClick={startReview} disabled={!items.length || reviewsToday >= settings.dailyReviewLimit}><RotateCcw /> شروع مرور</Button></div>}>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[["کل کارت‌ها", items.length], ["آماده مرور", due.length], ["جعبه ۶ (مسلط)", items.filter((c) => (c.box || 1) >= 6).length], ["پوشه‌ها", folders.length]].map(([l, v]) => <div key={l} className="glass-panel p-4"><p className="text-xs text-muted-foreground">{l}</p><p className="mt-1 font-display text-2xl font-black">{v}</p></div>)}
    </div>
    <section className={`${card} mt-3`}><div className="mb-2 flex items-center justify-between"><b>توزیع کارت‌ها در جعبه‌ها</b><small className="text-muted-foreground">تعداد کارت در هر سطح</small></div><div className="grid grid-cols-3 gap-2 sm:grid-cols-6">{Array.from({ length: 6 }, (_, index) => index + 1).map((box) => <div key={box} className="rounded-lg bg-glass-strong p-2 text-center"><small className="text-muted-foreground">جعبه {box}</small><b className="mt-1 block text-lg">{items.filter((item) => (item.box || 1) === box).length}</b><small className="text-[11px] text-muted-foreground">{items.filter((item) => (item.box || 1) === box && (!item.due || item.due <= now)).length} سررسید</small></div>)}</div></section>

    <section className={`${card} mt-4`}><div className="flex flex-wrap items-center justify-between gap-2"><b>هدف امروز</b><span className="text-xs text-muted-foreground">کارت جدید {newToday}/{settings.dailyNewLimit} · مرور {reviewsToday}/{settings.dailyReviewLimit}</span></div><div className="mt-2 grid grid-cols-2 gap-2"><div className="rounded-xl bg-glass-strong p-3"><small className="text-muted-foreground">هدف کارت جدید</small><input className="mt-1 w-full" type="range" min="0" max="50" value={settings.dailyNewLimit} onChange={(event) => saveSettings({ ...settings, dailyNewLimit: Number(event.target.value) })} /></div><div className="rounded-xl bg-glass-strong p-3"><small className="text-muted-foreground">سقف مرور روزانه</small><input className="mt-1 w-full" type="range" min="1" max="200" value={settings.dailyReviewLimit} onChange={(event) => saveSettings({ ...settings, dailyReviewLimit: Number(event.target.value) })} /></div></div></section>
    {showSettings ? <section className={`${card} mt-3`}><b>فاصله زمانی جعبه‌ها (روز)</b><p className="mt-1 text-xs text-muted-foreground">ترتیب جعبه ۱ تا ۶؛ تغییرات فقط روی زمان‌بندی مرورهای بعدی اثر می‌گذارد.</p><div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">{settings.intervals.slice(1).map((value, index) => <label key={index} className="text-xs">جعبه {index + 1}<Input type="number" min="1" max="365" value={value} onChange={(event) => { const intervals = [...settings.intervals]; intervals[index + 1] = Math.max(1, Math.min(365, Number(event.target.value) || 1)); saveSettings({ ...settings, intervals }); }} /></label>)}</div></section> : null}
    {reviewing ? <div className="glass-panel mt-5 p-5">
      <div className="flex justify-between text-xs text-muted-foreground"><span>{folderName(reviewing.folderId)} · جعبه {reviewing.box || 1} از ۶</span><span>مرور {reviewing.reviews || 0} بار</span></div>
      <button type="button" className="mt-4 grid min-h-48 w-full place-items-center rounded-2xl bg-glass-strong p-6 text-center" onClick={() => setFlipped(!flipped)}>
        <div><p dir="ltr" className="font-display text-2xl font-bold">{reviewing.word}</p>{flipped ? <div className="mt-4 space-y-1"><p className="text-lg">{reviewing.meaning || "—"}</p>{reviewing.pron ? <p className="text-sm text-muted-foreground">{reviewing.pron}</p> : null}{reviewing.example ? <p dir="ltr" className="text-sm italic text-muted-foreground">{reviewing.example}</p> : null}{reviewing.note ? <p className="whitespace-pre-wrap text-sm text-muted-foreground">{reviewing.note}</p> : null}</div> : <p className="mt-4 text-sm text-muted-foreground">برای دیدن پاسخ لمس کن</p>}</div>
      </button>
      {flipped ? <div className="mt-4 grid grid-cols-4 gap-2"><Button variant="soft" onClick={() => rate("again")}>دوباره</Button><Button variant="soft" onClick={() => rate("hard")}>سخت</Button><Button onClick={() => rate("good")}>خوب</Button><Button variant="success" onClick={() => rate("easy")}>آسان</Button></div> : null}
      <Button className="mt-3 w-full" variant="glass" onClick={() => setReviewId(null)}>پایان مرور</Button>
    </div> : null}

    {form ? <div className="glass-panel mt-5 grid gap-3 p-4 sm:p-5">
      <h2 className="font-bold">{editing ? "ویرایش کارت" : "افزودن کارت جدید"}</h2>
      <LeitnerCardForm value={form} onChange={(next) => { setForm(next); setFormError(""); }} folders={folders} onFolderCreated={() => setFolders(readLeitnerFolders())} />
      {formError ? <p role="alert" className="rounded-lg bg-destructive/10 p-2 text-xs font-semibold text-destructive">{formError}</p> : null}
      <div className="flex flex-wrap gap-2"><Button onClick={() => save(false)} disabled={!form.word.trim()}>ذخیره</Button><Button variant="success" onClick={() => save(true)} disabled={!form.word.trim()}>ذخیره و مرور</Button><Button variant="glass" onClick={() => { setForm(null); setEditing(null); setFormError(""); }}>لغو</Button></div>
    </div> : null}

    <div className="mt-5 flex flex-wrap items-center gap-2">
      {[{ id: "all", name: "همه" }, ...folders].map((f) => <Button key={f.id} size="sm" variant={active === f.id ? "ink" : "glass"} onClick={() => setActive(f.id)}>{f.name} ({f.id === "all" ? items.length : items.filter((c) => c.folderId === f.id).length} · {f.id === "all" ? due.length : items.filter((c) => c.folderId === f.id && (!c.due || c.due <= now)).length} موعد)</Button>)}
      <Button size="sm" variant="soft" onClick={addFolder}><FolderPlus /> پوشه جدید</Button>
      {active !== "all" && active !== "general" ? <><Button size="sm" variant="glass" onClick={renameFolder}>تغییر نام پوشه</Button><Button size="sm" variant="destructive" onClick={deleteFolder}>حذف پوشه</Button></> : null}
    </div>
    <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="فیلتر نوع کارت">{[["all", "همه انواع"], ...Object.entries(typeLabel)].map(([value, label]) => <Button key={value} size="sm" variant={typeFilter === value ? "default" : "glass"} onClick={() => setTypeFilter(value)}>{label} ({value === "all" ? items.length : items.filter((c) => (c.type || "word") === value).length})</Button>)}</div>
    <div className="mt-3"><SearchField value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجو در کارت‌ها…" /></div>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {visible.length ? visible.map((c) => <div key={c.id} className="glass-panel p-4">
        <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p dir="ltr" className="break-words text-left font-bold">{c.word}</p><p className="text-sm text-muted-foreground">{c.meaning}</p>{c.example ? <p dir="ltr" className="mt-1 text-left text-xs italic text-muted-foreground">{c.example}</p> : null}<p className="mt-1 text-xs text-muted-foreground">{folderName(c.folderId)} · {typeLabel[c.type ?? "word"] ?? c.type} · جعبه {c.box || 1}{c.source ? ` · ${c.source}` : ""}</p></div>
          <div className="flex shrink-0 gap-1"><Button size="sm" variant="soft" onClick={() => { setEditing(c.id); setFormError(""); setForm({ word: c.word, meaning: c.meaning ?? "", pron: c.pron ?? "", type: c.type ?? "word", source: c.source ?? "", note: c.note ?? "", example: c.example ?? "", folderId: c.folderId }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>ویرایش</Button><Button size="icon" variant="glass" aria-label="حذف" onClick={() => window.confirm("این کارت حذف شود؟") && persist(items.filter((x) => x.id !== c.id))}><Trash2 /></Button></div></div>
      </div>) : <div className="sm:col-span-2"><EmptyState title="هنوز کارتی نداری" text="با «افزودن کارت» واژه یا جمله‌ای را به جعبه لایتنر اضافه کن." /></div>}
    </div>
  </AppShell>;
}
