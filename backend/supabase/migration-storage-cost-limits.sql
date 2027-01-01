-- Low-cost storage guardrails for ZingTok on Supabase Free tier (1 GB storage, 5 GB egress + 5 GB cached egress).
-- Safe to run multiple times in Supabase > SQL Editor.

-- 1. Lower videos bucket max file size from 60 MB to 25 MB per file and allow WebP thumbnails/photos.
update storage.buckets
set
  file_size_limit = 26214400, -- 25 MB
  allowed_mime_types = array['video/mp4', 'video/webm', 'video/quicktime', 'image/jpeg', 'image/png', 'image/webp']
where id = 'videos';

-- 2. Owner check query: inspect total storage used in MB (run manually anytime).
-- select round(sum((metadata->>'size')::bigint) / 1048576.0, 2) as total_mb, count(*) as file_count
-- from storage.objects where bucket_id = 'videos';

-- 3. Owner check query: find largest files so you can prune or review before hitting the 1 GB free cap.
-- select name, round((metadata->>'size')::bigint / 1048576.0, 2) as size_mb, created_at
-- from storage.objects where bucket_id = 'videos'
-- order by (metadata->>'size')::bigint desc nulls last limit 20;

-- 4. Optional unique guard to prevent duplicate live replay rows on concurrent webhook + sync calls
-- (only apply if you save one video row per live_session_id; skip when using multi-part client recordings).
-- create unique index if not exists videos_single_live_idx on public.videos (live_session_id) where live_session_id is not null;
