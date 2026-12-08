# Day Controls, Quick Add and Recorder Panel — 2026-11-13

## Requested corrections
- Replaced the temporary Leitner letter control with the existing Plus quick-add flow and existing Leitner form/storage. The selected text is prefilled; the user can also enter a new word, phrase or sentence.
- Quick-add is invoked through a small custom event so the day-view button reuses the single root-mounted QuickAddButton rather than creating a second form or storage implementation.
- Hid the global quick-add floating button while the full-day viewer controls are present, avoiding duplicate plus buttons.
- Removed the microphone overlay from the main audio launcher. The launcher now shows only the Headphones icon.
- Kept the expanded upward menu actions as the existing Headphones and Mic icons.
- Moved the recorder popover to open leftward from its trigger (`right: 0; left: auto`).
- No player, recorder, or Leitner controls were added inside the player drawer.

## Files changed
- `src/components/day-audio-player.tsx`
- `src/components/day-voice-recorder.tsx`
- `src/components/quick-add.tsx`
- `src/styles.css`

## Validation
- Content validation and existing regression scripts run before delivery; see delivery notes.
- Full build/typecheck not run because `node_modules` is not installed in this workspace.
