# Player UI follow-up — 2026-11-13

- Restored the persistent bottom-left "ضبط‌های من" control on every player state, including when a day audio file is loaded.
- Kept the player launcher fixed on the bottom-right.
- Placed the collapsed mini-player controls between the recorder and player launcher so neither fixed action disappears.
- Moved playback-rate choices (0.75x, 1x, 1.25x, 1.5x) into the player settings beside shadowing controls.
- Kept sentence repeat, repeat-all, and sentence-pause options in settings.
- Anchored the seek/progress and transport controls to the bottom of the full-screen player and reduced transcript height to avoid crowding the controls.
- Did not change recorder storage, recording CRUD behavior, lesson content, or the day viewer/header.

Validation: `scripts/test-day-audio.mjs`, `scripts/test-day-audio-cloud.mjs`, and `scripts/test-speaking-studio-store.mjs` passed. A full app build/typecheck was not run because dependencies are not installed in this workspace.
