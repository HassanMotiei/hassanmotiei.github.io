/** English text-to-speech helpers shared by every page (classic app: TTSEngine). */
const enabled = true;
export const speechSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

function pickVoice(lang: string) {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((voice) => voice.lang === lang && /natural|google|samantha|aria|jenny/i.test(voice.name))
    || voices.find((voice) => voice.lang === lang) || voices.find((voice) => voice.lang.startsWith(lang.slice(0, 2)));
}
export function stopSpeech() { if (speechSupported()) window.speechSynthesis.cancel(); }
export function speak(text: string, lang = "en-US", rate = 0.92) {
  if (!enabled || !speechSupported() || !text.trim()) return;
  const utterance = new SpeechSynthesisUtterance(text.replace(/\s+/g, " ").trim());
  utterance.lang = lang; utterance.rate = rate;
  const voice = pickVoice(lang); if (voice) utterance.voice = voice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}
export const speakEnglish = (text: string) => speak(text, "en-US");
