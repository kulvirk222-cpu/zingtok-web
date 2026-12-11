-- Applied after the Supabase advisor scan (security + performance).
-- 1. Trigger-only function: nobody should call it directly.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
-- 2. Views: only signed-in users may count a view.
revoke execute on function public.increment_view(text) from anon;
-- 3. Row policies evaluate auth.uid() once per statement, not per row.
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
drop policy if exists "videos insert own" on public.videos;
create policy "videos insert own" on public.videos for insert to authenticated
  with check (owner_id = (select auth.uid())::text);
drop policy if exists "videos delete own" on public.videos;
create policy "videos delete own" on public.videos for delete to authenticated
  using (owner_id = (select auth.uid())::text);
drop policy if exists "reactions insert own" on public.reactions;
create policy "reactions insert own" on public.reactions for insert to authenticated
  with check (user_id = (select auth.uid())::text);
drop policy if exists "reactions delete own" on public.reactions;
create policy "reactions delete own" on public.reactions for delete to authenticated
  using (user_id = (select auth.uid())::text);
drop policy if exists "comments insert own" on public.comments;
create policy "comments insert own" on public.comments for insert to authenticated
  with check (user_id = (select auth.uid())::text);
drop policy if exists "comments delete own" on public.comments;
create policy "comments delete own" on public.comments for delete to authenticated
  using (user_id = (select auth.uid())::text);
drop policy if exists "reports insert own" on public.reports;
create policy "reports insert own" on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid())::text);
drop policy if exists "blocks read own" on public.blocks;
create policy "blocks read own" on public.blocks for select to authenticated
  using (blocker_id = (select auth.uid())::text);
drop policy if exists "blocks insert own" on public.blocks;
create policy "blocks insert own" on public.blocks for insert to authenticated
  with check (blocker_id = (select auth.uid())::text);
drop policy if exists "blocks delete own" on public.blocks;
create policy "blocks delete own" on public.blocks for delete to authenticated
  using (blocker_id = (select auth.uid())::text);
