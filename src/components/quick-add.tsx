import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronDown, FolderPlus, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  addLeitnerFolder, createErrorText, createLeitnerCard, emptyLeitnerDraft, LEITNER_TYPE_LABELS, readLeitnerFolders, subscribeLeitner,
  type LeitnerDraft, type LeitnerFolder, type LeitnerType,
} from "@/lib/leitner-store";

const selectClass = "h-10 w-full rounded-xl border bg-background px-3 text-sm";
const placeholders: Record<LeitnerType, string> = { word: "e.g. reliable", phrase: "e.g. take care of", sentence: "e.g. I have been working here for two years." };

/** One form for adding or editing a Leitner card; used by the quick-add window and the Leitner page. */
export function LeitnerCardForm({ value, onChange, folders, onFolderCreated, compact }: {
  value: LeitnerDraft; onChange: (next: LeitnerDraft) => void; folders: LeitnerFolder[]; onFolderCreated?: (folder: LeitnerFolder) => void; compact?: boolean;
}) {
  const [more, setMore] = useState(!compact);
  const set = (patch: Partial<LeitnerDraft>) => onChange({ ...value, ...patch });
  const type = (value.type in LEITNER_TYPE_LABELS ? value.type : "word") as LeitnerType;
  const newFolder = () => {
    const name = window.prompt("نام پوشه جدید:")?.trim(); if (!name) return;
    const folder = addLeitnerFolder(name);
    if (!folder) { window.alert("ساخت پوشه انجام نشد."); return; }
    onFolderCreated?.(folder); set({ folderId: folder.id });
  };
  return <div className="grid min-w-0 gap-3">
    <div role="radiogroup" aria-label="نوع محتوا" className="grid grid-cols-3 gap-1 rounded-xl bg-foreground/[0.05] p-1">
      {(Object.keys(LEITNER_TYPE_LABELS) as LeitnerType[]).map((key) => <button key={key} type="button" role="radio" aria-checked={type === key} onClick={() => set({ type: key })} className={`h-9 rounded-lg text-sm font-bold transition-colors ${type === key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-foreground/5"}`}>{LEITNER_TYPE_LABELS[key]}</button>)}
    </div>
    <label className="grid gap-1 text-xs font-semibold">متن انگلیسی *
      {type === "word" ? <Input data-leitner-word dir="ltr" className="text-left text-base" value={value.word} onChange={(e) => set({ word: e.target.value })} placeholder={placeholders[type]} autoFocus />
        : <Textarea data-leitner-word dir="ltr" className="min-h-20 text-left text-base" value={value.word} onChange={(e) => set({ word: e.target.value })} placeholder={placeholders[type]} autoFocus />}
    </label>
    <label className="grid gap-1 text-xs font-semibold">ترجمه فارسی<Textarea className="min-h-16" value={value.meaning} onChange={(e) => set({ meaning: e.target.value })} placeholder="معنی یا ترجمه…" /></label>
    <label className="grid gap-1 text-xs font-semibold">مثال<Textarea dir="ltr" className="min-h-16 text-left" value={value.example} onChange={(e) => set({ example: e.target.value })} placeholder="An example sentence…" /></label>
    <label className="grid gap-1 text-xs font-semibold">توضیحات / یادداشت<Textarea className="min-h-16" value={value.note} onChange={(e) => set({ note: e.target.value })} placeholder="نکته، کاربرد یا دلیل مهم بودن…" /></label>
    {compact ? <button type="button" className="flex items-center gap-1 text-xs font-bold text-primary" aria-expanded={more} onClick={() => setMore((v) => !v)}><ChevronDown className={`size-4 transition-transform ${more ? "rotate-180" : ""}`} /> تلفظ، پوشه و منبع</button> : null}
    {more ? <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-xs font-semibold">تلفظ<Input value={value.pron} onChange={(e) => set({ pron: e.target.value })} placeholder="مثلاً: ری‌لای‌اِبل" /></label>
      <label className="grid gap-1 text-xs font-semibold">منبع<Input value={value.source} onChange={(e) => set({ source: e.target.value })} placeholder="فیلم، زیرنویس، جلسه…" /></label>
      <div className="grid gap-1 text-xs font-semibold sm:col-span-2">پوشه
        <div className="flex gap-2"><select aria-label="پوشه" className={selectClass} value={value.folderId} onChange={(e) => set({ folderId: e.target.value })}>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select><Button type="button" variant="soft" size="icon" onClick={newFolder} aria-label="پوشه جدید"><FolderPlus /></Button></div>
      </div>
    </div> : null}
  </div>;
}

const routeSource = (pathname: string) => {
  const session = pathname.match(/^\/sessions\/(\d+)/); if (session) return `جلسه ${session[1]}`;
  const day = pathname.match(/^\/plan\/(\d+)/); if (day) return `نقشه راه · روز ${day[1]}`;
  const names: Record<string, string> = { "/dictionary": "دیکشنری", "/grammar": "گرامر", "/notes": "یادداشت‌ها", "/subtitles": "زیرنویس", "/final-review": "مرور نهایی", "/reverse-translation": "ترجمه معکوس", "/review": "مرور", "/quiz": "آزمون" };
  return names[pathname] ?? "";
};

/** Always-available button that opens the quick-add window (mounted once in the root layout). */
export function QuickAddButton() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const [folders, setFolders] = useState<LeitnerFolder[]>([]);
  const [draft, setDraft] = useState<LeitnerDraft>(emptyLeitnerDraft());
  const [error, setError] = useState("");
  const selection = useRef("");
  const onLeitnerPage = pathname.startsWith("/leitner");
  // Tell the day dock (launcher + Leitner +) to step aside while this dialog is open.
  useEffect(() => { window.dispatchEvent(new CustomEvent("english-passport:quick-add-state", { detail: { open } })); return () => { if (open) window.dispatchEvent(new CustomEvent("english-passport:quick-add-state", { detail: { open: false } })); }; }, [open]);
  useEffect(() => { const load = () => setFolders(readLeitnerFolders()); load(); return subscribeLeitner(load); }, []);
  const show = useCallback((providedText?: string, sourceOverride?: string) => {
    const all = readLeitnerFolders(); setFolders(all);
    const text = String(providedText ?? selection.current).trim().slice(0, 2000);
    setDraft({ ...emptyLeitnerDraft(all[0]?.id), word: text, type: text.split(/\s+/).length > 4 ? "sentence" : text.includes(" ") ? "phrase" : "word", source: sourceOverride || routeSource(pathname) });
    setError(""); setOpen(true);
  }, [pathname]);
  useEffect(() => {
    const handleQuickAdd = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string; source?: string }>).detail;
      show(detail?.text, detail?.source);
    };
    window.addEventListener("english-passport:quick-add", handleQuickAdd);
    return () => window.removeEventListener("english-passport:quick-add", handleQuickAdd);
  }, [show]);
  const save = (keepOpen: boolean) => {
    const result = createLeitnerCard(draft);
    if (!result.ok) { setError(createErrorText(result)); return; }
    toast.success(`${LEITNER_TYPE_LABELS[(result.card.type as LeitnerType) ?? "word"] ?? "کارت"} به جعبه لایتنر اضافه شد`, { description: result.card.word.slice(0, 80) });
    if (keepOpen) { setDraft({ ...emptyLeitnerDraft(draft.folderId), type: draft.type, source: draft.source }); setError(""); }
    else setOpen(false);
  };
  return <>
    {onLeitnerPage ? null : <button
      type="button"
      aria-label="افزودن سریع لغت، عبارت یا جمله"
      title="افزودن سریع لغت، عبارت یا جمله"
      onPointerDown={() => { try { selection.current = String(window.getSelection()?.toString() || ""); } catch { selection.current = ""; } }}
      onClick={show}
      className="quick-add-fab"
    ><Plus className="size-6" /><span className="hidden sm:inline">افزودن سریع</span></button>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="quick-add-dialog" onOpenAutoFocus={(event) => { event.preventDefault(); window.requestAnimationFrame(() => document.querySelector<HTMLElement>(".quick-add-dialog [data-leitner-word]")?.focus()); }}>
        <DialogHeader className="text-right sm:text-right">
          <DialogTitle>افزودن سریع به جعبه لایتنر</DialogTitle>
          <DialogDescription>لغت، عبارت یا جمله جدید بلافاصله در جعبه لایتنر و صف مرور قرار می‌گیرد.</DialogDescription>
        </DialogHeader>
        <form className="grid min-w-0 gap-3" onSubmit={(e) => { e.preventDefault(); save(false); }}>
          <LeitnerCardForm compact value={draft} onChange={(next) => { setDraft(next); if (error) setError(""); }} folders={folders} onFolderCreated={() => setFolders(readLeitnerFolders())} />
          {error ? <p role="alert" className="rounded-lg bg-destructive/10 p-2 text-xs font-semibold text-destructive">{error}</p> : null}
          <div className="grid grid-cols-2 gap-2">
            <Button type="submit" disabled={!draft.word.trim()}>ذخیره</Button>
            <Button type="button" variant="soft" disabled={!draft.word.trim()} onClick={() => save(true)}>ذخیره و بعدی</Button>
          </div>
          <Button type="button" variant="link" size="sm" asChild><Link to="/leitner" onClick={() => setOpen(false)}>مشاهده جعبه لایتنر</Link></Button>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
