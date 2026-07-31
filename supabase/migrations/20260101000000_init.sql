-- Person Finder — initial schema
--
-- Model:
--   profiles   one row per account, holds the permanent 7-char Finder ID
--   shares     "sharer_id lets viewer_id see them", requires the sharer to accept
--   locations  one row per user, upserted in place = their live position
--   location_history  append-only breadcrumbs, used to draw a recent trail
--
-- Everything is locked down with RLS: you can only read a location if the
-- person it belongs to has an *active* share pointing at you.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Finder IDs
-- ---------------------------------------------------------------------------

-- Crockford base32: digits 0-9 plus letters minus I, L, O and U. The excluded
-- letters are exactly the ones normalize_finder_id() folds away, so a code read
-- aloud over the phone survives being mis-typed. 32^7 = ~34 billion.
create or replace function public.generate_finder_id()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  candidate text;
  i int;
begin
  loop
    candidate := '';
    for i in 1..7 loop
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where finder_id = candidate);
  end loop;
  return candidate;
end;
$$;

-- Normalises whatever the user typed: strips spaces/dashes, uppercases, and
-- folds the characters people habitually substitute.
create or replace function public.normalize_finder_id(p_input text)
returns text
language sql
immutable
as $$
  select translate(
    upper(regexp_replace(coalesce(p_input, ''), '[^a-zA-Z0-9]', '', 'g')),
    'OIL', '011'
  );
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  finder_id       text unique not null default public.generate_finder_id(),
  display_name    text not null default 'New user',
  accent          text not null default '#2F6BFF',
  sharing_enabled boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create type public.share_status as enum ('pending', 'active', 'declined', 'revoked');

create table public.shares (
  id           uuid primary key default gen_random_uuid(),
  sharer_id    uuid not null references public.profiles(id) on delete cascade, -- whose location
  viewer_id    uuid not null references public.profiles(id) on delete cascade, -- who watches
  status       public.share_status not null default 'pending',
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  unique (sharer_id, viewer_id),
  constraint no_self_share check (sharer_id <> viewer_id)
);

create index shares_viewer_idx on public.shares (viewer_id, status);
create index shares_sharer_idx on public.shares (sharer_id, status);

create table public.locations (
  user_id       uuid primary key references public.profiles(id) on delete cascade,
  lat           double precision not null,
  lng           double precision not null,
  accuracy      double precision,
  heading       double precision,
  speed         double precision,
  altitude      double precision,
  battery_level int,
  is_charging   boolean,
  recorded_at   timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.location_history (
  id          bigserial primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  lat         double precision not null,
  lng         double precision not null,
  recorded_at timestamptz not null default now()
);

create index location_history_idx on public.location_history (user_id, recorded_at desc);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      split_part(coalesce(new.email, 'friend@local'), '@', 1)
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Every position write also drops a breadcrumb, but at most one every two
-- minutes so a stationary phone doesn't fill the table.
create or replace function public.record_location_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.location_history
    where user_id = new.user_id
      and recorded_at > now() - interval '2 minutes'
  ) then
    insert into public.location_history (user_id, lat, lng, recorded_at)
    values (new.user_id, new.lat, new.lng, new.recorded_at);
  end if;
  return new;
end;
$$;

create trigger on_location_written
  after insert or update on public.locations
  for each row execute function public.record_location_history();

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------

-- May the caller see p_target's position?
--
-- Pausing sharing has to hide the *last known* position too, not just stop new
-- ones. Otherwise "Sharing paused" would be a lie: the watcher would still be
-- looking at where that person actually was when they paused.
create or replace function public.can_view(p_target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_target = auth.uid() or exists (
    select 1
      from public.shares s
      join public.profiles p on p.id = s.sharer_id
     where s.sharer_id = p_target
       and s.viewer_id = auth.uid()
       and s.status = 'active'
       and p.sharing_enabled
  );
$$;

-- Weaker: is there any live relationship at all? Used so a pending request can
-- show a name and colour before it's been accepted.
create or replace function public.is_connected(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_other = auth.uid() or exists (
    select 1 from public.shares s
    where s.status in ('pending', 'active')
      and ((s.sharer_id = p_other and s.viewer_id = auth.uid())
        or (s.viewer_id = p_other and s.sharer_id = auth.uid()))
  );
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles         enable row level security;
alter table public.shares           enable row level security;
alter table public.locations        enable row level security;
alter table public.location_history enable row level security;

-- Profiles are never browsable; you see yourself and people you're linked to.
-- Lookup by Finder ID goes through request_tracking() instead, so nobody can
-- enumerate the table hunting for codes.
create policy profiles_select on public.profiles
  for select using (public.is_connected(id));

create policy profiles_update_own on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Read-only from the client. Every status change goes through the RPCs below,
-- which enforce who is allowed to make which transition — so there is
-- deliberately no insert/update policy and no write grant on this table.
create policy shares_select on public.shares
  for select using (viewer_id = auth.uid() or sharer_id = auth.uid());

create policy locations_select on public.locations
  for select using (public.can_view(user_id));

create policy locations_write_own on public.locations
  for insert with check (user_id = auth.uid());

create policy locations_update_own on public.locations
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy location_history_select on public.location_history
  for select using (public.can_view(user_id));

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Ask to follow someone by their Finder ID. Creates a pending request; they
-- have to accept before any coordinates flow.
create or replace function public.request_tracking(p_finder_id text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code   text := public.normalize_finder_id(p_finder_id);
  v_target public.profiles;
  v_share  public.shares;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if length(v_code) <> 7 then
    raise exception 'BAD_CODE';
  end if;

  select * into v_target from public.profiles where finder_id = v_code;
  if not found then
    raise exception 'NO_SUCH_CODE';
  end if;

  if v_target.id = auth.uid() then
    raise exception 'OWN_CODE';
  end if;

  insert into public.shares (sharer_id, viewer_id, status)
  values (v_target.id, auth.uid(), 'pending')
  on conflict (sharer_id, viewer_id) do update
    set status = case
          when shares.status in ('revoked', 'declined') then 'pending'::public.share_status
          else shares.status
        end,
        created_at = case
          when shares.status in ('revoked', 'declined') then now()
          else shares.created_at
        end,
        responded_at = case
          when shares.status in ('revoked', 'declined') then null
          else shares.responded_at
        end
  returning * into v_share;

  return json_build_object(
    'share_id',     v_share.id,
    'status',       v_share.status,
    'user_id',      v_target.id,
    'display_name', v_target.display_name,
    'finder_id',    v_target.finder_id,
    'accent',       v_target.accent
  );
end;
$$;

-- The person being followed accepts or declines.
create or replace function public.respond_to_request(p_share_id uuid, p_accept boolean)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_share public.shares;
begin
  update public.shares
     set status = case when p_accept then 'active'::public.share_status
                       else 'declined'::public.share_status end,
         responded_at = now()
   where id = p_share_id
     and sharer_id = auth.uid()
     and status = 'pending'
  returning * into v_share;

  if not found then
    raise exception 'NO_SUCH_REQUEST';
  end if;

  return json_build_object('share_id', v_share.id, 'status', v_share.status);
end;
$$;

-- Either side can pull the plug at any time.
create or replace function public.end_share(p_share_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_share public.shares;
begin
  update public.shares
     set status = 'revoked', responded_at = now()
   where id = p_share_id
     and (sharer_id = auth.uid() or viewer_id = auth.uid())
  returning * into v_share;

  if not found then
    raise exception 'NO_SUCH_SHARE';
  end if;

  return json_build_object('share_id', v_share.id, 'status', v_share.status);
end;
$$;

-- ---------------------------------------------------------------------------
-- Views
-- ---------------------------------------------------------------------------

-- Everyone I'm allowed to watch, with their latest fix attached.
create or replace view public.tracked_people with (security_invoker = on) as
  select s.id            as share_id,
         s.status        as share_status,
         s.created_at    as share_created_at,
         p.id            as user_id,
         p.finder_id,
         p.display_name,
         p.accent,
         p.sharing_enabled,
         l.lat, l.lng, l.accuracy, l.heading, l.speed,
         l.battery_level, l.is_charging, l.recorded_at
    from public.shares s
    join public.profiles p on p.id = s.sharer_id
    left join public.locations l on l.user_id = p.id
   where s.viewer_id = auth.uid()
     and s.status in ('pending', 'active');

-- People who can watch me, plus anyone waiting on my answer.
create or replace view public.my_watchers with (security_invoker = on) as
  select s.id         as share_id,
         s.status     as share_status,
         s.created_at as share_created_at,
         p.id         as user_id,
         p.finder_id,
         p.display_name,
         p.accent
    from public.shares s
    join public.profiles p on p.id = s.viewer_id
   where s.sharer_id = auth.uid()
     and s.status in ('pending', 'active');

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
--
-- Supabase normally grants these via default privileges, but stating them
-- explicitly means the schema works on a project where those defaults have
-- been tightened. RLS still decides which *rows* are reachable; these grants
-- only decide which tables and columns are reachable at all.

grant usage on schema public to anon, authenticated;

grant select, update on public.profiles         to authenticated;
grant select                on public.shares    to authenticated;
grant select, insert, update on public.locations to authenticated;
grant select                on public.location_history to authenticated;

grant select on public.tracked_people to authenticated;
grant select on public.my_watchers    to authenticated;

grant execute on function public.request_tracking(text)          to authenticated;
grant execute on function public.respond_to_request(uuid, boolean) to authenticated;
grant execute on function public.end_share(uuid)                 to authenticated;

-- Helpers used inside policies; the planner needs them callable by the caller.
grant execute on function public.can_view(uuid)         to authenticated;
grant execute on function public.is_connected(uuid)     to authenticated;
grant execute on function public.normalize_finder_id(text) to authenticated;

-- Nothing is readable anonymously. Signing in is the floor.
revoke all on public.profiles, public.shares, public.locations, public.location_history from anon;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table public.locations;
alter publication supabase_realtime add table public.shares;

-- Realtime delivers the full row so clients can diff positions locally.
alter table public.locations replica identity full;
alter table public.shares    replica identity full;
