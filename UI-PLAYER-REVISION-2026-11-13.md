# Day Player UI revision — 2026-11-13

## Changes
- The expanded day audio player now opens as a full-viewport overlay instead of a short bottom drawer.
- Closing the expanded player leaves the audio element mounted and playback running; the compact bottom mini-player remains available with play/pause, ±10-second seeking, reopen, and full-close controls.
- The transcript panel has a larger viewport height to prioritize sentence reading.
- Playback rate controls remain in the main player view (0.75×, 1×, 1.25×, 1.5×).
- Shadowing controls (sentence repeat, repeat-all, auto-follow, sentence pause mode and custom pause duration) are moved to Settings, away from the transcript view.
- The day page AppShell header was inspected: it is in normal document flow and has no sticky/fixed positioning. The content viewer dialog header is also non-sticky; its body currently scrolls independently by design.

## Scope
Only `src/components/day-audio-player.tsx` was changed for this UI revision. Existing recorder, IndexedDB storage, transcript timing, cloud audio and day content data were preserved.

## Validation
The ZIP was inspected and edited. Build/typecheck were not run because project dependencies are not installed in this environment.
