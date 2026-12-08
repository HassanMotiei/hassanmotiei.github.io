import { useEffect } from "react";
import { setSetting, useAppState } from "@/lib/app-state";

export type ThemeMode = "system" | "light" | "dark";
export const THEME_LABELS: Record<ThemeMode, string> = { system: "خودکار", light: "روشن", dark: "تیره" };
export type PaletteMode = "violet" | "ocean" | "forest" | "rose" | "amber";
export const PALETTE_OPTIONS: Array<{ id: PaletteMode; label: string; color: string }> = [
  { id: "violet", label: "بنفش", color: "#6254d9" },
  { id: "ocean", label: "اقیانوسی", color: "#147da3" },
  { id: "forest", label: "جنگلی", color: "#287b55" },
  { id: "rose", label: "رز", color: "#bd4767" },
  { id: "amber", label: "کهربایی", color: "#a96616" },
];
/** Browser/status-bar colours (= the --background tokens); keep in sync with styles.css and __root.tsx. */
export const THEME_COLORS = { light: "#e6f0fe", dark: "#020618" } as const;
export function applyTheme(mode: ThemeMode) {
  const dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  // A manual light/dark choice must also colour the browser bar; "system" goes back to the per-scheme values.
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    const natural = (meta.getAttribute("media") ?? "").includes("dark") ? THEME_COLORS.dark : THEME_COLORS.light;
    meta.setAttribute("content", mode === "system" ? natural : THEME_COLORS[dark ? "dark" : "light"]);
  });
}
export function useTheme() {
  const state = useAppState();
  const mode = (["system", "light", "dark"].includes(String(state.settings.theme)) ? state.settings.theme : "system") as ThemeMode;
  const palette = (PALETTE_OPTIONS.some((item) => item.id === state.settings.palette) ? state.settings.palette : "violet") as PaletteMode;
  useEffect(() => {
    applyTheme(mode);
    document.documentElement.dataset.palette = palette;
    document.documentElement.dataset.contrast = state.settings.contrast ? "high" : "normal";
    document.documentElement.dataset.density = state.settings.compact ? "compact" : "comfortable";
    document.documentElement.dataset.motion = state.settings.motion === false ? "reduced" : "full";
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme(mode);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [mode, palette, state.settings.contrast, state.settings.compact, state.settings.motion]);
  const cycle = () => setSetting("theme", mode === "system" ? "light" : mode === "light" ? "dark" : "system");
  const setPalette = (next: PaletteMode) => setSetting("palette", next);
  const setContrast = (enabled: boolean) => setSetting("contrast", enabled);
  const setCompact = (enabled: boolean) => setSetting("compact", enabled);
  const setMotion = (enabled: boolean) => setSetting("motion", enabled);
  return { mode, cycle, palette, setPalette, contrast: Boolean(state.settings.contrast), compact: Boolean(state.settings.compact), motion: state.settings.motion !== false, setContrast, setCompact, setMotion };
}
