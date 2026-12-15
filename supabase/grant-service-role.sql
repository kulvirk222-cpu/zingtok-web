-- Gives the server role (service_role) access to the app tables, so the live recording server code can read and write.
-- service_role bypasses Row Level Security for server code only. App users still follow the RLS rules.
-- Run once in Supabase > SQL Editor. It only grants service_role; it does not open anything to anon or authenticated.

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select, update on all sequences in schema public to service_role;

-- New tables created later get the same access automatically.
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select, update on sequences to service_role;

-- Check (each should return true):
select
  has_table_privilege('service_role', 'public.live_sessions', 'SELECT') as live_sessions_select,
  has_table_privilege('service_role', 'public.live_sessions', 'UPDATE') as live_sessions_update,
  has_table_privilege('service_role', 'public.videos', 'INSERT') as videos_insert,
  has_table_privilege('service_role', 'public.videos', 'DELETE') as videos_delete,
  has_table_privilege('service_role', 'public.profiles', 'SELECT') as profiles_select;
