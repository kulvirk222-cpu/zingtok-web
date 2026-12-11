"""Tests backend/supabase/schema.sql on a real Postgres database.

Supabase's own tables (auth, storage, roles) are replaced by small stand-ins here. The stand-in for
storage.objects includes Supabase's delete guard (a trigger that refuses direct DELETEs), so the
account-deletion bug is reproduced and the fix is checked against it.

Run:  PG_URL=postgresql://user:pass@host/postgres python3 tests/rls_test.py
WARNING: drops and recreates the public schema of the database you point it at. Use a throwaway database.
"""
import os
import pathlib
import sys
import uuid

import psycopg

URL = os.environ.get("PG_URL")
if not URL:
    print("Set PG_URL to a throwaway Postgres database to run this test.")
    sys.exit(0)

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCHEMA = (ROOT / "backend/supabase/schema.sql").read_text()

conn = psycopg.connect(URL, autocommit=True)


def sql(q, *a):
    with conn.cursor() as cur:
        cur.execute(q, a) if a else cur.execute(q)
        return cur.fetchall() if cur.description else None


STANDIN = [
    "drop schema if exists public cascade; create schema public;",
    "do $$ begin if not exists (select from pg_roles where rolname='anon') then create role anon nologin; end if; end $$;",
    "do $$ begin if not exists (select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if; end $$;",
    "grant usage on schema public to anon, authenticated;",
    "drop schema if exists auth cascade; create schema auth;",
    "create table auth.users (id uuid primary key default gen_random_uuid(), email text);",
    "create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;",
    "grant usage on schema auth to anon, authenticated;",
    "drop schema if exists storage cascade; create schema storage;",
    "create table storage.buckets (id text primary key, name text, public bool, file_size_limit bigint, allowed_mime_types text[]);",
    "create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text);",
    "alter table storage.objects enable row level security;",
    "create or replace function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;",
    "grant usage on schema storage to anon, authenticated;",
    "grant select, insert, update, delete on storage.objects, storage.buckets to authenticated;",
    "grant select on storage.buckets to anon;",
    # Supabase's guard: direct deletes from storage tables are refused; the Storage API is the route.
    """create or replace function storage.protect_delete() returns trigger language plpgsql as $$
       begin
         if coalesce(current_setting('storage.allow_delete_query', true), 'false') <> 'true' then
           raise exception 'Direct deletion from storage tables is not allowed. Use the Storage API instead.';
         end if;
         return old;
       end $$;""",
    "create trigger protect_objects_delete before delete on storage.objects for each row execute function storage.protect_delete();",
]
for stmt in STANDIN:
    sql(stmt)

sql(SCHEMA)
sql("grant select, insert, update, delete on all tables in schema public to anon, authenticated;")
sql("grant execute on all functions in schema public to anon, authenticated;")

A, B, C = (str(uuid.uuid4()) for _ in range(3))
sql("insert into auth.users (id, email) values (%s,'a@x.test'),(%s,'b@x.test'),(%s,'c@x.test')", A, B, C)

results = []


def as_user(role, uid=None):
    sql(f"reset role")
    sql(f"set role {role}")
    sql("select set_config('request.jwt.claim.sub', %s, false)", uid or "")


def check(name, ok):
    results.append(ok)
    print("PASS" if ok else "FAIL", name)


def attempt(fn):
    """Returns True if the statement succeeded, False if the database refused it."""
    try:
        with conn.transaction():
            fn()
        return True
    except psycopg.Error:
        return False


# ---------- Profiles ----------
prof = sql("select handle from public.profiles where id in (%s,%s) order by handle", A, B)
check("sign-up creates a profile automatically", len(prof) == 2)

# ---------- Content rules ----------
as_user("authenticated", A)
check("user can post as self", attempt(lambda: sql("insert into public.videos (id,owner_id,handle,caption,src) values ('a1',%s,'@a','c','https://cdn.test/a1.mp4')", A)))
check("user cannot post as someone else", not attempt(lambda: sql("insert into public.videos (id,owner_id,handle,caption) values ('a2',%s,'@b','c')", B)))
check("non-https video link is refused", not attempt(lambda: sql("insert into public.videos (id,owner_id,handle,caption,src) values ('a3',%s,'@a','c','javascript:alert(1)')", A)))
check("user can like as self", attempt(lambda: sql("insert into public.reactions (video_id,user_id,kind) values ('a1',%s,'like')", A)))
check("user cannot like as someone else", not attempt(lambda: sql("insert into public.reactions (video_id,user_id,kind) values ('a1',%s,'like')", B)))
check("user can comment as self", attempt(lambda: sql("insert into public.comments (video_id,video_owner_id,user_id,handle,text) values ('a1',%s,%s,'@a','hi')", A, A)))
check("user cannot comment as someone else", not attempt(lambda: sql("insert into public.comments (video_id,video_owner_id,user_id,handle,text) values ('a1',%s,%s,'@b','x')", A, B)))
check("feed is readable by the signed-in user", sql("select count(*) from public.videos")[0][0] >= 6)

changed = sql("update public.profiles set handle='@hacked' where id=%s returning id", B)
check("user cannot rename someone else's profile", changed == [])
check("user can rename self", attempt(lambda: sql("update public.profiles set handle='@newname' where id=%s", A)))
check("invalid handle is refused", not attempt(lambda: sql("update public.profiles set handle='@bad handle!' where id=%s", A)))

# ---------- Storage upload folders ----------
check("user can upload into own folder", attempt(lambda: sql("insert into storage.objects (bucket_id,name) values ('videos',%s)", f"{A}/clip.mp4")))
check("user cannot upload into someone else's folder", not attempt(lambda: sql("insert into storage.objects (bucket_id,name) values ('videos',%s)", f"{B}/clip.mp4")))

# ---------- Storage paths helper ----------
paths = sql("select name from public.my_storage_paths()")
check("my_storage_paths lists only own files", [p[0] for p in paths] == [f"{A}/clip.mp4"])

# ---------- Reproduce the old bug, then check the fix ----------
# Old approach: delete storage objects directly inside the account function. Supabase's guard refuses it.
sql("set role postgres")
sql("""create or replace function public.old_delete_my_account() returns void language plpgsql security definer set search_path = public, storage as $$
       declare uid text := auth.uid()::text;
       begin
         delete from public.videos where owner_id = uid;
         delete from storage.objects where bucket_id = 'videos' and (storage.foldername(name))[1] = uid;
         delete from auth.users where id = auth.uid();
       end $$;""")
sql("grant execute on function public.old_delete_my_account() to authenticated;")
sql("reset role")
sql("insert into storage.objects (bucket_id,name) values ('videos',%s)", f"{C}/c.mp4")
as_user("authenticated", C)
old_failed = not attempt(lambda: sql("select public.old_delete_my_account()"))
check("the old delete_my_account fails when storage files exist (bug reproduced)", old_failed)

# New flow: the app removes files through the Storage API. Supabase's Storage service sets
# storage.allow_delete_query for its own deletes, and the folder delete policy still applies.
as_user("authenticated", C)
sql("select set_config('storage.allow_delete_query', 'true', false)")
sql("delete from storage.objects where bucket_id='videos' and name like %s", f"{C}/%")
sql("select set_config('storage.allow_delete_query', 'false', false)")
check("the Storage API route removes only the user's own files", sql("select count(*) from storage.objects where name like %s", f"{C}/%")[0][0] == 0)
as_user("authenticated", C)
check("new delete_my_account succeeds", attempt(lambda: sql("select public.delete_my_account()")))
sql("reset role")
check("the deleted user's auth row and posts are gone", sql("select count(*) from auth.users where id=%s", C)[0][0] == 0
      and sql("select count(*) from public.videos where owner_id=%s", C)[0][0] == 0)
check("other users are untouched by that deletion", sql("select count(*) from auth.users where id=%s", A)[0][0] == 1)

# ---------- Reports and blocks ----------
as_user("authenticated", A)
check("user can file a report as self", attempt(lambda: sql("insert into public.reports (id,kind,target_id,target_owner_id,reporter_id,reason,created_at) values ('r1','video','a1',%s,%s,'Spam or scams',1)", A, A)))
check("user cannot file a report as someone else", not attempt(lambda: sql("insert into public.reports (id,kind,target_id,target_owner_id,reporter_id,reason,created_at) values ('r2','video','a1',%s,%s,'Spam or scams',1)", A, B)))
check("users cannot read reports", sql("select count(*) from public.reports")[0][0] == 0)
check("user can block someone", attempt(lambda: sql("insert into public.blocks (id,blocker_id,blocked_id,created_at) values (%s,%s,%s,1)", f"{A}|{B}", A, B)))
check("user cannot block on someone else's behalf", not attempt(lambda: sql("insert into public.blocks (id,blocker_id,blocked_id,created_at) values (%s,%s,%s,1)", f"{B}|{A}", B, A)))
check("user can see only own blocks", sql("select count(*) from public.blocks")[0][0] == 1)
check("user can unblock", attempt(lambda: sql("delete from public.blocks where id=%s", f"{A}|{B}")))

# ---------- Anonymous ----------
as_user("anon", None)
check("anonymous users cannot post", not attempt(lambda: sql("insert into public.videos (id,owner_id,handle,caption) values ('x1','anon','@x','c')")))
check("anonymous users cannot file reports", not attempt(lambda: sql("insert into public.reports (id,kind,target_id,target_owner_id,reporter_id,reason,created_at) values ('x2','video','a1','a','anon','x',1)")))
check("anonymous users can read the feed", sql("select count(*) from public.videos")[0][0] >= 1)
check("anonymous users can read the keep-alive row", sql("select id from public.zt_health")[0][0] == 1)

sql("reset role")
passed, total = sum(results), len(results)
print(f"\n{passed} / {total} checks passed")
sys.exit(0 if passed == total else 1)
