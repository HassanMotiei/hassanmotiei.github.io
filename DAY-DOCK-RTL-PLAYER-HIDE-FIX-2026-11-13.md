# Day viewer dock position and player visibility fix — 2026-11-13

## Changes
- Restored the combined headset launcher to the RIGHT side of the full-day content viewer.
- Restored the Leitner quick-add (+) control to the LEFT side.
- Reused the existing root-mounted quick-add dialog and Leitner storage; no second form or storage path was introduced.
- Hid the entire day-viewer dock while the audio player is open, so neither dock control appears inside/on top of the player.
- Kept the expanded audio actions (Headphones for player, Mic/recorder control) unchanged.

## Files changed
- `src/components/day-audio-player.tsx`
- `scripts/test-day-audio.mjs` (updated regression assertions for the corrected dock)

## Validation
- `scripts/test-day-audio.mjs` — passed
- `scripts/test-day-audio-cloud.mjs` — passed
- `scripts/test-speaking-studio-store.mjs` — passed (9 checks)
- `scripts/validate-content.mjs` — passed (720 roadmap days, 24 phases, 46 sessions, 1,498 dictionary entries, 276 quiz questions)
- Production build/typecheck not run: dependencies are not installed in this workspace.
