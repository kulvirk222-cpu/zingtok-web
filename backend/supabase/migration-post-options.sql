-- Step A: post options (comments off, hide likes, location, tagged people, scheduled time). Applied to the project.
alter table public.videos
  add column if not exists comments_off boolean not null default false,
  add column if not exists hide_likes boolean not null default false,
  add column if not exists location text check (location is null or char_length(location) <= 80),
  add column if not exists tagged_users text[] not null default '{}',
  add column if not exists publish_at bigint;
