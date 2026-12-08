# Review / FSRS Performance Repair

## Root cause

The review page became unresponsive after importing a large backup because `getAllReviewCards()` iterated over the complete card index and called `getReviewCard()` for every unique card. `getReviewCard()` called `readAppState()`, which reads and JSON-parses the entire `englishPassportAppState` localStorage value. The imported backup contains 6,215 review records and its serialized `appState` is about 1.30 MiB. The card index contains 7,719 unique cards, so the old implementation could repeatedly parse roughly 9.8 GiB of JSON while building one review screen.

A second avoidable cost existed in `FsrsInsightsPanel`: every lesson card used `all.find(...)`, repeatedly scanning the full review-card array. This was replaced by a `Map` keyed by stable card key.

## Repairs

- `getAllReviewCards()` now reads app state once, then builds the full card list from that single snapshot.
- FSRS lesson insight lookups use a `Map` for constant-time access instead of repeated linear searches.
- `FsrsInsightsPanel` is memoized and refreshes after a review rating rather than recalculating when the card is merely revealed or the parent rerenders.
- Rating actions now have the original 700 ms duplicate-tap guard, preventing accidental double scheduling.
- The Review page includes a read-only **Review / Backup Data Health** panel with total records, mapped unique cards, due/learning/new records, unknown keys, and malformed records.
- Existing FSRS-5 formulas, stored review records, card keys, and the original `index.html` reference file are preserved.

## Backup compatibility check

The supplied private backup was inspected locally and was not included in either output archive.

- Backup schema: 2
- Review records: 6,215
- Review keys matching the current course/dictionary/final-review index: 6,215
- Unmatched review keys: 0
- Current review state counts: 43 `new`, 14 `review`, 6,158 without an explicit `state`
- The legacy `index.html` reference and the project's `migration-reference/legacy-english-passport.html` have identical SHA-256 hashes.

## Verification

- `node scripts/test-review-performance.mjs`: passed; checks one state read for bulk card construction, indexed lookups, duplicate-tap protection, and a 6,215-record fixture.
- `node scripts/validate-content.mjs`: passed; 432 roadmap days, 11 stages, 46 sessions, 1,498 dictionary entries, 276 quiz questions.
- `node scripts/audit-legacy-parity.mjs`: passed 46/46 static checks.
- TypeScript transpile syntax check: 103 TS/TSX files, zero syntax diagnostics.
- ZIP integrity: checked after packaging.

## Not verified in this environment

- Full `tsc --noEmit` / `npm run typecheck`: blocked because project dependencies are not installed (`vite/client` type definitions are unavailable).
- Production build, browser E2E, and Android visual/performance testing were not run. The source-level regression and backup-compatibility checks do not replace those tests.
