/**
 * Pause arithmetic for Shadowing (pure; no React, no alias imports). All durations are real seconds; cue times are audio seconds,
 * so gaps that exist inside the audio are divided by the playback rate before they are compared with a wanted pause.
 * "No double pauses": silence that is already part of the audio (a gap between two timed sentences, leading/trailing silence) is
 * counted against the wanted pause, and the player skips that gap when it jumps to the next sentence.
 */
import type { AutoPauseMode, PauseSettings } from "./shadowing-settings";

export type PauseCue = { start: number; end: number; text: string; paragraphEnd?: boolean };

const rateOf = (rate: number) => Math.max(0.1, rate || 1);

/** Audio times (seconds) at which a phrase of the sentence ends, excluding the sentence end. Phrases end at , ; : (and Persian/dash equivalents). */
export function phraseBoundaries(cue: PauseCue): number[] {
  if (!(cue.end > cue.start)) return [];
  const phrases = cue.text.split(/(?<=[,;:،؛—–])\s+/).map((part) => part.trim()).filter(Boolean);
  if (phrases.length < 2) return [];
  const weights = phrases.map((phrase) => phrase.length + 1);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const out: number[] = [];
  let acc = 0;
  for (let index = 0; index < phrases.length - 1; index++) { acc += weights[index]!; out.push(cue.start + (acc / total) * (cue.end - cue.start)); }
  return out;
}

/** Real seconds to wait after `cue` before the next sentence. */
export function pauseAfterCue(args: { mode: AutoPauseMode; pauses: PauseSettings; cue: PauseCue; next?: PauseCue; paragraphEnd: boolean; rate: number }): number {
  const { mode, pauses, cue, next, paragraphEnd } = args;
  const rate = rateOf(args.rate);
  if (mode === "off") return 0;
  if (mode === "sentence") return Math.max(0, cue.end - cue.start) / rate; // earlier behaviour: as long as the sentence itself
  const wanted = paragraphEnd ? pauses.paragraph : pauses.sentence;
  const alreadyInAudio = next && next.start > cue.end ? (next.start - cue.end) / rate : 0;
  return Math.max(0, wanted - alreadyInAudio);
}

/** Wait before the very first sentence when playback starts from the beginning (only in "configured" mode). */
export function pauseBeforeStart(args: { mode: AutoPauseMode; pauses: PauseSettings; first?: PauseCue; rate: number }): number {
  if (args.mode !== "configured") return 0;
  const leading = args.first && args.first.start > 0 ? args.first.start / rateOf(args.rate) : 0;
  return Math.max(0, args.pauses.beforeStart - leading);
}

/** Wait after the last sentence ends (used before a "repeat whole file" restart; only in "configured" mode). */
export function pauseAfterEnd(args: { mode: AutoPauseMode; pauses: PauseSettings; last?: PauseCue; duration: number; rate: number }): number {
  if (args.mode !== "configured") return 0;
  const trailing = args.last && args.last.end > 0 && args.duration > args.last.end ? (args.duration - args.last.end) / rateOf(args.rate) : 0;
  return Math.max(0, args.pauses.afterEnd - trailing);
}

/** Pause length for a phrase boundary (only "configured" mode pauses inside sentences). */
export const pauseAtPhrase = (mode: AutoPauseMode, pauses: PauseSettings) => mode === "configured" ? Math.max(0, pauses.phrase) : 0;

/** Index of the phrase boundary that was just crossed at `time` (within `window` seconds), or -1. */
export function crossedPhraseBoundary(boundaries: number[], time: number, window = 0.35): number {
  for (let index = 0; index < boundaries.length; index++) { const at = boundaries[index]!; if (time >= at - 0.05 && time < at + window) return index; }
  return -1;
}

/** Copies the paragraph flags of the transcript sentences onto cues (imported SRT cues have none), when both lists line up one to one. */
export function withParagraphFlags<T extends { start: number; end: number; text: string; paragraphEnd?: boolean }>(cues: T[], items: Array<{ paragraphEnd: boolean }>): T[] {
  if (!cues.length || cues.length !== items.length || cues.every((cue) => typeof cue.paragraphEnd === "boolean")) return cues;
  return cues.map((cue, index) => ({ ...cue, paragraphEnd: items[index]!.paragraphEnd }));
}

/** Start of the sentence being spoken at `time` (or the last one that started), for "restart sentence". Returns null without timing. */
export function sentenceStartAt(cues: PauseCue[], time: number): number | null {
  if (!cues.length || !(cues[cues.length - 1]!.end > 0)) return null;
  let found = -1;
  for (let index = 0; index < cues.length; index++) { if (cues[index]!.start <= time + 0.01) found = index; else break; }
  return found < 0 ? cues[0]!.start : cues[found]!.start;
}
