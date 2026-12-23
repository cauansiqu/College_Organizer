-- Profiles (one row per user) and a private "avatars" bucket for profile photos.

-- --- profiles ---
create table profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  school text,
  major text,
  graduation_term text,          -- e.g. 'Spring 2027'
  avatar_path text,              -- storage path in 'avatars', e.g. '<user_id>/avatar-<timestamp>.jpg'
  updated_at timestamptz default now()
);

alter table profiles enable row level security;

-- Reads: any signed-in user, own row only (demo users included, they just
-- never have a row). Writes: own row AND not an anonymous demo user.
-- No delete policy on purpose: the row goes away with the user (on delete cascade).
create policy "Users can view own profile" on profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Non-demo users can insert own profile" on profiles
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt()->>'is_anonymous')::boolean, false) = false
  );

create policy "Non-demo users can update own profile" on profiles
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt()->>'is_anonymous')::boolean, false) = false
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce((select auth.jwt()->>'is_anonymous')::boolean, false) = false
  );

-- --- avatars bucket (private: read only through signed URLs) ---
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152,   -- 2 MB
        array['image/jpeg', 'image/png', 'image/webp']);

-- Each user may only touch files under their own folder: '<user_id>/...'.
-- Writes are also closed to anonymous demo users.
create policy "Users can view own avatar" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Non-demo users can upload own avatar" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and coalesce((select auth.jwt()->>'is_anonymous')::boolean, false) = false
  );

create policy "Non-demo users can update own avatar" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and coalesce((select auth.jwt()->>'is_anonymous')::boolean, false) = false
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and coalesce((select auth.jwt()->>'is_anonymous')::boolean, false) = false
  );

create policy "Non-demo users can delete own avatar" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and coalesce((select auth.jwt()->>'is_anonymous')::boolean, false) = false
  );
