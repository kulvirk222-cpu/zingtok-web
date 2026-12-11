-- Steps 3-5. Applied to the project via migration "story_inbox_settings_privacy".
-- Private account: profiles.is_private; its posts are visible to owner and followers only.
-- Profile views (30 days): function profile_viewers(p_days), owner only.
alter table public.profiles add column if not exists is_private boolean not null default false;
-- See the migration for the full videos policy and the profile_viewers() function.
