export type PlanDayNote = {
  noteId: string;
  dayId: string;
  day: number;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  /** Marks a one-time migration from the old single-note-per-day field. */
  legacySource?: "notes" | "journal" | "both" | "legacy";
};

/** Stable internal identity for a roadmap day; independent of its displayed label. */
export const planDayId = (day: number) => `english-passport-roadmap-day-${String(day).padStart(3, "0")}`;

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const validTimestamp = (value: unknown): value is string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

/** Normalize new notes and migrate classic single-note fields without losing their text. */
export function normalizeDayNotes(
  rawDayNotes: unknown,
  rawLegacyNotes: unknown,
  rawLegacyJournal: unknown,
  rawUpdatedAt: unknown,
  totalDays: number,
): PlanDayNote[] {
  const legacyNotes = record(rawLegacyNotes);
  const legacyJournal = record(rawLegacyJournal);
  const updatedAt = validTimestamp(rawUpdatedAt) ? rawUpdatedAt : new Date(0).toISOString();
  const result: PlanDayNote[] = [];
  const seenIds = new Set<string>();

  for (const value of Array.isArray(rawDayNotes) ? rawDayNotes : []) {
    const note = record(value);
    const day = Number(note["day"]);
    const noteId = typeof note["noteId"] === "string" && note["noteId"].trim()
      ? note["noteId"].trim()
      : typeof note["id"] === "string" && note["id"].trim() ? note["id"].trim() : "";
    if (!noteId || !Number.isInteger(day) || day < 1 || day > totalDays || seenIds.has(noteId)) continue;
    const createdAt = validTimestamp(note["createdAt"]) ? note["createdAt"] : updatedAt;
    const noteUpdatedAt = validTimestamp(note["updatedAt"]) ? note["updatedAt"] : createdAt;
    result.push({
      noteId,
      dayId: planDayId(day),
      day,
      title: typeof note["title"] === "string" && note["title"].trim() ? note["title"].trim() : "یادداشت بدون عنوان",
      content: typeof note["content"] === "string" ? note["content"] : typeof note["text"] === "string" ? note["text"] : "",
      createdAt,
      updatedAt: noteUpdatedAt,
      ...(["notes", "journal", "both", "legacy"].includes(String(note["legacySource"])) ? { legacySource: note["legacySource"] as NonNullable<PlanDayNote["legacySource"]> } : {}),
    });
    seenIds.add(noteId);
  }

  // Import any legacy note/journal entries not already represented by their
  // deterministic migration IDs. This also makes a legacy roadmap-only backup
  // merge safely with an installation that already contains modern day notes.
  for (let day = 1; day <= totalDays; day += 1) {
    const dayId = planDayId(day);
    const noteValue = typeof legacyNotes[String(day)] === "string" ? legacyNotes[String(day)] as string : "";
    const journalValue = typeof legacyJournal[String(day)] === "string" ? legacyJournal[String(day)] as string : "";
    const legacyEntries = noteValue.trim() && journalValue.trim() && noteValue === journalValue
      ? [{ id: `legacy-day-note-${day}`, content: noteValue, source: "both" as const }]
      : [
          ...(noteValue.trim() ? [{ id: `legacy-day-note-${day}`, content: noteValue, source: "notes" as const }] : []),
          ...(journalValue.trim() ? [{ id: `legacy-day-journal-note-${day}`, content: journalValue, source: "journal" as const }] : []),
        ];
    for (const entry of legacyEntries) {
      if (seenIds.has(entry.id)) continue;
      result.push({ noteId: entry.id, dayId, day, title: "یادداشت قبلی", content: entry.content, createdAt: updatedAt, updatedAt, legacySource: entry.source });
      seenIds.add(entry.id);
    }
  }
  return result;
}

/** Add or replace one note by its stable note ID; unrelated notes remain unchanged. */
export function upsertPlanDayNote(notes: PlanDayNote[], next: PlanDayNote): PlanDayNote[] {
  const index = notes.findIndex((note) => note.noteId === next.noteId);
  if (index < 0) return [...notes, next];
  return notes.map((note, position) => position === index ? next : note);
}

/** Delete only the requested note ID. */
export function removePlanDayNote(notes: PlanDayNote[], noteId: string): PlanDayNote[] {
  return notes.filter((note) => note.noteId !== noteId);
}
