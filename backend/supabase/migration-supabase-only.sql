-- Applied to the ZingTok Supabase project: removes the need for Firebase and Cloudinary.
-- Adds view counts, JPEG thumbnails in the videos bucket, and real-time on videos, reactions, comments.

alter table public.videos add column if not exists view_count integer not null default 0;

update storage.buckets
set allowed_mime_types = array['video/mp4', 'video/webm', 'video/quicktime', 'image/jpeg', 'image/png']
where id = 'videos';

create or replace function public.increment_view(vid text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.videos set view_count = view_count + 1 where id = vid
$$;

revoke all on function public.increment_view(text) from public;
grant execute on function public.increment_view(text) to anon, authenticated;

do $$
begin
  alter publication supabase_realtime add table public.videos, public.reactions, public.comments;
exception when duplicate_object then
  null;
end $$;

-- Table privileges. The earlier schema did not grant these, so the app got "permission denied".
-- Row Level Security still decides which rows each role may touch.
-- Anonymous visitors: read only. Signed-in users: write, limited by the row policies.
grant select on public.profiles, public.videos, public.reactions, public.comments, public.zt_health, public.video_stats to anon, authenticated;
grant insert, update, delete on public.profiles, public.videos, public.reactions, public.comments to authenticated;
grant insert on public.reports to authenticated;
grant select, insert, delete on public.blocks to authenticated;
