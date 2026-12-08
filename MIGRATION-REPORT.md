# English Passport V3 — migration report

## Architecture

- V3 React/TanStack is the application source of truth.
- The supplied legacy `index.html` is preserved byte-for-byte at `migration-reference/legacy-english-passport.html` for audit/reference only; it is not served as a second application.
- Legacy user data is migrated additively through the course store, plan store, Leitner store and full-backup restore path.
- The project does not ship personal backup data or environment-specific `.env` values. A schema-only legacy backup fixture is used for repository validation.

## Preserved content and major areas

- 432-day roadmap across 11 phases, with per-day learning tasks and expected outputs.
- 46 course sessions, Final Review, 1,498 dictionary entries and 276 quiz questions.
- Grammar tree, multiple nested note libraries, subtitle aligner/library, dictionary review, Leitner, reverse translation, dashboard customization, FSRS queues and global search.
- Daily plan scheduling, checklists, journal, Week Card, notebook, speaking recorder, audio backup/restore, roadmap-to-Leitner workflow, status filters, progress trend, Pomodoro history, random Speaking prompts and Markdown note preview.
- Full session editing, per-card editing, review position persistence and final-review editing.

## Legacy data handling

The separate private backup file preserved during the previous pass is not included in this project package. It contains user data and must only be restored in a private/staging environment. Static validation against that backup found 6,215 legacy FSRS keys and mapped all of them to current card identities. The project validator itself uses a schema-only fixture and does not depend on personal data.

The legacy full-workspace restore path supports `epPlan300` (and the older `epPlan180` fallback), merges a legacy `storageSnapshot` where present, filters secret-like keys, and retains the special `final` full-session edit. The standalone legacy roadmap export (`{ app, exportVersion, state }`) and raw roadmap-state JSON are also accepted; those formats replace only roadmap progress and preserve unrelated app data.

## Detailed status and evidence

See `FEATURE-PARITY-AUDIT.md` for the feature-by-feature map and `QA-REPORT.md` for tests run and tests still outstanding. In brief:

- Static feature parity checks: 25/25 passed after the final consistency review (2026-11-01).
- Content validation: passed.
- TypeScript/TSX syntax transpilation: 102 files, zero syntax diagnostics.
- JSON and JavaScript syntax checks: passed.
- Legacy roadmap backup runtime checks: wrapped/raw formats, preservation of unrelated data, and invalid-file rejection passed.
- Full dependency-resolved typecheck and production build: not verified; online dependency installation timed out and offline installation lacked a cached `ajv` package.
- Browser/device, microphone, PWA offline and deployment tests: not performed.

Do not replace the live deployment until the remaining release gates in `roadmap.md` have passed.
