# Merge report — reconciled 2026-11-01

The V3 React app is the production source tree. The original `index.html` is archived under `migration-reference/` only and is not loaded alongside React.

The follow-up feature parity audit is in `FEATURE-PARITY-AUDIT.md`. The audit found and implemented additional missing workflows: roadmap-only legacy backup restore, roadmap status filtering, cumulative progress trend chart, Pomodoro history, random Speaking prompts, daily note Markdown preview, and copy-day-summary.

Core learning data and the 432-day roadmap are retained. Legacy FSRS mapping validates against the private user backup, but that private file is deliberately kept outside this project and outside the deliverable ZIP.

Static parity and content checks pass. A dependency-resolved production build, full typecheck, lint, browser E2E, Android audio/PWA tests, and deployed-site tests remain pending. See `QA-REPORT.md` before release.
