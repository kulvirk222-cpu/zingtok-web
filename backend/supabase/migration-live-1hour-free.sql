-- 1-Hour Free Live + Extended Live Upgrade Requests (safe, idempotent migration).
-- Run once in Supabase > SQL Editor.
-- Keeps all existing tables, Gifts, points_ledger, and RLS intact.

-- 1. Table for users who want to go live BEYOND 1 hour via a paid pass / Play Billing / manual owner approval.
-- Users can ONLY read and create their own pending requests; they CANNOT approve themselves.
create table if not exists public.live_upgrade_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text,
  requested_hours int not null default 2 check (requested_hours between 2 and 12),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  payment_ref text,
  created_at timestamptz not null default now()
);

alter table public.live_upgrade_requests enable row level security;

drop policy if exists "upgrade req read own" on public.live_upgrade_requests;
drop policy if exists "upgrade req insert own" on public.live_upgrade_requests;

create policy "upgrade req read own" on public.live_upgrade_requests
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "upgrade req insert own" on public.live_upgrade_requests
  for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending');

-- No update/delete policy for regular users: only service_role / owner dashboard can mark approved/rejected.
grant select, insert on public.live_upgrade_requests to authenticated;
grant select, insert, update, delete on public.live_upgrade_requests to service_role;

-- 2. Note on start_live (60 minutes free):
-- Your live start_live RPC currently lives directly in Supabase (not previously exported to git).
-- To give every user 60 minutes (1 full hour) FREE, open Supabase > Database > Functions > start_live
-- and change the free duration from 30 minutes (1800000 ms) to 60 minutes (3600000 ms).
-- Keep extend_live requiring points (10 points per +30 min) so time beyond 1 hour is user-funded.

-- 3. Recommended free-tier storage migration path:
-- - Current: Supabase Free (1 GB file storage, 5 GB egress + 5 GB cached egress).
-- - When approaching ~800 MB: move video storage to Cloudflare R2 (10 GB free/mo, $0 egress bandwidth).
-- - Keep ENABLE_SERVER_EGRESS=false in Vercel so LiveKit Egress costs stay $0.
