# English Passport — review and fix report (2026-11-02)

Base: `English_Passport_App.zip` → `English_Passport_V3_Integrated` (the user's latest version). Older versions were not used as a base.

## How the new version was brought in
- Every file in the zip was copied in. All pages, tools, data, `public/classic/index.html`, `migration-reference/` and the user's reports were kept.
- Kept from the existing project: the cloud connection files, `.env`, `package.json` dependency list (the zip's extra dev tools `drizzle`, `nitro` and `postgres` are unused and were not installed). The zip's new scripts (`validate:content`, `audit:legacy`, `test:review-performance`, `typecheck`) were added to `package.json`.
- `public/backup.json` (a personal backup that anyone could download from the site) was taken off the site. A copy was saved to Files as `english-passport-site-backup.json`. Your version already excludes it via `.gitignore`.

## Bugs found and fixed
| # | Problem | Impact | Fix |
|---|---------|--------|-----|
| 1 | `splitMarkdownTableRow` was used but never defined (`feature-pages.tsx`) | Clicking "open in subtitle tool" on a subtitle note crashed | Added the helper (handles escaped `\|`) |
| 2 | `dedupeNoteItems` used in `routes/index.tsx` without importing it | Creating a new library from the home page crashed | Added the import |
| 3 | Service worker registered with a relative path `sw.js` | Console error on every nested page (`/sessions/1`, `/plan/3`, …) | Absolute `/sw.js` path |
| 4 | Service worker cached every file (including app code) forever and saved every page under `/` | Preview/published site could show old code after updates; offline you could get the wrong page | Caches only built `/assets/*`, icons, and each page under its own address; turned off in preview/dev, where old workers are removed |
| 5 | FSRS stats panel on Review read saved data during server render | Display glitch (hydration error) after restoring a backup | Panel renders in the browser only |
| 6 | Reverse translation read saved position/direction/known cards during first render | Same glitch whenever a saved position existed | Loaded after the page opens; saving waits until loading finishes, so the saved position is never overwritten |
| 7 | Plan day page listed Leitner folders during first render | Same glitch on plan day pages | Folder list loaded after the page opens |
| 8 | Search box: extra spacing passed to it removed the icon padding | Search icon overlapped the text (Notes, Grammar, …) | Spacing now goes on the wrapper |
| 9 | Note toolbar (sub-item, study, up/down, delete) did not wrap | Delete button cut off the screen on phones | Toolbar wraps |
| 10 | "Import JSON" buttons in Notes/Grammar styled differently from other buttons | Inconsistent look | Same height, radius and style as other buttons |
| 11 | Strict type errors (index-signature access, optional fields) in `feature-pages.tsx`, `markdown-preview.tsx`, `backup.ts`, `routes/index.tsx` | Typecheck failed | Fixed without changing behaviour |
| 12 | Small lint issues (`let` that should be `const`) | None at runtime | Fixed |

Nothing was removed or disabled.

## Actually tested (in a real browser, this session)
- Opened all 19 pages (`/`, `/sessions`, `/sessions/1`, `/sessions/46`, `/dictionary`, `/review`, `/quiz`, `/grammar`, `/notes`, `/subtitles`, `/library`, `/tools`, `/leitner`, `/plan`, `/plan/1`, `/plan/432`, `/final-review`, `/reverse-translation`, `/search`) on a phone (390×844) and desktop (1280×1800): **no errors** after the fixes, no sideways scrolling.
- Restored a real full backup (≈1.9 MB, 22 storage keys) from Tools → confirmation shown → data restored.
- Mixed scenario after the restore: Review (20 old cards due; schedule kept) → revealed a card and rated it → the rating was saved → opened another lesson → refreshed → data identical after refresh → visited Home, Notes, Grammar, Leitner, Plan, Final review, Search: no errors. Each page opened in ≈1.4 s on the local server.
- Reverse translation: saved position and direction survive a refresh.
- Typecheck: no errors. Build: OK.
- `validate-content`: 432 days, 11 stages, 46 sessions, 1,498 words, 276 quiz questions — passed.
- `test-review-performance`: passed (6,215 records, one state read).
- `audit-legacy-parity`: 45/46. The one "failure" is that `.env` exists — this project needs it for its cloud connection. It holds only public keys and is excluded from the download.

## Only checked by reading code (not clicked through)
- Grammar/Notes drag-and-drop, ASCII tree import, Markdown preview/study navigation.
- Subtitle file import/alignment/CSV export, Leitner add/edit/rate, GitHub backup sync (needs your token), voice recording on plan days.
- Offline mode on the published site (it is intentionally off in the preview).
- Real Android/iOS browsers (tested in desktop Chromium at phone size).

## Could not fix / notes
- `teacher-analysis.ts` starts with `@ts-nocheck` (type checking off for that file). Turning it on means rewriting that file; left as is to avoid breaking it.
- The long single-line JSX in the page files was not reformatted, so your own diffs stay readable.
