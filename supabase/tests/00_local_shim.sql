-- Minimal stand-ins for the pieces Supabase provides, so the real migration
-- can be executed unmodified against a vanilla Postgres.

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb
);

-- Supabase derives auth.uid() from the JWT. Here it reads a GUC that the test
-- harness sets, which lets us impersonate different users.
create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('test.uid', true), '')::uuid;
$$;

create publication supabase_realtime;

-- Roles referenced by Supabase policies/grants.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
end $$;
