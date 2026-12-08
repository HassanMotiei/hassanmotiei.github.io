# QA Report — English Passport V3 Final Review

Date: 2026-11-01  
Base: user-provided `English_Passport_V3_Final.zip`  
Comparison source: `migration-reference/legacy-english-passport.html` included in the project.

## Changes made in this review

### 1. Duplicate workspace and note prevention
- Added deterministic note deduplication during state normalization and legacy migration.
- Duplicate detection is scoped to the same library and full folder path; identical duplicate records are collapsed even when imported records have different IDs.
- When one duplicate is blank and the other has content, the content is retained.
- Same-title notes in different libraries or different folders are preserved. Two notes with different non-empty content are also preserved.
- Duplicate IDs are normalized before path mapping; child nodes are redirected to the canonical parent.
- Custom library configurations are deduplicated by library key before seed folders are created.
- Dashboard shortcut cards are deduplicated by underlying `libraryId`, including the old BIM alias.
- The Library page no longer repeats every custom workspace as a second set of cards. It provides one entry point to manage personal libraries in Notes; dashboard cards remain shortcuts, not duplicate data stores.

### 2. Reverse Translation restored to the original course numbering
- Uses the original class session numbers (`legacyId`), not the compressed modern internal IDs.
- The 46 class sessions are shown in the original sequence: 1–10, 12–20, 22–30, 32–40, and 42–50.
- Added the full “مرور و تمرین نهایی” collection as a separate final filter after the lessons.
- The final-review cards are editable from Reverse Translation and save to `finalReviewEdit`.
- Reverse-position persistence now uses the original class session number, matching the legacy card-position format.

### 3. Original note and grammar formatting restored
The shared preview used by Grammar and Notes now recognizes:
- `#`, `##`, `###` headings
- `>` rule / learning callout
- `< ` and `EXAMPLE:` example blocks
- `* ` note and `! ` important note
- `ترجمه:` translation block
- Markdown tables (header + separator + rows)
- Ordered and unordered lists, block quotes, code blocks, inline bold/italic/code, links, and `<br>` line breaks
- Added an editor hint showing the supported markers.

## Verification performed

- `node scripts/validate-content.mjs`: passed — 432 roadmap days, 11 phases, 46 sessions, 1,498 dictionary entries, 276 quiz questions.
- `node scripts/audit-legacy-parity.mjs`: passed — 25/25 static checks, including the new deduplication, original session numbering, final-review inclusion, and note-format checks.
- TypeScript/TSX syntax transpile check: 103 files, 0 syntax diagnostics.
- Isolated deduplication test: duplicate BIM roots and duplicate child notes with different IDs collapsed; parent links remapped; a blank duplicate did not erase content; distinct libraries and different non-empty note content were preserved.
- Original archive comparison: the legacy reverse-translation implementation excludes sessions 11, 21, 31, and 41 and includes a separate final-review collection. The new data uses the corresponding original `legacyId` values.
- Source ZIP integrity: checked before editing; the output ZIP is checked again after packaging.

## Not verified

- Dependency installation did not complete in this environment. `npm ci` timed out.
- Global `tsc` could not run the project typecheck because the local `vite/client` type package was not installed.
- Therefore `npm run typecheck`, `npm run lint`, and `npm run build` are **not claimed as passed**.
- No browser end-to-end test, Android/mobile visual test, audio recording/IndexedDB test, PWA offline test, or live GitHub sync test was performed.

## Release gate

On a machine with network access, run:

```bash
npm ci
npm run typecheck
npm run lint
npm run build
```

Then test a backup restore in a separate browser profile first. Check that BIM, English, and subtitle libraries appear once, that their contents are not lost, and that reverse translation shows all 46 original session numbers plus final review. Keep personal backup files, `.env`, tokens, and private data out of public deployments.

## Follow-up audit — duplicate workspaces, mobile note rendering, and fresh restore

- Canonicalized built-in library aliases (`bim`, English, subtitles) before note migration and deduplication.
- Deduplicates note/folder trees by library + complete parent path + type + normalized title, not only record ID. Duplicate parent IDs are remapped to the retained folder. If duplicate records contain different text, both texts are preserved in one merged note with a visible separator.
- Infers duplicate custom library aliases from matching single-root folder names when old workspace configuration keys differ; custom workspace configs are also collapsed by normalized title.
- Grammar tree migration and JSON imports now deduplicate by full tree path and title while preserving conflicting text.
- Repeated note JSON imports, ASCII tree imports, duplicate default node names, and repeated subtitle-library saves are protected against duplicate creation.
- Home custom cards are shortcuts to the canonical library; the Library page is an index of learning tools; personal library content is managed in one place under Notes.
- Rebuilt the Markdown renderer to restore classic grammar/note syntax, nested lists, ordered-list numbering, escaped Markdown table separators, and mobile horizontal table scrolling. The same renderer is used by Grammar and Notes.
- Full backups now omit obsolete legacy note/grammar DB copies after migration and mark starter libraries initialized. Restore into a clean browser profile is supported; legacy DB copies inside older backups trigger one idempotent migration pass. Stale grammar IndexedDB is isolated during full restore. Invalid empty backups are rejected before localStorage is cleared. Course-only backups no longer erase roadmap/settings.
- Validation: content validator passed; 29/29 static parity checks passed; TypeScript/TSX syntax transpilation passed for 103 files; targeted runtime tests passed for note/grammar deduplication and backup restore scenarios.
- Not verified in this environment: full `tsc --noEmit`, ESLint, production build, real browser UI, Android viewport, microphone, and PWA offline behavior (project dependencies are not installed in this workspace).

## Legacy text-display parity pass (2026-11-01)

- Extracted text-direction, grammar/note marker, typography, responsive table and subtitle-cell display rules from `migration-reference/legacy-english-passport.html` (the supplied `index.html` source).
- Consolidated Grammar and Notes on the same shared `MarkdownPreview` implementation; roadmap day notes already use this shared component.
- Restored LTR/RTL isolation, classic `>` callouts, `<` / `EXAMPLE:` examples, `*` notes, `!` important notes, `ترجمه:` blocks, heading levels, nested unordered/ordered lists, preserved numbering, Markdown tables, inline formatting, links and code blocks.
- Added the original subtitle reading layout to the live subtitle tool and subtitle-file notes: index / English / Persian columns, forced LTR/RTL, horizontal mobile scrolling, five-line cell preview, independent per-language expand/collapse, and missing-language highlighting.
- Added `LEGACY_TEXT_DISPLAY_RULES.md` documenting the source-derived behavior.
- Validation: content validation passed; legacy parity audit passed 30/30; TypeScript/TSX transpile syntax check passed for 103 source files with 0 syntax diagnostics.
- Not performed: full dependency-backed `typecheck`, lint, production build, browser E2E, and physical Android visual test. Do not interpret static checks as a completed browser/build test.


## Grammar / Notes runtime-error and legacy parity repair (2026-11-01)

### Root cause found
- `GrammarPage` referenced `selectedLibrary`, a state variable that exists only in `NotesPage`. Entering grammar preview evaluated that undefined identifier and caused a browser `ReferenceError`. Removed the invalid cross-page reference; grammar preview now always uses the shared Markdown renderer.

### Additional parity gaps fixed
- Selecting a grammar item from its tree now opens the formatted study view immediately, matching the legacy `data-action="select"` behavior.
- Grammar previous/next navigation now follows `grammarSiblingNav`: only siblings in the current parent folder are included, folders included; it no longer traverses a flattened whole-tree sequence. Missing selection indices are guarded.
- Grammar study pages now expose their direct child nodes at the end of the content, matching the legacy `data-study-child` section; folder pages also show child navigation.
- Notes tree selection now opens reading mode by default, matching legacy `noteViewHtml`; newly created notes still open in edit mode. Notes previous/next now follows siblings within the selected library, not all descendants flattened together. Folder reading views show their content and direct child navigation.
- Markdown table alignment follows the legacy rule (`:---:` center, `---:` right, `:---` left). Markdown tables remain real tables in a horizontally scrollable wrapper on mobile, matching `markdownTableHtml` rather than converting to row cards.
- Grammar study pages use a dedicated responsive reading surface with the classic spacing, callout, note, example, translation, table, and mobile typography behavior.

### Verification in this pass
- `node scripts/validate-content.mjs`: passed (432 roadmap days, 11 phases, 46 sessions, 1,498 dictionary entries, 276 quiz questions).
- `node scripts/audit-legacy-parity.mjs`: passed 42/42 static checks.
- TypeScript/TSX syntax transpilation: 103 files, 0 syntax diagnostics.
- The supplied `index.html`, `migration-reference/legacy-english-passport.html`, and `public/classic/index.html` have identical SHA-256: `c856d1fddf50926ce368ecdeb27db2a28d56b51447603fa69c713c8f6c872d0a`.

### Still not verified
- `npm ci` timed out; the local dependency tree is incomplete. `npm run typecheck` stops because `vite/client` types are unavailable. Consequently full typecheck, ESLint, production build, browser E2E, and physical Android visual checks are not claimed as passed.


## Active 720-day roadmap QA pass — 2026-11-05

### Roadmap coverage and content corrections
- Active roadmap replaced with 720 day records across 24 consecutive 30-day phases and 25 checkpoints (a day-1 baseline plus one at each phase end). Every day has five tasks, a measurable output, a target-level label, a time estimate and a unique title.
- First 180 days target A1/A2 development with Listening, Speaking, pronunciation and connected speech first; 90 bilingual Speaking prompts are provided (30 per level band).
- The 24 phase-end assessment days were rewritten with level-appropriate listening, speaking and interaction tasks. A1 checkpoints use concrete details and short introductions/role-plays; later checkpoints progress through narration, argument, professional discussion, advanced analysis, negotiation and civil/BIM project defense. The stage-23 IELTS activities are optional and offer non-IELTS alternatives.
- Removed repeated generic title suffixes, corrected the Revit families/parameters topic, replaced the Tactics resource URL with the publisher's catalogue, and updated the Autodesk BIM Foundations URL to Autodesk's current collection page.
- Program-start-date changes now flow through the schedule status, day search, copied daily summary and full-day view. The start-date picker correctly takes precedence over a legacy day-1 date override; the date-search helper and missing start-date binding found during this audit were corrected. The PWA shell cache name was incremented to `english-passport-v3-shell-3`.
- Kept the active progress key `englishPassportProgress.v1` and existing user data structures. Existing completion marks continue to reference day numbers, while day content has been replaced; export a full backup before publishing.

### Automated checks
- `node scripts/validate-content.mjs`: passed — 720 days, 24 phases, 25 checkpoints, five tasks per day, unique titles, 30 unique bilingual prompts per band, CEFR/time-band alignment and tailored checkpoint tasks; 46 sessions, 1,498 dictionary entries and 276 quiz questions also retained.
- `node scripts/audit-legacy-parity.mjs`: passed — 60/60 static parity checks.
- `node scripts/test-review-performance.mjs`: passed — 6,215 records, one state parse, indexed insight lookup.
- TypeScript `transpileModule` syntax check: passed for every modified TS/TSX module with no syntax diagnostics. `node --check` passed for modified validation scripts and `public/sw.js`.
- The private root `backup.json` was kept as a separate user backup artifact and excluded from the source-project ZIP; `.gitignore` now protects `/backup.json`.

### Not verified
- Dependencies could not be installed within the available environment. Full project typecheck (`tsc --noEmit`), ESLint and production build are not claimed as passed.
- No live browser E2E, Android visual/responsive, microphone/IndexedDB, PWA install/offline or deployment test was performed.
- The C1 target by day 720 is ambitious and not a promise; evaluate actual proficiency at checkpoints and slow down or repeat a phase when necessary.


### Final review additions
- Rewrote task 1–3 for all 24 milestone days so every 30-day assessment has distinct listening, speaking and interaction instructions matched to its target band. This removes awkward repeated wording in the role-play instruction and reduces cognitive load at the A1 checkpoints.
- Added explicit tests for the date-picker precedence, dynamic date search, day-page/copied-summary dates, and service-worker cache generation.
- Confirmed 720 unique day titles, 720 consecutive date values (2026-11-05 through 2028-10-24), exactly five tasks per day, 24 end-of-phase checkpoints plus the day-1 baseline, and 90 unique bilingual prompts.
- The original personal workspace file `backup.json` is distributed separately as `English_Passport_Private_User_Backup.json`; it is not part of the source ZIP and should never be uploaded to a public repository.
