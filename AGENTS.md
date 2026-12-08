<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep the uploaded monolithic course available only as a standalone classic fallback; all normal dashboard navigation must use native React routes and the shared versioned offline store.
- Course store is versioned (v2) under englishPassportModernState; migrate() upgrades older shapes and importLegacy() additively reads classic keys once (legacyImported flag) — never overwrite user data with seeds.
- Stay on TanStack Start with normal (non-hash) routes; GitHub-Pages hash routing and `main.tsx` are not adopted because the Lovable runtime requires SSR-capable Start.
- `public/sw.js` is registered from `__root.tsx` only on the published site (absolute `/sw.js`); in dev/preview it is unregistered, and it caches only pages per-URL plus hashed `/assets/*` — never dev modules or data — so previews never serve stale code.
- Never read localStorage in `useState` initializers or render bodies of SSR'd components; load it in an effect or render inside `<ClientOnly>` (hydration mismatches were found on review, reverse translation and plan-day pages).
- Pages render on the server first, so read localStorage (FSRS queue, folder filters, backup counts) only in effects or after `useCourseStore().ready`.
- `scripts/validate-content.mjs` checks content counts and legacy backup/FSRS key mapping; run it with `node scripts/validate-content.mjs` after content changes.

- Shared classic progress (`englishPassportAppState`: seen, reviews, recall, favorites, settings incl. theme) is accessed only through `src/lib/app-state.ts`; `useAppState` returns defaults on the server/first render to avoid hydration mismatches, and localStorage-heavy UI like card mode renders inside `<ClientOnly>`.
- Keep dashboard and shared pages on the same `app-content` and `app-bottom-nav` layout rules so safe-area spacing and floating controls stay aligned at every breakpoint.
