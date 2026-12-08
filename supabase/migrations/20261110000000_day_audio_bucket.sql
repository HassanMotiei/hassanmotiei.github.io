-- Private Storage bucket for the per-day lesson audio (English Passport day audio player).
-- Run once: Supabase Dashboard → SQL Editor → paste → Run (or `supabase db push`). Safe to re-run.
--
-- Layout:   day-audio/<user-id>/day-001/<audio file>   +   day-audio/<user-id>/day-001/meta.json
-- Access:   a signed-in user can read/write/delete ONLY objects inside the folder named after their own user id.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('day-audio', 'day-audio', false, 31457280, array['audio/*', 'application/json'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "day-audio: owner can read"   on storage.objects;
drop policy if exists "day-audio: owner can upload" on storage.objects;
drop policy if exists "day-audio: owner can update" on storage.objects;
drop policy if exists "day-audio: owner can delete" on storage.objects;

create policy "day-audio: owner can read" on storage.objects
  for select to authenticated
  using (bucket_id = 'day-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "day-audio: owner can upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'day-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "day-audio: owner can update" on storage.objects
  for update to authenticated
  using      (bucket_id = 'day-audio' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'day-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "day-audio: owner can delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'day-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- OPTIONAL (recommended for a personal app): also require YOUR e-mail, so nobody else who signs up can use the bucket.
-- Replace the address, then uncomment and run. (Restrictive policies are AND-ed with the policies above.)
-- create policy "day-audio: only my email" on storage.objects
--   as restrictive for all to authenticated
--   using      (bucket_id <> 'day-audio' or (auth.jwt() ->> 'email') = 'you@example.com')
--   with check (bucket_id <> 'day-audio' or (auth.jwt() ->> 'email') = 'you@example.com');
