# Bringing the new full version (index.html) into the modern app

The new file is much bigger than the version we had (2.6 MB vs 2.0 MB). I compared both line by line. The course content (46 sessions, 1,498-word dictionary) is the same, but there are many new tools. Everything below will be built into the new app, in its existing look. The classic version stays only as a backup on the Tools page.

## What will be added

**Phase 1 — Study plan and daily progress**
- A 432-day study plan with 11 stages (from "Assessment and consolidation" up to "C1 mastery") and 17 checkpoints, each with its own focus.
- A full page for each day: today's content, tasks you can tick off, a daily note, and the day's status (done / skipped / catch-up).
- Daily scores for Listening, Speaking, Naturalness and IELTS, with a progress chart and the average of all four.
- A Pomodoro timer: 25-minute focus, 5-minute short break, 20-minute long break.
- A copyable "AI conversation coach" prompt and speaking prompts for each day.

**Phase 2 — Sessions and cards**
- Inside each session: a lesson switcher, quick category switching, jumping to any card, and remembering where you stopped reading.
- Editing any part of a card or a whole session. Your edits are saved separately from the original text.
- Reverse translation for all 46 lessons (see the Persian, say the English), with a clearly different front and back.
- Spoken pronunciation for words and sentences, plus keyboard shortcuts.
- A "Final Review" page with mastery progress.

**Phase 3 — Review and Leitner**
- Spaced review with Again / Hard / Good / Easy, plus "Hard cards" and "Mistakes" lists.
- Quick-add to the Leitner box: tap to add to the last folder, press and hold to pick a folder, add one word from the back of a card, or add a whole section.
- Daily Leitner target and a review count on the dashboard.

**Phase 4 — Library and tools**
- Grammar library with folders inside folders: add sub-topics, move items up/down, go back one level.
- Personal note libraries with folders inside folders (English notes, BIM, and custom sections). You can add, edit, hide or reorder sections.
- Subtitles: load subtitle files (with Persian detection and error messages), saved tables, copy English/Persian/whole table, CSV export.
- One search box that looks through every part of the app.
- Light / dark / system display mode.
- Data health check (storage size, broken data) and a backup reminder with the last backup date.
- Dashboard: reorder and hide cards, grid or list view.

## Data safety
- All data you saved in the classic version (progress, the 432-day plan, Leitner cards, notes, grammar, subtitles, your edits) is read once and added in. Nothing is overwritten.
- Backups will include all of the above.

## Technical details
- Extract PHASES, CHECKPOINTS, METRICS, SPEAKING_PROMPTS, COACH_PROMPT, POMODORO_DURATIONS and the per-day content into `src/data/*.json` using a vm script, the same way as before.
- New routes: /plan, /plan/$day, /final-review, /reverse, /mistakes. Existing routes stay as they are.
- Store v3 with a migration from v2. importLegacy is extended to read the classic keys once: englishPassportProgress.v1, englishPassportFullSessionEdits_v1, the Leitner keys, NOTE_LIBRARY_CONFIG keys, englishPassportWorkspaceSections/Dashboard, the grammar DB, and the subtitle keys.
- Pronunciation uses the browser's built-in speechSynthesis, inside event handlers only.
- Replace public/english-passport.html with the new file.
- Check each phase in the browser, and add small tests for the plan's day/stage rules and the Leitner intervals.
- This is several rounds of work. Each phase ends with a working build.
