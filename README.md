# English Passport V3

English Passport V3 is the primary application. The V2 application and the original monolithic `index.html` are migration references, not parallel runtime applications.

## Development

The repository includes `bun.lock`, not `package-lock.json`. Use Bun to install the exact locked dependency set:

```bash
bun install --frozen-lockfile
bun run dev
```

When using Node.js/npm instead, run `npm install` (not `npm ci`, because the project does not currently ship an npm lockfile), then `npm run dev`.

## Build and validation

```bash
bun run build
bun run typecheck
bun run lint
bun run validate:content
bun run audit:legacy
bun run test:review-performance
bun run test:markdown
```

Run the TypeScript check, lint and production build before deployment. The content/parity/performance scripts are additional project checks.

## GitHub Pages deployment

This TanStack Start app is configured to build as a static SPA for GitHub Pages. The workflow at `.github/workflows/pages.yml` builds on pushes to `main`, creates a `404.html` fallback for direct route visits, and deploys `.output/public`.

In the repository, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**. Then push this project to `main` or run the workflow manually under **Actions**. The first workflow run can fail until the Pages source is switched to GitHub Actions.

The app's service worker and manifest use root paths, which match the `https://<user>.github.io/` user-site domain. Keep the repository name `hassanmotiei.github.io` for that root-domain deployment.

## Restoring your legacy workspace

1. Open the application and go to **Tools → Restore full backup**.
2. Select `English_Passport_Private_User_Backup.json` (provided separately with this integration).
3. Confirm the restore and allow the application to reload.
4. Verify your grammar, note libraries, Leitner cards, course progress and review history.

**Do not upload `English_Passport_Private_User_Backup.json` to a public repository.** It contains personal workspace content. Use a private GitHub repository for GitHub Sync when the backup includes private notes or learning history.

## Migration reference

- `migration-reference/legacy-english-passport.html` — archived copy of the supplied legacy `index.html`.
- `MIGRATION-REPORT.md` — implementation summary, validation status and remaining runtime checks.

The public static backup file was intentionally removed from `public/` to avoid exposing user-specific notes and progress. Full backup/restore is available through the application Tools and Backup Center.

## Speaking fluency studio

The **Speaking Studio** is available from the dashboard workspace cards and **Tools**. It supports cumulative phrase/chunk practice, English text-to-speech at adjustable speeds, microphone recording, self-ratings for clarity/rhythm/speaking ease, and a local practice history. Attempt metadata is stored under `englishPassportSpeakingStudio_v1`; recordings use the existing audio IndexedDB store and are included by the existing full-workspace backup/export flow.

Microphone recording requires a secure HTTPS context (or localhost) and browser permission. The self-ratings are learner-entered; this feature does not claim automatic phoneme or accent scoring.

## Loading experience and dashboard header

The decorative `EP` and single-letter header badges were removed from the active V3 dashboard/shared header. An app-level, theme-aware skeleton is rendered before route content and fades out after React mounts. The PWA's first Android launch screen is controlled by the operating system/browser using the manifest icon; a web page cannot replace that native icon with HTML skeleton content. The in-app skeleton appears immediately after the native launch screen.
