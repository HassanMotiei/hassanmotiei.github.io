# Weekly dashboard enhancement — 2026-11-13

## Scope

Enhanced the existing **کارت هفتگی · Week Card** on the 720-day roadmap page. No second dashboard, route, storage key, or duplicate tracking system was introduced.

## What changed

- Replaced the completion-only weekly card with a seven-day review of recent activity.
- Added weekly totals for active days, completed days, Pomodoro focus sessions and their estimated focus minutes (25 minutes per recorded focus round), and average daily assessment score.
- Added totals for checked daily tasks and saved end-of-day reflections.
- Added a compact day-by-day breakdown with task completion, focus sessions, assessment average, and reflection status.
- Added shortcuts from each scheduled day to its existing day page.
- Kept the existing 14-day completion pace and estimated program finish date, while excluding invalid/future completion timestamps from the pace calculation.

## Data and preservation

All values are derived from existing `PlanState` fields: `doneAt`, `completed`, `tasks`, `metrics`, `journal.pomodoro`, `tools.dayReflection`, and the configured program start date. No schema migration or new persistence key was added. Existing checklists, metrics, Pomodoro logs, reflections, notes, and backup behavior remain in their existing stores.

## Validation

- `node scripts/validate-content.mjs` — passed (720 roadmap days, 24 phases, 46 sessions, 1,498 dictionary entries, 276 quiz questions, legacy full-backup schema).
- `node scripts/test-mobile-shell.mjs` — passed (7 assertions).
- `node scripts/test-session-numbering.mjs` — passed (12 assertions).
- `node --experimental-strip-types scripts/test-plan-store-normalization.mjs` — passed (4/4).
- `node --experimental-strip-types scripts/test-plan-store-persistence.mjs` — passed (3/3).
- `node --experimental-strip-types scripts/test-day-notes-backup.mjs` — passed (4/4).
- Full TypeScript check and production build were not run because dependencies (`node_modules`) are not installed in this workspace.
