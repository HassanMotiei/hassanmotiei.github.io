# Structured English Lesson display update — 2026-11-07

## What changed

- Added `src/components/structured-day-lesson.tsx` to recognize the versioned JSON envelope where `type` is `english_lesson` and `content.markdown` is a string.
- The shared `ContentViewerDialog` now selects the structured lesson presentation for that schema in Preview and Split modes. Ordinary Markdown notes continue through the existing shared `MarkdownPreview` unchanged.
- Structured presentation includes lesson title, level, duration, language, phase/week/focus, learning objectives, daily schedule with time bars, and the full Markdown lesson body.
- Exercise titles, instructions, questions, speaking prompts, and revealable expected answers are displayed.
- When the viewer is editable, question answer fields update `userData.answers` in the JSON draft and the activity checklist updates `progress.completedActivities`, `progress.percentage`, and `progress.status`. These edits remain in the draft until the existing Save action is used.
- Assets with real `uri` values render as image/audio elements. Placeholder assets are identified as placeholders instead of showing broken media.
- The existing “Copy Day Summary” extracts the Markdown body from an `english_lesson` JSON object and includes its objectives and schedule before producing plain text. Legacy Markdown content continues to work.
- Updated the full-day editor placeholder to explicitly accept either `english_lesson` JSON or Markdown.
- Extended Markdown integration assertions for the structured lesson path.

## Data safety

- No LocalStorage key, IndexedDB schema, backup format, roadmap migration, or day-content storage field was changed.
- The JSON lesson is stored as the existing day-specific `dayContent[day]` string. User answers and checklist progress are saved back into that JSON only when the user presses the existing Save button.
- Existing Markdown day content remains supported and is not migrated or rewritten.

## Tests

- TypeScript/TSX transpile syntax checks passed for `structured-day-lesson.tsx`, `content-viewer.tsx`, and `plan-pages.tsx`.
- Markdown integration checks: 11/11 passed.
- Plan-store normalization: 4/4 passed.
- Plan-store persistence: 3/3 passed.
- Backup/restore integration: 4/4 passed.

## Not verified / limitations

- A full production build and complete TypeScript typecheck could not run because project dependencies are not installed in this environment (`vite/client` type definitions are unavailable).
- No real browser/device visual test was available in this run.
- The supplied audio and image assets use placeholder sources (`uri: null`); real media cannot appear until actual file URLs are provided.
- The schema declares microphone recording and transcript-toggle behavior. This update displays the recording requirement and the component metadata, but does not connect a new recorder or transcript toggle to the existing recording system. Existing app-level recording tools remain unchanged.
