import { Link, useRouterState } from "@tanstack/react-router";
import { BookOpen, BrainCircuit, CalendarDays, CircleUserRound, Home, Moon, Palette, Search, Sun, SunMoon } from "lucide-react";
import { BackupDotButton } from "@/components/backup-center";
import { PALETTE_OPTIONS, THEME_LABELS, type PaletteMode, useTheme } from "@/lib/theme";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

const navItems = [
  { to: "/", label: "خانه", icon: Home },
  { to: "/plan", label: "نقشه راه", icon: CalendarDays },
  { to: "/sessions", label: "جلسات", icon: BookOpen },
  { to: "/review", label: "مرور", icon: BrainCircuit },
  { to: "/tools", label: "بیشتر", icon: CircleUserRound },
] as const;

export function AppShell({ children, title, subtitle, actions }: { children: ReactNode; title?: string; subtitle?: string; actions?: ReactNode }) {
  const pathname = useRouterState({ select: (route) => route.location.pathname });
  const { mode, cycle, palette, setPalette, contrast, compact, motion, setContrast, setCompact, setMotion } = useTheme();
  const ThemeIcon = mode === "dark" ? Moon : mode === "light" ? Sun : SunMoon;
  return (
    <main className="aurora-shell min-h-dvh" dir="rtl">
      <div className="app-content relative mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 lg:px-8">
        <header className="app-topbar flex items-center justify-between gap-3 rounded-2xl px-3 py-2 sm:px-4">
          <Link to="/" className="group flex min-w-0 items-center rounded-xl transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-primary">
            <span className="min-w-0"><span className="block truncate font-display text-base font-extrabold">English Passport</span><span className="block text-xs text-muted-foreground">فضای کار یکپارچه یادگیری</span></span>
          </Link>
          <div className="flex shrink-0 gap-2"><BackupDotButton /><DropdownMenu><DropdownMenuTrigger asChild><Button variant="glass" size="icon" className="size-10 rounded-xl" aria-label="تنظیمات ظاهر" title="تنظیمات ظاهر"><Palette /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="min-w-52"><DropdownMenuLabel>رنگ برنامه</DropdownMenuLabel><DropdownMenuRadioGroup value={palette} onValueChange={(value) => setPalette(value as PaletteMode)}>{PALETTE_OPTIONS.map((option) => <DropdownMenuRadioItem key={option.id} value={option.id}><span aria-hidden="true" className="size-3 rounded-full ring-1 ring-black/10" style={{ backgroundColor: option.color }} />{option.label}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup><DropdownMenuSeparator /><DropdownMenuLabel>دسترس‌پذیری و چیدمان</DropdownMenuLabel><DropdownMenuCheckboxItem checked={contrast} onCheckedChange={setContrast}>کنتراست بالا</DropdownMenuCheckboxItem><DropdownMenuCheckboxItem checked={compact} onCheckedChange={setCompact}>چیدمان فشرده</DropdownMenuCheckboxItem><DropdownMenuCheckboxItem checked={!motion} onCheckedChange={(checked) => setMotion(!checked)}>کاهش حرکت</DropdownMenuCheckboxItem></DropdownMenuContent></DropdownMenu><Button variant="glass" size="icon" className="size-10 rounded-xl" aria-label={`حالت نمایش: ${THEME_LABELS[mode]}`} title={`حالت نمایش: ${THEME_LABELS[mode]}`} onClick={cycle}><ThemeIcon /></Button><Button variant="glass" size="icon" className="size-10 rounded-xl" asChild aria-label="جست‌وجو"><Link to="/search"><Search /></Link></Button></div>
        </header>
        {title ? <div className="page-heading mt-7 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div className="min-w-0"><h1 className="font-display text-2xl font-black sm:text-3xl">{title}</h1>{subtitle ? <p className="mt-1 text-sm leading-6 text-muted-foreground">{subtitle}</p> : null}</div>{actions}</div> : null}
        <div className={title ? "mt-5" : ""}>{children}</div>
      </div>
      <nav aria-label="بخش‌های اصلی" className="app-bottom-nav fixed inset-x-0 bottom-0 z-[90] border-t border-glass-border bg-glass-nav backdrop-blur-xl">
        <div className="mx-auto grid max-w-xl grid-cols-5 px-2 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-2">
          {navItems.map(({ to, label, icon: Icon }) => {
            const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
            return <Button key={to} variant={active ? "navActive" : "nav"} size="nav" asChild><Link to={to} aria-current={active ? "page" : undefined}><Icon /><span>{label}</span></Link></Button>;
          })}
        </div>
      </nav>
    </main>
  );
}

export function SearchField({ className, ...props }: React.ComponentProps<typeof Input>) {
  // className goes on the wrapper so callers adding spacing (mt-2) don't wipe the icon padding.
  return <div className={["relative", className].filter(Boolean).join(" ")}><Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="h-11 bg-glass pr-10" {...props} /></div>;
}

export function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="glass-panel px-5 py-10 text-center"><p className="font-bold">{title}</p><p className="mt-2 text-sm text-muted-foreground">{text}</p></div>;
}
