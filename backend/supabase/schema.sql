-- =====================================================================
--  ZingTok schema for Supabase
--  Run the whole file once in the SQL Editor. A fresh project is recommended.
-- =====================================================================

-- ---------- Profiles: one per account, created automatically on sign-up ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  handle text not null unique check (handle ~ '^@[A-Za-z0-9_.]{1,24}$'),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, handle)
  values (new.id, '@creator_' || substr(replace(new.id::text, '-', ''), 1, 8))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Content tables ----------
create table if not exists public.videos (
  id text primary key default gen_random_uuid()::text,
  owner_id text not null,
  handle text not null,
  caption text not null default '' check (char_length(caption) <= 150),
  sound text not null default 'Original sound' check (char_length(sound) <= 60),
  tone int not null default 0 check (tone between 0 and 3),
  src text check (src is null or src like 'https://%'),
  created_at timestamptz not null default now()
);

create table if not exists public.reactions (
  video_id text not null references public.videos(id) on delete cascade,
  user_id text not null,
  kind text not null check (kind in ('like', 'save')),
  created_at timestamptz not null default now(),
  primary key (video_id, user_id, kind)
);

create table if not exists public.comments (
  id text primary key default gen_random_uuid()::text,
  video_id text not null references public.videos(id) on delete cascade,
  video_owner_id text not null,
  user_id text not null,
  handle text not null,
  text text not null check (char_length(text) between 1 and 300),
  created_at timestamptz not null default now()
);

create index if not exists videos_owner_idx on public.videos (owner_id, created_at desc);
create index if not exists comments_video_idx on public.comments (video_id, created_at);
create index if not exists comments_owner_idx on public.comments (video_owner_id, created_at desc);

-- Counts per video. security_invoker means the caller's own row rules apply.
create or replace view public.video_stats
with (security_invoker = true) as
select
  v.id as video_id,
  coalesce(l.n, 0) as like_count,
  coalesce(s.n, 0) as save_count,
  coalesce(c.n, 0) as comment_count
from public.videos v
left join (
  select video_id, count(*) as n
  from public.reactions
  where kind = 'like'
  group by video_id
) l on l.video_id = v.id
left join (
  select video_id, count(*) as n
  from public.reactions
  where kind = 'save'
  group by video_id
) s on s.video_id = v.id
left join (
  select video_id, count(*) as n
  from public.comments
  group by video_id
) c on c.video_id = v.id;

-- ---------- Row Level Security: only signed-in users can write, and only as themselves ----------
alter table public.profiles enable row level security;
alter table public.videos enable row level security;
alter table public.reactions enable row level security;
alter table public.comments enable row level security;

drop policy if exists "profiles read" on public.profiles;
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles read" on public.profiles for select using (true);
create policy "profiles update own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "videos read" on public.videos;
drop policy if exists "videos insert" on public.videos;
drop policy if exists "videos insert own" on public.videos;
drop policy if exists "videos delete own" on public.videos;
create policy "videos read" on public.videos for select using (true);
create policy "videos insert own" on public.videos for insert to authenticated
  with check (owner_id = auth.uid()::text);
create policy "videos delete own" on public.videos for delete to authenticated
  using (owner_id = auth.uid()::text);

drop policy if exists "reactions read" on public.reactions;
drop policy if exists "reactions insert" on public.reactions;
drop policy if exists "reactions delete" on public.reactions;
drop policy if exists "reactions insert own" on public.reactions;
drop policy if exists "reactions delete own" on public.reactions;
create policy "reactions read" on public.reactions for select using (true);
create policy "reactions insert own" on public.reactions for insert to authenticated
  with check (user_id = auth.uid()::text);
create policy "reactions delete own" on public.reactions for delete to authenticated
  using (user_id = auth.uid()::text);

drop policy if exists "comments read" on public.comments;
drop policy if exists "comments insert" on public.comments;
drop policy if exists "comments insert own" on public.comments;
drop policy if exists "comments delete own" on public.comments;
create policy "comments read" on public.comments for select using (true);
create policy "comments insert own" on public.comments for insert to authenticated
  with check (user_id = auth.uid()::text);
create policy "comments delete own" on public.comments for delete to authenticated
  using (user_id = auth.uid()::text);

-- ---------- Storage: public read, uploads only into your own folder ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', true, 62914560, array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "videos upload own folder" on storage.objects;
drop policy if exists "videos read public" on storage.objects;
drop policy if exists "videos delete own folder" on storage.objects;
create policy "videos upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'videos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "videos read public" on storage.objects for select to public
  using (bucket_id = 'videos');
create policy "videos delete own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'videos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Storage paths for the signed-in user (used before account deletion) ----------
-- Supabase blocks direct DELETE on storage.objects (its protect_delete trigger), so the app removes the
-- files through the Storage API first (which applies the delete policy above). This function only lists them.
create or replace function public.my_storage_paths()
returns table (name text)
language sql
stable
security invoker
set search_path = public, storage
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'videos'
    and (storage.foldername(o.name))[1] = auth.uid()::text
$$;

revoke all on function public.my_storage_paths() from public;
grant execute on function public.my_storage_paths() to authenticated;

-- ---------- Account deletion (required by Google Play for apps with accounts) ----------
-- Removes database rows and the auth account. Storage files are removed by the app beforehand.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid text := auth.uid()::text;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;
  delete from public.reports where reporter_id = uid;
  delete from public.blocks where blocker_id = uid or blocked_id = uid;
  delete from public.comments where user_id = uid or video_owner_id = uid;
  delete from public.reactions where user_id = uid;
  delete from public.videos where owner_id = uid;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;

-- ---------- Reports and blocks (Google Play user-generated content requirements) ----------
create table if not exists public.reports (
  id text primary key,
  kind text not null check (kind in ('video', 'comment', 'user')),
  target_id text not null,
  target_owner_id text not null,
  reporter_id text not null,
  reason text not null check (char_length(reason) between 1 and 80),
  created_at bigint not null
);

create table if not exists public.blocks (
  id text primary key,                       -- blocker_id|blocked_id
  blocker_id text not null,
  blocked_id text not null,
  created_at bigint not null,
  check (blocker_id <> blocked_id)
);

alter table public.reports enable row level security;
alter table public.blocks enable row level security;

drop policy if exists "reports insert own" on public.reports;
create policy "reports insert own" on public.reports for insert to authenticated
  with check (reporter_id = auth.uid()::text);
-- No select policy on reports: users cannot read reports. Reviewers use the dashboard or a service role.

drop policy if exists "blocks read own" on public.blocks;
drop policy if exists "blocks insert own" on public.blocks;
drop policy if exists "blocks delete own" on public.blocks;
create policy "blocks read own" on public.blocks for select to authenticated
  using (blocker_id = auth.uid()::text);
create policy "blocks insert own" on public.blocks for insert to authenticated
  with check (blocker_id = auth.uid()::text);
create policy "blocks delete own" on public.blocks for delete to authenticated
  using (blocker_id = auth.uid()::text);

-- ---------- Keep-alive target (read by the GitHub Actions job every 3 days) ----------
create table if not exists public.zt_health (
  id int primary key,
  pinged_at timestamptz not null default now()
);
insert into public.zt_health (id) values (1) on conflict (id) do nothing;
alter table public.zt_health enable row level security;
drop policy if exists "health read" on public.zt_health;
create policy "health read" on public.zt_health for select using (true);

-- ---------- Starter posts so the feed is not empty ----------
insert into public.videos (id, owner_id, handle, caption, sound, tone, created_at)
values
  ('v1', 'system', '@zingqueen', 'Monsoon dance break. Rate it 1 to 10!',
   'Dhol Drop Remix - zingqueen', 0, now() - interval '5 hours'),
  ('v2', 'system', '@colormeloud', 'Rainbow outfit check, which colour is your fave?',
   'Sunshine Hook - Nova Beats', 1, now() - interval '4 hours'),
  ('v3', 'system', '@foodiefiesta', 'Street food crawl, part 2. Save this for your next trip',
   'Chai Time Lofi - Mira', 2, now() - interval '3 hours'),
  ('v4', 'system', '@pixelpunjab', 'Three-second glow-up with the sunrise filter',
   'Glow Up Loop - Pixel Sound', 3, now() - interval '2 hours'),
  ('v5', 'system', '@zingcrew', 'Weekend road trip, no plan, all vibes',
   'Open Road - Crew Mix', 0, now() - interval '1 hour')
on conflict (id) do nothing;

-- Optional: a database-side keep-alive with pg_cron (the GitHub Actions job is the main one).
-- create extension if not exists pg_cron;
-- select cron.schedule('zt-keepalive', '0 9 */3 * *', $$update public.zt_health set pinged_at = now() where id = 1$$);
