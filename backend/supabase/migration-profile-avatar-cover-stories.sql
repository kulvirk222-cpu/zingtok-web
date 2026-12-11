-- Profile photo, cover photo and note; stories (posts that expire after 24 hours). Applied to the project.
alter table public.profiles
  add column if not exists avatar_url text,
  add column if not exists cover_url text,
  add column if not exists note text check (note is null or char_length(note) <= 60);
alter table public.videos
  add column if not exists story_until bigint;
