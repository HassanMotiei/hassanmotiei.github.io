# Day audio cloud storage (Supabase) — setup

1. Supabase Dashboard → SQL Editor → paste `supabase/migrations/20261110000000_day_audio_bucket.sql` → Run.
   Creates the private bucket `day-audio` (30 MB per file, audio only) and owner-only policies.
2. Authentication → Providers → Email must be enabled (default).
   For a typed 6-digit code, add `{{ .Token }}` to the *Magic Link* email template. Without it the e-mail only has a link; opening it also signs you in
   (Authentication → URL Configuration → Site URL must be the app address).
3. Open the app → any day → «محتوای کامل روز» → headphones button → تنظیمات → ذخیره ابری → sign in with your e-mail.
4. Recommended: after your first login turn off *Allow new users to sign up* (Authentication → Sign In / Providers), or uncomment the
   “only my email” policy at the bottom of the SQL file, so nobody else can use your storage.

Layout: `day-audio/<user-id>/day-001/<file>` + `meta.json` (original file name, transcript mode, offset, speed, imported timing).
Tests: `npm run test:day-audio`.
