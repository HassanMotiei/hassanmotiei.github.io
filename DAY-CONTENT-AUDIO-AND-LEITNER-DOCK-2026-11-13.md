# Day Content Audio & Leitner Dock — 2026-11-13

## Requested UI changes
- Removed the standalone player and recorder floating buttons from the ordinary day route / roadmap view. They are shown only while the full-day content viewer is open.
- Replaced the two always-visible audio buttons with one combined headset + microphone button.
- Tapping the combined control expands two actions vertically upward: the original Headphones icon opens the audio player; the original Mic icon opens the voice recorder.
- Added a fixed Leitner add control on the left side of the full-day viewer dock. It uses selected text when available, otherwise asks for an English word/phrase/sentence and optional Persian meaning, then saves through the existing Leitner store.
- Kept the dock above the persistent bottom navigation and safe-area inset.
- The audio player and recorder remain mounted in the day route so existing day-scoped recordings, audio state, and persistence are preserved; only their floating entry controls are gated by the full-day viewer state.

## Files changed
- `src/components/day-audio-player.tsx`
- `src/components/plan-pages.tsx`
- `scripts/test-day-audio.mjs`

## Validation
- Content validation: passed (720 roadmap days, 24 phases, 46 sessions, 1,498 dictionary entries, 276 quiz questions).
- Mobile shell regression: passed (7 assertions).
- Session numbering regression: passed (12 assertions).
- Day audio regression: passed.

## Not run
- Production build and TypeScript check were not run because dependencies are not installed in this workspace.
- Visual positioning and touch behavior still need a real-device check after deployment.
