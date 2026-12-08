# Markdown table horizontal-scroll correction — 2026-11-07

## Root cause found

The previous implementation had a CSS cascade conflict. The table was initially given a `460px` minimum width, but the later shared selector `.study-copy .grammar-study-table` set `min-width: 100%`. Because that later rule won, the table could shrink to the reading column's width. In that case the wrapper had `overflow-x: auto`, but there was no horizontal overflow to scroll. The earlier test only checked that the wrapper had overflow CSS; it did not assert that the table itself retained a minimum width greater than a typical phone viewport.

## Targeted correction

- Removed the conflicting Tailwind `min-w-[460px]` class from the table element so sizing is controlled in one shared stylesheet rule.
- Set the shared Markdown table to `width: max-content` and `min-width: max(100%, 32.5rem)` (520px). This makes the table at least as wide as its container and never narrower than 520px, while allowing naturally wider tables to keep their intrinsic width.
- Bounded individual header and data cells to `24rem` and retained `overflow-wrap:anywhere`, so long bilingual content can wrap inside cells rather than stretching the whole page indefinitely.
- Kept the scroll viewport width-bounded (`width:100%`, `min-width:0`, `max-width:100%`) with horizontal auto overflow, touch momentum scrolling, horizontal pan support, and contained overscroll.
- Kept the existing accessible, keyboard-focusable scroll region and LTR table column order. The same shared Markdown renderer is still used by full-day content, notes, lessons, and grammar previews.

## Regression tests

Passed:
- `node --experimental-strip-types scripts/test-markdown-preview.mjs` — 14/14 checks. Updated assertions now verify the table's actual minimum-width rule and ensure the old conflicting utility class is absent.
- Day-note tests — 9/9.
- Plan-store normalization — 4/4.
- Plan-store persistence — 3/3.
- Day-note backup/restore — 4/4.
- Speaking Studio — 9 checks.
- Dictation — 11 assertions.
- Review performance — passed (6,215 records).
- Session numbering — 12 assertions.
- Mobile shell — 7 assertions.
- Content validation — 720 roadmap days, 24 phases, 46 sessions, 1,498 dictionary entries, 276 quiz questions.

Not completed:
- Production build and TypeScript typecheck: dependencies are not installed in this workspace (`node_modules` is absent).
- Real rendered browser/touch test: headless Chromium did not complete in this execution environment. The CSS and renderer regression assertions passed, but physical-device horizontal swiping should still be confirmed after installing dependencies and running the app.

## Data safety

Only the shared Markdown table renderer, its shared CSS, and focused regression assertions were changed. No storage keys, IndexedDB/localStorage schemas, backups, notes, progress, roadmap content, settings, or user data were changed.
