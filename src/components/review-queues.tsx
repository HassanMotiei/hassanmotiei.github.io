import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { formatDueTime, getRecall, isDifficult, isFavorite, recordSeen, reviewStateKind, toggleFavorite, useAppState, type FullAppState } from "@/lib/app-state";
import { getAllReviewCards, getLegacySchedule, rateLegacyCard, type LegacyReviewCard } from "@/lib/legacy-fsrs";
import { speakEnglish } from "@/lib/speech";

export type QueueMode = "due" | "difficult" | "mistakes" | "favorites" | "new";
export const QUEUE_LABELS: Record<QueueMode, string> = { due: "سررسید", difficult: "سخت", mistakes: "اشتباه‌ها", favorites: "نشان‌شده", new: "جدید" };

const hasMistake = (s: FullAppState, key: string) => { const p = s.progress[key]; const r = getRecall(s, key); return (p?.incorrect || 0) > 0 || r.needsReview > 0; };
export function queueFor(mode: QueueMode, state: FullAppState, cards: LegacyReviewCard[]): LegacyReviewCard[] {
  const pick = (fn: (c: LegacyReviewCard) => boolean) => cards.filter(fn);
  switch (mode) {
    case "due": return pick((c) => ["learning-due", "review-due"].includes(reviewStateKind(state, c.key))).sort((a, b) => (a.review.due || 0) - (b.review.due || 0));
    case "difficult": return pick((c) => isDifficult(state, c.key));
    case "mistakes": return pick((c) => hasMistake(state, c.key));
    case "favorites": return pick((c) => isFavorite(state, c.key));
    case "new": return pick((c) => reviewStateKind(state, c.key) === "new");
  }
}

export function ReviewQueues({ initial = "due" }: { initial?: QueueMode }) {
  const state = useAppState();
  const [mode, setMode] = useState<QueueMode>(initial);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const cards = useMemo(() => getAllReviewCards(), [state]);
  const counts = useMemo(() => Object.fromEntries((Object.keys(QUEUE_LABELS) as QueueMode[]).map((m) => [m, queueFor(m, state, cards).length])) as Record<QueueMode, number>, [state, cards]);
  const queue = useMemo(() => queueFor(mode, state, cards), [mode, state, cards]);
  const card = queue[Math.min(index, Math.max(0, queue.length - 1))];
  const rate = (rating: "again" | "hard" | "good" | "easy") => { if (!card) return; recordSeen(card.key); rateLegacyCard(card, rating); setRevealed(false); if (mode !== "due" && index < queue.length - 1) setIndex(index + 1); };
  const schedule = card ? getLegacySchedule(card) : null;
  return <section className="glass-panel space-y-3 p-4">
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="صف‌های مرور">{(Object.keys(QUEUE_LABELS) as QueueMode[]).map((m) => <Button key={m} role="tab" aria-selected={mode === m} size="sm" variant={mode === m ? "default" : "glass"} onClick={() => { setMode(m); setIndex(0); setRevealed(false); }}>{QUEUE_LABELS[m]} <b>{counts[m]}</b></Button>)}</div>
    {!card ? <p className="py-8 text-center text-sm text-muted-foreground">در این صف کارتی نیست.</p> : <>
      <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{Math.min(index, queue.length - 1) + 1} / {queue.length}</span><span>{card.review.due ? formatDueTime(card.review.due) : "جدید"}</span></div>
      <button type="button" className="grid min-h-56 w-full place-items-center rounded-2xl bg-glass-strong p-6 text-center ring-1 ring-border" onClick={() => { setRevealed((v) => !v); if (!revealed) recordSeen(card.key); }}>
        <div><p dir="ltr" lang="en" className="font-display text-2xl font-black leading-[1.9]">{card.en}{card.reply ? ` — ${card.reply}` : ""}</p>{revealed ? <><p lang="fa" className="mt-4 text-xl font-extrabold leading-9">{card.fa}</p>{card.note ? <p className="mt-2 text-sm text-muted-foreground">{card.note}</p> : null}</> : <p className="mt-4 text-xs text-muted-foreground">برای نمایش پاسخ ضربه بزن</p>}</div></button>
      <div className="flex gap-2"><Button size="sm" variant="glass" onClick={() => speakEnglish(card.en)}>🔊 تلفظ</Button><Button size="sm" variant={isFavorite(state, card.key) ? "default" : "glass"} onClick={() => toggleFavorite(card.key)}>★ نشان</Button>{mode !== "due" ? <><Button size="sm" variant="soft" disabled={index === 0} onClick={() => { setIndex(index - 1); setRevealed(false); }}>قبلی</Button><Button size="sm" variant="soft" disabled={index >= queue.length - 1} onClick={() => { setIndex(index + 1); setRevealed(false); }}>بعدی</Button></> : null}</div>
      {revealed && schedule ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><Button variant="destructive" onClick={() => rate("again")}>دوباره <small className="block">{schedule.again}</small></Button><Button variant="soft" onClick={() => rate("hard")}>سخت <small className="block">{schedule.hard}</small></Button><Button onClick={() => rate("good")}>خوب <small className="block">{schedule.good}</small></Button><Button variant="success" onClick={() => rate("easy")}>آسان <small className="block">{schedule.easy}</small></Button></div> : null}
    </>}
  </section>;
}
