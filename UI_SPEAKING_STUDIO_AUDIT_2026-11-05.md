# English Passport — dashboard, loading and Speaking Studio update

Date: 2026-11-05

## User-requested updates

1. Removed the decorative `EP` badge and the single-letter initials badge from the active V3 dashboard header.
2. Removed the `EP` monogram from the shared V3 `AppShell` header, so the change applies across pages that use the shared shell.
3. Added a theme-aware skeleton screen at the app root. It is rendered before route content and fades after the React root mounts. The placeholders follow the dashboard's brand/content/actions/stats/cards/navigation layout and respect reduced-motion preferences.
4. Updated the PWA manifest description to the 720-day roadmap, set launch background/theme colors to the app's navy color, and incremented the service-worker shell cache generation to invalidate the prior shell cache.
5. Added a Speaking Studio route and dashboard/Tools shortcuts.

## Speaking Studio capabilities

- Enter a custom English sentence or select one of the included day-to-day / civil-engineering examples.
- Split the text into natural thought groups, one line per chunk.
- Practice cumulative stages, from the first chunk to the complete sentence.
- Play the current stage with the browser's existing English speech helper at five rate settings (0.7× to 1.1×).
- Record the learner's voice with `MediaRecorder` where supported and permitted.
- Save a result without audio when recording is unavailable.
- Rate clarity, rhythm/connected speech, and ease of mouth/tongue movement on a 1–5 self-rating scale; add a reflection note.
- Browse, replay, and delete saved attempts.
- Display a clear message if the browser lacks microphone support, permission is denied, HTTPS is unavailable, or local/IndexedDB storage fails.

This is a practice and self-review tool, not an automatic pronunciation/phoneme evaluator. It does not claim to diagnose speech problems or score accent accuracy.

## Storage and backup

- Attempt metadata uses the new key `englishPassportSpeakingStudio_v1`; no existing key or data structure was renamed.
- Voice files are stored through the existing `src/lib/audio-storage.ts` IndexedDB implementation using unique keys prefixed `speaking-studio-`.
- The existing complete-workspace backup enumerates localStorage keys and exports all audio records from the shared audio store, so attempt metadata and recordings are included without creating a parallel backup mechanism.
- The existing roadmap, multi-note, course, FSRS/review, dictionary, grammar, subtitle and backup logic was not rewritten for this UI request.

## Native PWA splash limitation

The supplied first screenshot shows the Android/Chrome installed-PWA launch screen: the centered app icon is drawn by the OS/browser before the web document is available. A web app cannot draw an HTML skeleton over that native launch screen or replace its center icon with a skeleton. The implementation therefore shows the skeleton as the first in-app loading state immediately after the native screen exits. The manifest icon was intentionally retained because it is also the installed app's launcher icon.

The active V3 source contains no separate global `EN` language badge. Search and other working controls were preserved rather than removed. The old monolithic/classic HTML is a migration archive, not the active V3 runtime, and was not modified for this header change.

## Files changed

- `src/routes/index.tsx` — removed dashboard badges; added Speaking Studio workspace card.
- `src/components/app-shell.tsx` — removed shared EP monogram.
- `src/routes/__root.tsx` — app-level skeleton, theme prepaint and fade-out behavior.
- `src/components/speaking-studio.tsx` — new Speaking Studio UI.
- `src/routes/speaking-studio.tsx` — new route.
- `src/lib/speaking-studio-store.ts` — attempt persistence and stage construction; safely returns an empty list during SSR when localStorage is unavailable.
- `src/routeTree.gen.ts` — route registration.
- `src/components/feature-pages.tsx` — Tools shortcut.
- `public/manifest.webmanifest` — updated description and launch colors.
- `public/sw.js` — shell cache generation incremented.
- `scripts/test-speaking-studio-store.mjs` — new store tests, including SSR-safe read behavior.
- `scripts/audit-legacy-parity.mjs` — updated cache-version assertion and added checks for header/skeleton/manifest/tool integration.
- `README.md` — usage and implementation notes.

## Test results

| Check | Result | Evidence |
|---|---|---|
| Speaking Studio storage/stage tests | PASS | 9 checks, including persistence, edit/delete isolation, cumulative stages, malformed data and SSR-safe read |
| Multi-note tests | PASS | 9 data + 4 normalization + 3 persistence + 4 backup integration checks |
| Review performance regression | PASS | 6,215 review records; one state parse; indexed insight lookup |
| Roadmap/content validation | PASS | 720 days, 24 phases, 46 sessions, 1,498 dictionary entries and 276 quiz questions |
| Static compatibility audit | PASS | 72/72 checks |
| Changed TypeScript/TSX syntax transpilation | PASS | 8 changed TS/TSX files |
| Manifest JSON parse | PASS | Parsed successfully |
| Service worker syntax | PASS | `node --check public/sw.js` |
| Full TypeScript typecheck | NOT TESTED | `node_modules` is absent; `tsc` stops at missing `vite/client` declarations |
| Production build/lint | NOT TESTED | Dependencies could not be installed in this offline execution environment |
| Real browser/mobile visual QA | NOT TESTED | No browser/device runner available in this execution environment |
| Real microphone capture/playback | NOT TESTED | Requires browser permission and secure runtime; feature code and storage paths were statically/locally checked |
| Android native splash replacement | NOT POSSIBLE from PWA HTML | Native splash is OS/browser-controlled; in-app skeleton appears after it |

## Safety notes

- No user workspace backup or private data file is included in the project ZIP.
- No existing localStorage keys were renamed or deleted by this update.
- The service worker's cache name was incremented from `english-passport-v3-shell-3` to `english-passport-v3-shell-4` so the reviewed app shell is fetched after deployment.
- The new feature writes only to its own attempt key and the existing audio store.
