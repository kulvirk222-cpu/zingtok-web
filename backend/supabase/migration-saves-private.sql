-- Step 2: private posts (owner only), saved posts table, and the visibility rule. Applied to the project.
-- Full SQL applied via migration "saves_and_private_posts".
alter table public.videos add column if not exists is_private boolean not null default false;
create table if not exists public.saves (user_id text not null, video_id text not null, created_at bigint not null, primary key (user_id, video_id));
-- RLS: saves are readable, insertable and deletable by their owner only. Private posts: owner only.
