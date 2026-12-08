import { BackupRuntime } from "@/components/backup-center";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  ClientOnly,
} from "@tanstack/react-router";
import { QuickAddButton } from "@/components/quick-add";
import "@/lib/pwa-install"; // captures `beforeinstallprompt` as early as possible
import { Toaster } from "@/components/ui/sonner";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#e6f0fe", media: "(prefers-color-scheme: light)" },
      { name: "theme-color", content: "#020618", media: "(prefers-color-scheme: dark)" },
      { name: "author", content: "English Passport" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <head>
        <HeadContent />
        {/* Web fonts load after the first paint: a render-blocking Google Fonts <link> kept the OS splash screen up on slow/filtered networks. */}
        <script dangerouslySetInnerHTML={{ __html: `try{var f=document.createElement("link");f.rel="stylesheet";f.href="https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700;800;900&family=Vazirmatn:wght@400;500;600;700;800;900&display=swap";document.head.appendChild(f)}catch(e){}` }} />
        <script dangerouslySetInnerHTML={{ __html: `try{const s=JSON.parse(localStorage.getItem("englishPassportAppState")||"null");const t=s&&s.settings&&s.settings.theme;const d=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}` }} />
        <style>{`
          #app-boot-skeleton{position:fixed;inset:0;z-index:10000;overflow:auto;background:var(--background,#f1f3fa);color:var(--foreground,#263653);opacity:1;visibility:visible;transition:opacity .24s ease,visibility .24s ease;font-family:system-ui,sans-serif;pointer-events:auto}
          #app-boot-skeleton.is-ready{opacity:0;visibility:hidden;pointer-events:none}
          .boot-skeleton-inner{width:min(100% - 32px,760px);margin:0 auto;padding:36px 0 96px}
          .boot-skeleton-header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:46px}
          .boot-skeleton-brand{display:grid;gap:9px;justify-items:end;min-width:0}.boot-skeleton-brand-main{width:190px;height:18px}.boot-skeleton-brand-sub{width:142px;height:11px}
          .boot-skeleton-actions{display:flex;align-items:center;gap:9px;flex:none}.boot-skeleton-action{display:block;position:relative;overflow:hidden;width:42px;height:42px;border:1px solid var(--border,rgba(130,145,175,.22));border-radius:50%;background:var(--card,rgba(130,145,175,.12))}
          .boot-skeleton-line,.boot-skeleton-stats span,.boot-skeleton-block,.boot-skeleton-nav i{display:block;position:relative;overflow:hidden;border-radius:999px;background:var(--muted,#e1e6f0)}
          .boot-skeleton-line:after,.boot-skeleton-stats span:after,.boot-skeleton-block:after,.boot-skeleton-nav i:after,.boot-skeleton-action:after{content:'';position:absolute;inset:0;transform:translateX(-100%);background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--foreground,#263653) 10%,transparent),transparent);animation:boot-shimmer 1.35s infinite}
          .boot-skeleton-greeting{display:grid;justify-items:end;gap:14px;margin-bottom:28px}.boot-skeleton-short{width:35%;height:14px}.boot-skeleton-title{width:74%;height:32px}
          .boot-skeleton-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:28px}.boot-skeleton-stats span{height:52px;border-radius:20px}
          .boot-skeleton-card{padding:22px;margin-bottom:18px;border:1px solid var(--border,rgba(130,145,175,.22));border-radius:28px;background:color-mix(in srgb,var(--card,#fff) 78%,transparent)}.boot-skeleton-card .boot-skeleton-line{margin:0 0 14px auto}.boot-skeleton-medium{width:42%;height:17px}.boot-skeleton-wide{width:100%;height:12px}.boot-skeleton-block{height:108px;margin-top:22px;border-radius:22px}.boot-skeleton-course{padding:24px;min-height:230px}.boot-skeleton-card-small{min-height:130px}
          .boot-skeleton-nav{position:fixed;inset:auto 0 0;display:flex;justify-content:space-around;gap:12px;padding:15px 20px max(16px,env(safe-area-inset-bottom));border-top:1px solid var(--border,rgba(130,145,175,.22));background:color-mix(in srgb,var(--background,#fff) 92%,transparent)}.boot-skeleton-nav i{width:42px;height:32px;border-radius:12px}
          @keyframes boot-shimmer{to{transform:translateX(100%)}}
          .boot-skeleton-progress{position:fixed;top:0;left:0;right:0;height:3px;overflow:hidden;background:color-mix(in srgb,var(--primary,#2563eb) 16%,transparent)}.boot-skeleton-progress:after{content:'';position:absolute;inset:0 auto 0 0;width:38%;border-radius:3px;background:linear-gradient(90deg,var(--primary,#2563eb),#f5b942);animation:boot-progress 1.2s ease-in-out infinite}
          @keyframes boot-progress{0%{transform:translateX(-100%)}100%{transform:translateX(280%)}}
          .boot-skeleton-logo{display:flex;align-items:center;gap:11px;min-width:0}.boot-skeleton-logo img{width:44px;height:44px;border-radius:13px;box-shadow:0 6px 18px rgba(37,99,235,.28);animation:boot-pulse 1.8s ease-in-out infinite}.boot-skeleton-logo b{font-size:18px;font-weight:800;letter-spacing:.2px;white-space:nowrap}.boot-skeleton-logo span{display:block;font-size:11px;opacity:.6;margin-top:2px}
          @keyframes boot-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
          @media(min-width:760px){.boot-skeleton-inner{padding-top:52px}.boot-skeleton-greeting{margin-bottom:34px}.boot-skeleton-course{min-height:270px}.boot-skeleton-stats span{height:62px}}
          @media(prefers-reduced-motion:reduce){.boot-skeleton-progress:after,.boot-skeleton-logo img{animation:none}.boot-skeleton-line:after,.boot-skeleton-stats span:after,.boot-skeleton-block:after,.boot-skeleton-nav i:after,.boot-skeleton-action:after{animation:none}}
        `}</style>
      </head>
      <body>
        <div id="app-boot-skeleton" aria-hidden="true">
          <div className="boot-skeleton-progress" />
          <div className="boot-skeleton-inner">
            <div className="boot-skeleton-header"><div className="boot-skeleton-actions"><i className="boot-skeleton-action" /><i className="boot-skeleton-action" /></div><div className="boot-skeleton-logo" dir="ltr"><img src="/icons/icon-192.png" width="44" height="44" alt="" decoding="async" /><div><b>English Passport</b><span>در حال آماده‌سازی…</span></div></div></div>
            <div className="boot-skeleton-greeting"><span className="boot-skeleton-line boot-skeleton-short" /><span className="boot-skeleton-line boot-skeleton-title" /></div>
            <div className="boot-skeleton-stats"><span /><span /></div>
            <div className="boot-skeleton-card boot-skeleton-course"><span className="boot-skeleton-line boot-skeleton-medium" /><span className="boot-skeleton-line boot-skeleton-wide" /><span className="boot-skeleton-line boot-skeleton-wide" /><span className="boot-skeleton-block" /></div>
            <div className="boot-skeleton-card"><span className="boot-skeleton-line boot-skeleton-medium" /><span className="boot-skeleton-line boot-skeleton-wide" /><span className="boot-skeleton-line boot-skeleton-wide" /></div>
            <div className="boot-skeleton-card boot-skeleton-card-small"><span className="boot-skeleton-line boot-skeleton-medium" /><span className="boot-skeleton-line boot-skeleton-wide" /></div>
            <div className="boot-skeleton-nav"><i /><i /><i /><i /><i /></div>
          </div>
        </div>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => {
    const skeleton = document.getElementById("app-boot-skeleton");
    if (!skeleton) return;
    skeleton.classList.add("is-ready");
    const timeout = window.setTimeout(() => skeleton.remove(), 280);
    return () => window.clearTimeout(timeout);
  }, []);
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !/^https?:$/.test(location.protocol)) return;
    // Offline caching only on the published site. In development, the editor preview
    // (iframe / id-preview hosts) a cached worker would serve stale code, so remove it there.
    // A published project may still be hosted on lovableproject.com. Do not infer
    // "preview" from that domain: it silently prevented production installs from
    // ever receiving offline support. Only disable inside an embedded preview or
    // on the dedicated id-preview host.
    const isPreview = import.meta.env.DEV || window.self !== window.top || /(^|\.)id-preview--/.test(location.hostname);
    if (isPreview) {
      void navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((reg) => void reg.unregister())).catch(() => undefined);
      return;
    }
    // Absolute path: a relative "sw.js" resolved to /sessions/sw.js on nested pages and failed.
    void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => registration.update().catch(() => undefined))
      .catch((error) => console.error("English Passport service worker registration failed", error));
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <BackupRuntime />
      <ClientOnly><QuickAddButton /><Toaster position="top-center" dir="rtl" richColors closeButton /></ClientOnly>
    </QueryClientProvider>
  );
}
