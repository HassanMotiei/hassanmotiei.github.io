import { Check, Columns2, Eye, PenLine, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { MarkdownPreview } from "@/components/markdown-preview";
import { isStructuredDayLesson, StructuredDayLesson } from "@/components/structured-day-lesson";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

type Mode = "preview" | "edit" | "split";

/**
 * Large reading/editing window for long Markdown content (roadmap day notes, notes library).
 * Full screen on phones; the header with save and close always stays visible while the body scrolls.
 * Closing with unsaved changes asks first, so typed text is never lost by accident.
 */
export function ContentViewerDialog({ open, onOpenChange, title, subtitle, value, onSave, before, floating, startMode = "preview", placeholder, asteriskLists = false, variant = "plain" }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; subtitle?: string; value: string;
  /** Optional overlay pinned inside the window (e.g. the day audio player); a function receives the current draft text. */
  floating?: ReactNode | ((draft: string) => ReactNode);
  onSave?: (next: string) => void; before?: ReactNode; startMode?: Mode; placeholder?: string; asteriskLists?: boolean; variant?: "plain" | "lesson";
}) {
  const [draft, setDraft] = useState(value);
  const [mode, setMode] = useState<Mode>(startMode);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const wasOpen = useRef(false);
  // Fresh copy each time the window opens; while open, outside changes don't clobber typing.
  useEffect(() => {
    if (open && !wasOpen.current) { setDraft(value); setMode(onSave ? startMode : "preview"); setSavedAt(null); }
    wasOpen.current = open;
  }, [open, value, startMode, onSave]);
  const dirty = !!onSave && draft !== value;
  const save = () => { if (!onSave) return; onSave(draft); setSavedAt(Date.now()); };
  const requestClose = () => {
    if (dirty) {
      if (window.confirm("تغییرات ذخیره نشده‌اند. ذخیره و بسته شود؟")) { save(); onOpenChange(false); return; }
      if (!window.confirm("بدون ذخیره بسته شود؟ متن تایپ‌شده از بین می‌رود.")) return;
    }
    onOpenChange(false);
  };
  const editor = <Textarea dir="auto" aria-label="ویرایش متن" className="h-full min-h-[50dvh] w-full resize-none bg-glass-strong font-mono text-[14px] leading-7" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder ?? "متن را با Markdown بنویس؛ عنوان، فهرست، جدول، کد…"} />;
  const preview = <div className="min-w-0">{before}{draft.trim() ? (isStructuredDayLesson(draft) ? <StructuredDayLesson source={draft} onChangeSource={onSave ? setDraft : undefined} /> : <MarkdownPreview value={draft} asteriskLists={asteriskLists} variant={variant} />) : <p className="py-6 text-center text-sm text-muted-foreground">{onSave ? "هنوز متنی نوشته نشده است. برای نوشتن، «ویرایش» را بزن." : "محتوایی برای نمایش وجود ندارد."}</p>}</div>;
  return <Dialog open={open} onOpenChange={(next) => { if (!next) requestClose(); else onOpenChange(true); }}>
    <DialogContent dir="ltr" className={`content-viewer ${variant === "lesson" ? "lesson-content-viewer" : ""}` } onEscapeKeyDown={(e) => { if (dirty) { e.preventDefault(); requestClose(); } }} onInteractOutside={(e) => { e.preventDefault(); }}>
      {/* The dialog element itself must be LTR: react-remove-scroll reads its direction to interpret horizontal
              scroll gestures, and an RTL lock root cancels every swipe/wheel on LTR scroll areas such as wide tables
              and code blocks. The RTL layout lives on an inner display:contents wrapper instead. */}
      <div dir="rtl" className="contents">
      <header className={`flex flex-col gap-2 border-b border-border bg-background/95 px-3 py-2.5 backdrop-blur sm:px-5 sm:py-3 ${variant === "lesson" ? "shrink" : "shrink-0"}`}>
        <div className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1">
            <DialogTitle className="break-words text-base font-black leading-7 sm:text-lg">{title}</DialogTitle>
            <DialogDescription className="break-words text-xs">{subtitle || (dirty ? "تغییرات ذخیره نشده" : savedAt ? "ذخیره شد" : "نمای کامل محتوا")}</DialogDescription>
          </div>
          <Button size="icon" variant="glass" className="shrink-0" aria-label="بستن" onClick={requestClose}><X /></Button>
        </div>
        {onSave ? <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant={mode === "preview" ? "default" : "glass"} onClick={() => setMode("preview")}><Eye /> پیش‌نمایش</Button>
          <Button size="sm" variant={mode === "edit" ? "default" : "glass"} onClick={() => setMode("edit")}><PenLine /> ویرایش</Button>
          <Button size="sm" variant={mode === "split" ? "default" : "glass"} className="hidden md:inline-flex" onClick={() => setMode("split")}><Columns2 /> دو ستونه</Button>
          <span className="mr-auto flex items-center gap-2">
            <span className={`text-[11px] font-semibold ${dirty ? "text-destructive" : "text-success"}`} role="status">{dirty ? "ذخیره نشده" : savedAt ? <><Check className="inline size-3" /> ذخیره شد</> : ""}</span>
            <Button size="sm" variant="success" disabled={!dirty} onClick={save}><Check /> ذخیره</Button>
          </span>
        </div> : null}
      </header>
      {typeof floating === "function" ? floating(draft) : floating}
      <div className={`min-h-0 flex-1 overscroll-contain px-3 py-4 sm:px-6 ${variant === "lesson" ? "overflow-visible flex-none" : "overflow-y-auto"}`}>
        {mode === "edit" ? editor : mode === "split" ? <div className="grid h-full min-h-0 gap-4 md:grid-cols-2"><div className="min-h-0">{editor}</div><div className="min-w-0 rounded-xl border bg-glass-strong p-3">{preview}</div></div> : preview}
      </div>
    </div>
      </DialogContent>
  </Dialog>;
}
