import { Download, ExternalLink, Eye, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Read-only preview of the original single-file index.html.
 * The page runs inside an iframe with an opaque origin (sandbox without allow-same-origin) and an in-memory
 * localStorage shim, so it cannot read or overwrite the real app data. Nothing done in it is saved.
 */
const STORAGE_SHIM = `<script>(function(){try{var m={};var s={getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null}};Object.defineProperty(s,'length',{get:function(){return Object.keys(m).length}});Object.defineProperty(window,'localStorage',{value:s,configurable:true});Object.defineProperty(window,'sessionStorage',{value:s,configurable:true});}catch(e){}})();</script>`;
const classicUrl = () => (typeof document === "undefined" ? "/classic/index.html" : new URL("classic/index.html", document.baseURI).href);

export function ClassicPreviewSection({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [html, setHtml] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [key, setKey] = useState(0);
  const [href, setHref] = useState("/classic/index.html");
  useEffect(() => setHref(classicUrl()), []);

  const load = async () => {
    setStatus("loading");
    try {
      const res = await fetch(classicUrl(), { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      setHtml(/<head[^>]*>/i.test(text) ? text.replace(/<head[^>]*>/i, (m) => m + STORAGE_SHIM) : STORAGE_SHIM + text);
      setStatus("ready");
    } catch { setStatus("error"); }
  };
  const show = () => { setOpen(true); if (status !== "ready") void load(); };

  return <section className={className}>
    <Eye className="text-primary" />
    <h2 className="mt-3 font-extrabold">نمایش و پیش‌نمایش index.html</h2>
    <p className="mt-2 text-sm leading-7 text-muted-foreground">نسخهٔ کلاسیک و تک‌فایلی برنامه را فقط برای مشاهده و مقایسه باز کن. پیش‌نمایش جدا از داده‌های واقعی اجرا می‌شود و هیچ تغییری در پیشرفت، یادداشت‌ها یا بکاپ‌ات نمی‌دهد.</p>
    <div className="mt-4 flex flex-wrap gap-2">
      <Button onClick={show}><Eye /> پیش‌نمایش</Button>
      <Button variant="soft" asChild><a href={href} download="index.html"><Download /> دانلود فایل</a></Button>
      <Button variant="glass" onClick={() => { if (window.confirm("در تب جدید، نسخهٔ کلاسیک روی همان داده‌های واقعی اجرا می‌شود و ممکن است آن‌ها را تغییر دهد. قبل از ادامه بکاپ گرفته‌ای؟")) window.open(href, "_blank", "noopener"); }}><ExternalLink /> باز کردن در تب جدید</Button>
    </div>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="flex h-[92vh] max-w-5xl flex-col gap-3">
        <DialogHeader><DialogTitle>پیش‌نمایش index.html (فقط خواندنی)</DialogTitle></DialogHeader>
        <p className="text-xs text-muted-foreground">تغییرات اینجا ذخیره نمی‌شوند و با بستن پنجره پاک می‌شوند.</p>
        <div className="flex gap-2"><Button size="sm" variant="soft" onClick={() => setKey((k) => k + 1)} disabled={status !== "ready"}><RefreshCw /> بارگذاری دوباره</Button></div>
        {status === "loading" ? <p className="py-10 text-center text-sm" role="status">در حال بارگذاری…</p> : null}
        {status === "error" ? <p className="py-10 text-center text-sm text-destructive" role="alert">فایل کلاسیک بارگذاری نشد. اتصال را بررسی کن و دوباره امتحان کن.</p> : null}
        {status === "ready" ? <iframe key={key} title="پیش‌نمایش index.html" srcDoc={html} sandbox="allow-scripts allow-forms allow-modals allow-popups" className="min-h-0 w-full flex-1 rounded-xl border bg-white" /> : null}
      </DialogContent>
    </Dialog>
  </section>;
}
