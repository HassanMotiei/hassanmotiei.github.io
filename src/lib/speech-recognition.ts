/** Thin wrapper over the browser's speech recognition (Chrome/Edge/Android: webkitSpeechRecognition; needs internet and the mic permission). */
type RecognitionResult = { isFinal: boolean; length: number; [index: number]: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: { length: number; [index: number]: RecognitionResult } };
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null; onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
type RecognitionCtor = new () => Recognition;

const ctor = (): RecognitionCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
export const recognitionSupported = () => ctor() !== null;

export const recognitionErrorMessage = (code: string): string => ({
  "not-allowed": "اجازه دسترسی به میکروفون داده نشد. در تنظیمات مرورگر (قفل کنار آدرس) میکروفون را مجاز کن.",
  "service-not-allowed": "مرورگر اجازه استفاده از تشخیص گفتار را نداد.",
  "network": "سرویس تشخیص گفتار در دسترس نیست. این قابلیت به اینترنت و سرویس گوگل نیاز دارد (ممکن است بدون VPN کار نکند).",
  "no-speech": "صدایی شنیده نشد؛ نزدیک‌تر به میکروفون و کمی بلندتر بگو.",
  "audio-capture": "میکروفونی پیدا نشد.",
  "language-not-supported": "زبان انگلیسی روی این دستگاه برای تشخیص گفتار پشتیبانی نمی‌شود.",
} as Record<string, string>)[code] ?? "تشخیص گفتار انجام نشد؛ دوباره امتحان کن.";

export type Recognizer = { start: () => void; stop: () => void; abort: () => void };
/** One utterance per start(): interim text while speaking, then the final alternatives (best first). */
export function createRecognizer(handlers: { onInterim?: (text: string) => void; onFinal: (alternatives: string[]) => void; onError: (code: string) => void; onEnd: () => void }, lang = "en-US"): Recognizer | null {
  const Ctor = ctor();
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = lang; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 4;
  let delivered = false;
  rec.onresult = (event) => {
    const result = event.results[event.results.length - 1];
    if (!result) return;
    if (!result.isFinal) { handlers.onInterim?.(result[0]?.transcript ?? ""); return; }
    delivered = true;
    handlers.onFinal(Array.from({ length: result.length }, (_, i) => result[i]!.transcript).filter(Boolean));
  };
  rec.onerror = (event) => { if (event.error !== "aborted") handlers.onError(event.error); };
  rec.onend = () => { delivered = false; handlers.onEnd(); };
  return { start: () => { delivered = false; try { rec.start(); } catch { handlers.onError("aborted"); } }, stop: () => rec.stop(), abort: () => rec.abort() };
}
