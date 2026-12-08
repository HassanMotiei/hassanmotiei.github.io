import { CircleAlert, CircleCheck, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { runInstallChecks, usePwaInstall, type InstallCheck } from "@/lib/pwa-install";

/** Guides users to install the published PWA as an app, never as a home-screen shortcut. */
export function InstallAppCard({ className = "" }: { className?: string }) {
  const { env, canPrompt, installed, install } = usePwaInstall();
  const [checks, setChecks] = useState<InstallCheck[] | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => { let alive = true; void runInstallChecks().then((result) => { if (alive) setChecks(result); }); return () => { alive = false; }; }, [env.standalone, installed]);
  const failed = checks?.filter((check) => !check.ok) ?? [];
  const run = async () => { const outcome = await install(); setMessage(outcome === "accepted" ? "نصب شروع شد؛ چند ثانیه بعد آیکن برنامه در لانچر ظاهر می‌شود." : outcome === "dismissed" ? "نصب لغو شد. هر وقت خواستی دوباره بزن." : "الان مرورگر اجازه‌ی نصب مستقیم نمی‌دهد؛ راهنمای پایین را ببین."); };
  return <section className={className}>
    <Smartphone className="text-primary" />
    <h2 className="mt-3 font-extrabold">نصب برنامه روی گوشی</h2>
    {env.standalone || installed ? <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-success"><CircleCheck className="size-4" /> برنامه همین الان به‌صورت نصب‌شده (تمام‌صفحه) اجرا می‌شود.</p> : <>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">برای اینکه English Passport مانند یک برنامه مستقل و تمام‌صفحه نصب شود، فقط از گزینه «Install app / نصب برنامه» در Chrome و روی نشانی اصلیِ منتشرشده استفاده کن. گزینه «Add to Home screen / افزودن به صفحه اصلی» را انتخاب نکن؛ آن گزینه ممکن است فقط میانبر بسازد.</p>
      {canPrompt ? <Button className="mt-3" onClick={() => void run()}><Smartphone /> نصب برنامه</Button> : null}
      {message ? <p role="status" className="mt-2 text-sm font-semibold text-primary">{message}</p> : null}
      {!canPrompt ? <p className="mt-3 rounded-xl bg-foreground/[0.04] p-3 text-sm leading-7">{env.isPreviewHost ? <>این صفحه پیش‌نمایش است و برای نصب مناسب نیست. آن را ببند و نشانی اصلیِ منتشرشده را مستقیماً در Chrome باز کن؛ سپس منوی ⋮ و گزینه <b>«Install app / نصب برنامه»</b> را انتخاب کن. از «Add to Home screen» استفاده نکن.</> : <>در Chrome منوی ⋮ را باز کن و فقط گزینه <b>«Install app / نصب برنامه»</b> را انتخاب کن. اگر این گزینه نمایش داده نمی‌شود، وضعیت شرایط زیر را بررسی کن؛ «Add to Home screen» جایگزین نصب برنامه نیست.</>}</p> : null}
    </>}
    <ul className="mt-3 space-y-1.5 text-sm" aria-label="وضعیت شرایط نصب">
      {(checks ?? []).map((check) => <li key={check.id} className="flex items-start gap-2">
        {check.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />}
        <span className="min-w-0"><span className={check.ok ? "" : "font-semibold"}>{check.label}</span>{check.detail ? <span className="block text-xs leading-6 text-muted-foreground">{check.detail}</span> : null}</span>
      </li>)}
      {checks === null ? <li className="text-xs text-muted-foreground">در حال بررسی شرایط نصب…</li> : null}
    </ul>
    {checks && !failed.length && !env.standalone && !installed && !canPrompt ? <p className="mt-2 text-xs leading-6 text-muted-foreground">همه‌ی شرایط درست است. اگر هنوز دکمه نصب نیامد، صفحه را ببند، یک‌بار دیگر باز کن و چند ثانیه صبر کن؛ Chrome گاهی چند بازدید لازم دارد.</p> : null}
  </section>;
}
