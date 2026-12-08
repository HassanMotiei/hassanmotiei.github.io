# Markdown table horizontal scrolling fix — 2026-11-07

## Scope and inspection

- Inspected the shared renderer in `src/components/markdown-preview.tsx`.
- Confirmed roadmap full-day content, roadmap note previews, note-library previews, lesson content, and grammar previews all use the shared `MarkdownPreview` component.
- Confirmed the renderer already generated a `grammar-study-table-wrap`, but its table width was constrained by the general `.study-copy table { max-width: 100% }` rule and the table did not expose an accessible, keyboard-focusable scroll region.
- No parser, storage, user-data, note, backup, or restore code was changed.

## Changes

### `src/components/markdown-preview.tsx`

- Kept the existing single table-rendering path.
- Made the existing table wrapper an explicit scroll region with `role="region"`, a Persian accessible label, and `tabIndex={0}` so keyboard users can focus and scroll it.
- Kept `dir="ltr"` on the scroll viewport/table to preserve stable horizontal column ordering; individual header and data cells continue to get direction inferred from their own text, retaining Persian/English mixed cells.

### `src/styles.css`

- Consolidated the shared table wrapper behavior into one general rule: bounded width, `min-width:0`, horizontal auto overflow, hidden vertical overflow, touch momentum scrolling, pan gestures, and contained horizontal overscroll.
- Allowed the Markdown table itself to use its intrinsic width (`width:max-content`, `min-width:100%`, `max-width:none`) so wide tables are not compressed/clipped to the viewport width.
- Preserved existing table colors, cell padding, borders, font sizing, alignment, and grammar-page-specific decoration.
- Kept cell wrapping enabled so long bilingual content can wrap within cells without forcing the whole page wider.
- Added a visible keyboard focus outline for the scroll region.

## Validation

Passed:
- `node --experimental-strip-types scripts/test-markdown-preview.mjs`
- `node scripts/test-mobile-shell.mjs`
- Day-note, plan-store normalization/persistence, and backup/restore regression scripts
- `node scripts/validate-content.mjs` (720 roadmap days and 46 sessions)
- Review performance, Speaking Studio, Dictation, and session-numbering regression scripts

Not completed:
- Full production build/typecheck: project dependencies are not installed in this workspace (`node_modules` absent).
- Real rendered mobile/desktop browser interaction test: headless Chromium was available but timed out in this execution environment. The code-level renderer and responsive CSS assertions passed; physical-device touch behavior should still be verified after installing dependencies and running the app.

## Data safety

Only the shared Markdown table wrapper markup and its CSS were changed, plus focused test assertions. No data schema, local storage keys, IndexedDB, backup format, user notes, roadmap progress, or settings were modified. No dependencies were added or removed.
