# English Passport — Legacy feature parity audit

Audit date: 2026-11-01 (deep review and follow-up implementation)
Reference: supplied `index.html` (2,606,420 bytes)
Archived reference: `migration-reference/legacy-english-passport.html`

## 1. Scope and source identity

The archived legacy HTML is byte-identical to the supplied `index.html` (SHA-256: `c856d1fddf50926ce368ecdeb27db2a28d56b51447603fa69c713c8f6c872d0a`). The legacy document contains 15 script elements, 139 HTML IDs, and 559 function declarations detected by static source scan. The extracted helper scripts are retained outside the app as audit references; the React app does not execute the old DOM scripts.

Parity is assessed by user-visible capability, data continuity, and workflow. Old DOM IDs, global JavaScript variables, CSS selectors, and exact pixel-level appearance are not promised to remain identical.

## 2. Feature parity matrix

| Legacy feature / helper | React implementation | Status |
|---|---|---|
| Core lessons, categories, flashcards, TTS, per-card editing, review rating | `study-mode.tsx`, `card-tools.ts`, `legacy-fsrs.ts` | Implemented in source |
| Reading-position persistence and jump-to-card | `study-mode.tsx`, `card-tools.ts` | Implemented in source |
| Full lesson editor and final-review editor | `feature-pages.tsx`, `course-store.ts` | Implemented; legacy full-session edits migrated |
| Grammar tree, nested folders, Markdown, import/export, study navigation | `feature-pages.tsx` | Implemented in source |
| Notes libraries, nested folders, Markdown, import/export, study navigation | `feature-pages.tsx` | Implemented in source |
| Subtitle parsing, alignment, grouping, editing, saved tables, export | `feature-pages.tsx`, `course-store.ts` | Implemented in source; browser/performance parity not verified |
| Dictionary and dictionary FSRS review | `feature-pages.tsx`, `legacy-fsrs.ts` | Implemented in source |
| Leitner folders, due review, quick-add, limits and intervals | `leitner-page.tsx`, `leitner-store.ts`, `study-mode.tsx` | Implemented in source |
| Dashboard customization | `routes/index.tsx` | Implemented in source |
| Reverse translation and saved position | `feature-pages.tsx`, `card-tools.ts` | Implemented in source |
| 720-day roadmap, 24 phases, daily tasks and measurable outputs | `src/data/plan.json`, `src/components/plan-pages.tsx`, `src/lib/plan-store.ts` | Replaced active roadmap; 720 consecutive dates validated |
| Schedule, streak, catch-up, daily checklist, daily journal | `plan-pages.tsx`, `plan.ts` | Implemented in source |
| Day search and status filter | `plan-pages.tsx` | Implemented in this follow-up |
| Progress trend chart with ideal pace comparison | `plan-pages.tsx` | Implemented in this follow-up |
| Periodic assessment points and four metric inputs | `plan-pages.tsx`, `data/plan.json` | Implemented in source |
| Daily content editor and copy-day-summary | `plan-pages.tsx` | JSON editor and summary copy implemented |
| Personal daily note Markdown preview | `markdown-preview.tsx`, `plan-pages.tsx` | Implemented in this follow-up |
| Pomodoro timer and result history | `plan-pages.tsx` | Timer existed; visible saved-log history added in this follow-up |
| Random Speaking prompt and copy prompt | `plan-pages.tsx` | Implemented in this follow-up |
| Week Card, notebook, CSV/copy, Speaking recorder | `plan-pages.tsx`, `audio-storage.ts` | Implemented in source; browser microphone test pending |
| Legacy roadmap-only backup (`app`, `exportVersion`, `state`) | `backup.ts` | Added; restores roadmap only and preserves other app data |
| Legacy raw roadmap-state backup | `backup.ts` | Added; restores roadmap only and preserves other app data |
| Legacy complete-workspace backup and `epPlan300` migration | `backup.ts`, `course-store.ts`, `plan.ts` | Implemented in source |
| PWA manifest, service worker and offline shell | `public/manifest.webmanifest`, `public/sw.js` | Source present; browser/offline test pending |

The legacy focus-mode toggle is intentionally not reintroduced because it was explicitly removed from the requested UI direction.

## 3. Follow-up changes in this audit

1. Added day-status filtering (`all`, `incomplete`, `complete`, `available`) and applied it to search results and phase grids.
2. Added the roadmap completion trend chart with cumulative completed-day and percentage modes, plus the ideal one-day-per-day reference line.
3. Connected Pomodoro result saving to the reactive plan store and displayed recent saved results; entries remain in full workspace backups.
4. Added random Speaking prompt selection and copy-to-clipboard controls.
5. Added a safe Markdown preview for each day's personal note.
6. Added copy-day-summary, including the goal, tasks, expected output and personal note.
7. Added support for both wrapped and raw legacy roadmap-only backups. These update only `englishPassportProgress.v1`; they do not clear unrelated course, dictionary, grammar, note, or Leitner data.
8. Added a schema-only legacy roadmap backup fixture and expanded the parity audit.

## 4. Automated checks completed

- `node scripts/audit-legacy-parity.mjs`: latest 2026-11-05 pass is 60/60 static parity checks; older historical passes below refer to earlier revisions.
- `node scripts/validate-content.mjs`: current 2026-11-05 validation covers 720 days, 24 phases, 720 consecutive dates, 46 sessions, 1,498 dictionary entries, 276 quiz questions, and legacy full-backup schema.
- `EP_LEGACY_BACKUP_FIXTURE=/mnt/data/English_Passport_Private_User_Backup.json node scripts/validate-content.mjs`: passed; 6,215 legacy FSRS card keys mapped.
- TypeScript transpile/parser check: 103 `.ts` / `.tsx` files, zero syntax/transpile diagnostics.
- Runtime test of the actual transpiled `restoreBackupText` implementation: wrapped legacy plan backup, raw legacy plan backup, preservation of unrelated localStorage data, and invalid-file rejection all passed.
- `node --check` checks for the service worker and audit/validation scripts passed in the prior audit; rerun before release if those files change.
- Full `npm ci`, `npm run typecheck`, and `npm run build` are not verified. Online installation timed out; offline installation stopped because a required registry package (`ajv`) was not cached.

## 5. Remaining limitations

- No live browser session was available for click-by-click regression testing of every button, keyboard handler, drag/drop gesture, confirmation dialog, or responsive state.
- Desktop Chrome and Android Chrome visual/behavioral tests remain outstanding.
- Microphone permission, MediaRecorder codec compatibility, IndexedDB audio persistence, PWA installation/update/offline behavior, and deployment routing require HTTPS browser tests.
- A full dependency-resolved TypeScript typecheck and production build remain outstanding because dependencies could not be installed in this environment.
- The React migration is feature-level, not pixel-level. The legacy HTML is retained only as a migration reference.

## 6. Safe release rule

Do not replace the live GitHub Pages site until dependencies install, `npm run typecheck` and `npm run build` pass in a network-enabled environment, and staging browser tests complete. Never commit personal backups, `.env`, tokens, or `public/backup.json` to a public repository.

## 7. Final user-requested consistency review (2026-11-01)

- Compared Reverse Translation against the classic `reverseLessonIds()` / `buildReverseCardRefs()` implementation. The class contains 46 numbered lessons with original IDs `1–10`, `12–20`, `22–30`, `32–40`, and `42–50` (the classic app explicitly skips 11, 21, 31, and 41), followed by a separate final-review deck. The React version now uses `legacyId` for labels, filters, and saved per-lesson positions, and includes all 298 final-review cards.
- Restored the classic note/grammar content markers in the shared preview: `>` rule callout, `< ` / `EXAMPLE:` example, `* ` note, `! ` important note, `ترجمه:` translation, and Markdown tables. The editor now displays a syntax hint.
- Added migration-time note deduplication scoped to library + folder path + item type/title. Exact duplicates with different imported IDs collapse; duplicate parents are canonicalized and child references remapped. Blank duplicate records cannot overwrite non-empty content. Distinct libraries, folders, or different non-empty note contents are preserved.
- Deduplicated custom library configs and dashboard shortcuts by their underlying library key. The Library page now directs users to a single Notes management area rather than rendering the same custom library a second time.
- Updated the static audit to 25 checks. The full dependency-resolved build and browser behavior remain unverified as stated in `QA-REPORT.md`.


## Text and subtitle rendering parity

The current app uses a single shared text renderer for Notes, Grammar and roadmap notes. The renderer covers the classic English Passport marker syntax, bidirectional text isolation, nested lists, tables (mobile row cards), inline Markdown, code blocks and links. Subtitle notes and the live subtitle tool use a dedicated three-column reading preview with fixed language directions, horizontal mobile scrolling, five-line summaries and independent expansion controls. See `LEGACY_TEXT_DISPLAY_RULES.md` for the extracted rule inventory.


## Grammar and notes follow-up (2026-11-01)

- Removed the `GrammarPage` reference to the Notes-only `selectedLibrary` variable that caused a runtime error in preview/study mode.
- Restored original study navigation scope (current siblings only) for Grammar and Notes.
- Restored direct child-content navigation in grammar study pages and folder views.
- Notes selection now opens its reading view by default; create-new still opens the editor.
- Markdown table alignment and horizontal-scroll behavior now match the original HTML table renderer.
- The classic grammar study visual surface is restored responsively.
- Automated static parity checks: 42/42 passed; TS/TSX syntax: 103 files, 0 syntax diagnostics. Full typecheck/build/browser/mobile tests remain pending dependency installation and device verification.


## Active 720-day roadmap review (2026-11-05)

- Replaced the active roadmap data with 720 daily records in 24 contiguous 30-day phases and 25 assessment checkpoints (baseline + 24 phase endings). The frozen `migration-reference/legacy-english-passport.html` and `public/classic/index.html` remain unchanged as migration references; the active React roadmap is the 720-day plan in `src/data/plan.json`.
- All 720 days include five actionable exercises, an expected output, a CEFR target label, an estimated study time, and a unique title. The 24 end-of-stage assessment days now use stage-specific, skill-appropriate listening, speaking and interaction tasks. A1 checkpoints were simplified to short concrete listening details and short role-plays; later checkpoints progressively move to argument, professional discussion, nuanced analysis and technical defense.
- The first 180 days prioritize Listening, Speaking, pronunciation and connected speech. IELTS appears only in optional late-stage practice, with non-IELTS alternatives. English for civil engineering and BIM is introduced progressively.
- Added 30 bilingual, non-duplicate Speaking prompts for each of three bands (90 total), a 100% daily time-share allocation, a guided fluency routine, level map, learning rules, and official learning-resource links.
- Preserved the established localStorage key `englishPassportProgress.v1`; progress, per-day notes, task states, journal, personal edits, metrics and saved resources are normalized to the new 720-day ceiling. Day-completion markers remain associated with their original day numbers, so users should export a full backup before replacing the live app because the learning content for those day numbers has changed.
- Added lightweight roadmap-state/data module separation so the dashboard does not pull the entire 720-day JSON into its initial import graph. Updated date display/search to follow the chosen program start date (including precedence of the explicit start-date field over a legacy day-1 edit), and incremented the service-worker shell cache version. A real undefined date-helper reference found during this review was added to static coverage and corrected.
- Current checks: content validator passed; 60/60 static parity checks passed; review-performance regression checks passed for 6,215 records; syntax transpilation passed for all changed TypeScript/TSX files.
- Full dependency-backed typecheck, ESLint, production build, desktop/mobile browser behavior, microphone/IndexedDB and PWA offline checks remain outstanding because dependencies could not be installed in this environment. No live deployment was performed.


## Private backup handling (2026-11-05)

- The uploaded project contained a 1.7 MB complete-workspace `backup.json` with a 25-entry localStorage snapshot. This is personal workspace data, not application source. It has been copied unchanged to the separately delivered `English_Passport_Private_User_Backup.json` and excluded from the source-project ZIP.
- Added `/backup.json` to `.gitignore` to prevent an accidental root-level add in a future commit. `.env` is also excluded; `.env.example` remains as a template.
- The app's built-in full backup/restore remains available in Tools. Do not place the separate personal backup in a public repository.
