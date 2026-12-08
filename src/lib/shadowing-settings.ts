/**
 * Shadowing / audio-player settings (pure: no React, no alias imports, storage is injectable, so Node can test it).
 * Three groups, deliberately separate:
 *  - generation: reference values for making the MP3 in TTSMaker by hand (the app cannot apply them to the site),
 *  - pauses: Shadowing pauses in seconds, used by the player logic,
 *  - player: playback behaviour (speed, repeat/restart sentence, auto pause, what the seek bar shows).
 * Stored as one versioned object in localStorage; missing/invalid fields silently fall back to the defaults and
 * nothing outside this key is ever touched.
 */
export const SHADOWING_SETTINGS_KEY = "epShadowingSettings";
export const SHADOWING_SETTINGS_VERSION = 1;

export type AutoPauseMode = "off" | "sentence" | "configured";
export type GenerationSettings = { language: string; baseSpeed: number; slowSpeed: number; naturalSpeed: number; challengeSpeed: number; pitch: number; volume: number; format: "mp3" | "wav"; sampleRate: number };
export type PauseSettings = { phrase: number; sentence: number; paragraph: number; beforeStart: number; afterEnd: number };
export type PlayerSettings = {
  defaultRate: number; keepRate: boolean; lastRate: number; rateStep: number;
  restartSentence: boolean; repeatSentence: boolean; autoPauseMode: AutoPauseMode;
  showCurrentTime: boolean; showTotalTime: boolean; showProgressBar: boolean;
};
export type ShadowingSettings = {
  version: number; generation: GenerationSettings; pauses: PauseSettings; player: PlayerSettings;
  /** Set once the values of the earlier per-text player settings (speed, pause mode) have been carried over. */
  legacySeeded: boolean;
};

export const GENERATION_DEFAULTS: GenerationSettings = { language: "en-US", baseSpeed: 0.95, slowSpeed: 0.85, naturalSpeed: 1, challengeSpeed: 1.05, pitch: 0, volume: 100, format: "mp3", sampleRate: 44100 };
export const PAUSE_DEFAULTS: PauseSettings = { phrase: 0.5, sentence: 1.5, paragraph: 3, beforeStart: 1, afterEnd: 2 };
export const PLAYER_DEFAULTS: PlayerSettings = {
  defaultRate: 0.95, keepRate: true, lastRate: 0.95, rateStep: 0.05, restartSentence: true, repeatSentence: true, autoPauseMode: "off",
  showCurrentTime: true, showTotalTime: true, showProgressBar: true,
};
export const DEFAULT_SETTINGS: ShadowingSettings = { version: SHADOWING_SETTINGS_VERSION, generation: GENERATION_DEFAULTS, pauses: PAUSE_DEFAULTS, player: PLAYER_DEFAULTS, legacySeeded: false };

/** Quick-pick speeds. 1.5× from the earlier player is kept; any value between MIN and MAX is reachable with the step buttons. */
export const PLAYER_RATES = [0.75, 0.85, 0.95, 1, 1.05, 1.1, 1.25, 1.5];
export const RATE_MIN = 0.5;
export const RATE_MAX = 2;
export const RATE_STEPS = [0.01, 0.05, 0.1, 0.25];
export const SAMPLE_RATES = [22050, 44100, 48000];
export const GENERATION_LANGUAGES = [{ id: "en-US", label: "English (US)" }, { id: "en-GB", label: "English (UK)" }, { id: "en-AU", label: "English (Australia)" }, { id: "en-CA", label: "English (Canada)" }, { id: "en-IN", label: "English (India)" }];

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const num = (value: unknown, fallback: number, min: number, max: number, digits = 2) => {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  const factor = 10 ** digits;
  return Math.round(Math.min(max, Math.max(min, n)) * factor) / factor;
};
const bool = (value: unknown, fallback: boolean) => typeof value === "boolean" ? value : fallback;

export const roundRate = (value: number) => num(value, PLAYER_DEFAULTS.defaultRate, RATE_MIN, RATE_MAX, 2);

/** Merges whatever was stored with the defaults. Never throws, never returns a value outside its allowed range. */
export function normalizeSettings(raw: unknown): ShadowingSettings {
  const root = isObject(raw) ? raw : {};
  const g = isObject(root.generation) ? root.generation : {};
  const p = isObject(root.pauses) ? root.pauses : {};
  const pl = isObject(root.player) ? root.player : {};
  const mode = pl.autoPauseMode === "sentence" || pl.autoPauseMode === "configured" || pl.autoPauseMode === "off" ? pl.autoPauseMode : PLAYER_DEFAULTS.autoPauseMode;
  const sampleRate = typeof g.sampleRate === "number" && SAMPLE_RATES.includes(g.sampleRate) ? g.sampleRate : GENERATION_DEFAULTS.sampleRate;
  return {
    version: SHADOWING_SETTINGS_VERSION,
    legacySeeded: root.legacySeeded === true,
    generation: {
      language: typeof g.language === "string" && g.language.trim() ? g.language.trim().slice(0, 20) : GENERATION_DEFAULTS.language,
      baseSpeed: num(g.baseSpeed, GENERATION_DEFAULTS.baseSpeed, RATE_MIN, RATE_MAX), slowSpeed: num(g.slowSpeed, GENERATION_DEFAULTS.slowSpeed, RATE_MIN, RATE_MAX),
      naturalSpeed: num(g.naturalSpeed, GENERATION_DEFAULTS.naturalSpeed, RATE_MIN, RATE_MAX), challengeSpeed: num(g.challengeSpeed, GENERATION_DEFAULTS.challengeSpeed, RATE_MIN, RATE_MAX),
      pitch: num(g.pitch, GENERATION_DEFAULTS.pitch, -12, 12, 1), volume: num(g.volume, GENERATION_DEFAULTS.volume, 0, 100, 0),
      format: g.format === "wav" ? "wav" : "mp3", sampleRate,
    },
    pauses: {
      phrase: num(p.phrase, PAUSE_DEFAULTS.phrase, 0, 60, 1), sentence: num(p.sentence, PAUSE_DEFAULTS.sentence, 0, 60, 1), paragraph: num(p.paragraph, PAUSE_DEFAULTS.paragraph, 0, 60, 1),
      beforeStart: num(p.beforeStart, PAUSE_DEFAULTS.beforeStart, 0, 60, 1), afterEnd: num(p.afterEnd, PAUSE_DEFAULTS.afterEnd, 0, 60, 1),
    },
    player: {
      defaultRate: num(pl.defaultRate, PLAYER_DEFAULTS.defaultRate, RATE_MIN, RATE_MAX), keepRate: bool(pl.keepRate, PLAYER_DEFAULTS.keepRate),
      lastRate: num(pl.lastRate, PLAYER_DEFAULTS.lastRate, RATE_MIN, RATE_MAX), rateStep: num(pl.rateStep, PLAYER_DEFAULTS.rateStep, 0.01, 0.25),
      restartSentence: bool(pl.restartSentence, PLAYER_DEFAULTS.restartSentence), repeatSentence: bool(pl.repeatSentence, PLAYER_DEFAULTS.repeatSentence), autoPauseMode: mode,
      showCurrentTime: bool(pl.showCurrentTime, PLAYER_DEFAULTS.showCurrentTime), showTotalTime: bool(pl.showTotalTime, PLAYER_DEFAULTS.showTotalTime), showProgressBar: bool(pl.showProgressBar, PLAYER_DEFAULTS.showProgressBar),
    },
  };
}

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem">;
const browserStorage = (): Storage | null => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };

export function loadSettings(storage: ReadStorage | null = browserStorage()): ShadowingSettings {
  try {
    const text = storage?.getItem(SHADOWING_SETTINGS_KEY);
    return normalizeSettings(text ? JSON.parse(text) : null);
  } catch { return normalizeSettings(null); }
}

export function saveSettings(settings: ShadowingSettings, storage: WriteStorage | null = browserStorage()): boolean {
  try { storage?.setItem(SHADOWING_SETTINGS_KEY, JSON.stringify(normalizeSettings(settings))); return !!storage; } catch { return false; }
}

/** Speed the player starts with: the last chosen one when "keep my speed" is on, otherwise the default. */
export const initialRate = (settings: ShadowingSettings) => settings.player.keepRate ? settings.player.lastRate : settings.player.defaultRate;

/**
 * One-time carry-over of the earlier per-text player settings (speed and sentence-pause mode/seconds), so nobody loses what they
 * had chosen. Runs once (legacySeeded) and only fills values; it never overwrites anything chosen later.
 */
export function applyLegacyMeta(settings: ShadowingSettings, legacy: { rate?: unknown; sentencePauseMode?: unknown; sentencePauseSeconds?: unknown }): ShadowingSettings {
  if (settings.legacySeeded) return settings;
  const next = normalizeSettings(settings);
  if (typeof legacy.rate === "number" && legacy.rate >= RATE_MIN && legacy.rate <= RATE_MAX) next.player.lastRate = roundRate(legacy.rate);
  if (legacy.sentencePauseMode === "custom" && typeof legacy.sentencePauseSeconds === "number") { next.player.autoPauseMode = "configured"; next.pauses.sentence = num(legacy.sentencePauseSeconds, PAUSE_DEFAULTS.sentence, 0, 60, 1); }
  else if (legacy.sentencePauseMode === "sentence") next.player.autoPauseMode = "sentence";
  next.legacySeeded = true;
  return next;
}

/** Plain-text summary of the TTSMaker reference values (for the "copy" button next to the generation settings). */
export function generationSummary(g: GenerationSettings): string {
  const language = GENERATION_LANGUAGES.find((item) => item.id === g.language)?.label ?? g.language;
  return [
    `Language: ${language}`, `Speed for the audio file: ${g.naturalSpeed.toFixed(2)}x (natural) — generate the master file at this speed`,
    `Reference speeds: base ${g.baseSpeed.toFixed(2)}x · slow ${g.slowSpeed.toFixed(2)}x · natural ${g.naturalSpeed.toFixed(2)}x · challenge ${g.challengeSpeed.toFixed(2)}x`,
    `Pitch: ${g.pitch}`, `Volume: ${g.volume}%`, `Format: ${g.format.toUpperCase()}`, `Sample rate: ${(g.sampleRate / 1000).toFixed(1)} kHz`,
  ].join("\n");
}
