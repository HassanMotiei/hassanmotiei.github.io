// Real English Passport content extracted from public/english-passport.html (SESSIONS, DICT,
// CATEGORY_GRAMMAR, SESSION_CATEGORY_GRAMMAR, SESSION_OVERVIEW, FINAL_REVIEW).
import dictionaryJson from "@/data/dictionary.json";
import finalReviewJson from "@/data/final-review.json";
import quizJson from "@/data/quiz.json";
import sessionsJson from "@/data/sessions.json";

export type LessonItem = { en: string; fa: string; reply?: string; note?: string };
export type LessonSection = { name: string; grammar: string; items: LessonItem[] };
export type DictionaryEntry = { word: string; meaning: string; pron: string; syn: string; ant: string; example: string; lessonId: number | null };
export type Lesson = {
  id: number; legacyId: number; title: string; topic: string; subtitleFa: string;
  proverbEn: string; proverbFa: string; overview: string; sections: LessonSection[];
  summary: string; vocabulary: Array<{ word: string; meaning: string; example: string }>;
};
/** Generated from real legacy session sentences (not placeholder content). */
export type QuizQuestion = { id: string; lessonId: number; generated: true; source: string; question: string; options: string[]; answer: number; note: string };

export const dictionaryEntries: DictionaryEntry[] = (dictionaryJson as Array<Partial<DictionaryEntry> & { word: string }>).map((e) => ({
  word: e.word, meaning: e.meaning ?? "", pron: e.pron ?? "", syn: e.syn ?? "", ant: e.ant ?? "", example: e.example ?? "", lessonId: e.lessonId ?? null,
}));
const byWord = new Map(dictionaryEntries.map((entry) => [entry.word, entry]));

type RawSession = Omit<Lesson, "summary" | "vocabulary"> & { words: string[] };
export const lessons: Lesson[] = (sessionsJson as RawSession[]).map(({ words, ...session }) => ({
  ...session,
  summary: session.subtitleFa,
  vocabulary: words.flatMap((word) => {
    const entry = byWord.get(word);
    if (!entry) return [];
    const example = session.sections.flatMap((s) => s.items).find((i) => i.en.toLowerCase().includes(word))?.en ?? "";
    return [{ word, meaning: entry.meaning, example }];
  }),
}));

export const finalReview = finalReviewJson as Omit<Lesson, "id" | "legacyId" | "summary" | "vocabulary">;
export const quizQuestions = quizJson as QuizQuestion[];
export const TOTAL_LESSONS = lessons.length;

export const seedGrammar = lessons
  .filter((lesson) => lesson.overview)
  .map((lesson) => ({ id: `g-session-${lesson.legacyId}`, title: `${lesson.title} — ${lesson.topic}`, category: "گرامر جلسات", content: lesson.overview }));
