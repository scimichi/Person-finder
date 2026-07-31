-- Functional + security tests for the Person Finder schema.
-- Every check raises on failure, so a clean run means everything passed.

-- Table privileges are granted by the migration itself, so nothing is set up
-- here on purpose: if a grant were missing, these tests would catch it.
--
-- What makes these tests meaningful is `set role authenticated` below. Every
-- assertion runs as that non-owner role, exactly as PostgREST does in
-- production, so the policies are genuinely enforced rather than bypassed.
-- FORCE is belt-and-braces for the case where the tables' owner is not a
-- superuser; it does not affect the assertions.
alter table public.profiles         force row level security;
alter table public.shares           force row level security;
alter table public.locations        force row level security;
alter table public.location_history force row level security;

\set ON_ERROR_STOP on

do $$
declare
  mom      uuid;
  kid      uuid;
  stranger uuid;
  mom_code text;
  kid_code text;
  v_share  uuid;
  n        int;
  got      record;
  failed   boolean;
begin
  ---------------------------------------------------------------- setup ----
  insert into auth.users (email, raw_user_meta_data)
    values ('mom@example.com', '{"display_name":"Mum"}') returning id into mom;
  insert into auth.users (email, raw_user_meta_data)
    values ('kid@example.com', '{"display_name":"Alex Chen"}') returning id into kid;
  insert into auth.users (email, raw_user_meta_data)
    values ('stranger@example.com', '{"display_name":"Nobody"}') returning id into stranger;

  -- 1. the signup trigger creates a profile with a code
  select count(*) into n from public.profiles;
  if n <> 3 then raise exception 'FAIL 1: expected 3 profiles, got %', n; end if;

  select finder_id into mom_code from public.profiles where id = mom;
  select finder_id into kid_code from public.profiles where id = kid;

  if length(mom_code) <> 7 then
    raise exception 'FAIL 2: finder_id is % chars: %', length(mom_code), mom_code;
  end if;
  if mom_code !~ '^[0-9A-HJKMNP-TV-Z]{7}$' then
    raise exception 'FAIL 3: finder_id has out-of-alphabet chars: %', mom_code;
  end if;
  if mom_code = kid_code then raise exception 'FAIL 4: finder_ids collided'; end if;

  -- display_name came from signup metadata
  perform 1 from public.profiles where id = kid and display_name = 'Alex Chen';
  if not found then raise exception 'FAIL 5: display_name not taken from metadata'; end if;

  -- pin a code containing 0 and 1 so the normaliser can be tested
  update public.profiles set finder_id = '0123ABC' where id = mom;
  mom_code := '0123ABC';

  ------------------------------------------------- kid requests to follow ----
  perform set_config('test.uid', kid::text, false);
  execute 'set role authenticated';

  -- 6. a sloppily typed code still resolves: lowercase, dashes, spaces, and
  --    the letters O/I/L standing in for 0/1
  perform public.request_tracking(' o123-abc ');
  execute 'reset role';

  select id, status into got from public.shares where sharer_id = mom and viewer_id = kid;
  if not found then raise exception 'FAIL 6: request_tracking did not create a share'; end if;
  if got.status <> 'pending' then raise exception 'FAIL 7: expected pending, got %', got.status; end if;
  v_share := got.id;

  ------------------------------------------- nothing leaks before consent ----
  -- 8. kid must not be able to forge a position for mom. The expected failure
  --    is scoped to a nested block so only this statement rolls back.
  perform set_config('test.uid', kid::text, false);
  failed := false;
  begin
    execute 'set role authenticated';
    insert into public.locations (user_id, lat, lng) values (mom, 51.5, -0.12);
  exception when others then
    failed := true;
  end;
  execute 'reset role';
  if not failed then raise exception 'FAIL 8: kid was able to write a location for mom'; end if;

  raise notice 'signup + code + forgery checks passed';
end $$;

-- mom posts her position (as herself)
do $$
declare mom uuid; kid uuid; stranger uuid; n int; v_share uuid; st text;
begin
  select id into mom from auth.users where email = 'mom@example.com';
  select id into kid from auth.users where email = 'kid@example.com';
  select id into stranger from auth.users where email = 'stranger@example.com';
  select id into v_share from public.shares where sharer_id = mom and viewer_id = kid;

  perform set_config('test.uid', mom::text, false);
  execute 'set role authenticated';
  insert into public.locations (user_id, lat, lng, accuracy, battery_level)
    values (mom, 51.5074, -0.1278, 12, 88);
  execute 'reset role';

  -- 9. kid must NOT see it while the share is still pending
  perform set_config('test.uid', kid::text, false);
  execute 'set role authenticated';
  select count(*) into n from public.locations where user_id = mom;
  execute 'reset role';
  if n <> 0 then raise exception 'FAIL 9: location visible before consent (% rows)', n; end if;

  -- 10. mom accepts
  perform set_config('test.uid', mom::text, false);
  execute 'set role authenticated';
  perform public.respond_to_request(v_share, true);
  execute 'reset role';

  select status::text into st from public.shares where id = v_share;
  if st <> 'active' then raise exception 'FAIL 10: expected active, got %', st; end if;

  -- 11. now kid sees her
  perform set_config('test.uid', kid::text, false);
  execute 'set role authenticated';
  select count(*) into n from public.locations where user_id = mom;
  execute 'reset role';
  if n <> 1 then raise exception 'FAIL 11: kid cannot see location after consent'; end if;

  -- 12. the stranger sees nothing, ever
  perform set_config('test.uid', stranger::text, false);
  execute 'set role authenticated';
  select count(*) into n from public.locations;
  if n <> 0 then execute 'reset role'; raise exception 'FAIL 12: stranger read % locations', n; end if;
  select count(*) into n from public.profiles;
  if n <> 1 then execute 'reset role'; raise exception 'FAIL 13: stranger read % profiles (should only see self)', n; end if;
  select count(*) into n from public.tracked_people;
  if n <> 0 then execute 'reset role'; raise exception 'FAIL 14: stranger sees % tracked people', n; end if;
  execute 'reset role';

  -- 15. the view gives kid mom's position and battery
  perform set_config('test.uid', kid::text, false);
  execute 'set role authenticated';
  select count(*) into n from public.tracked_people
    where user_id = mom and lat = 51.5074 and battery_level = 88 and share_status = 'active';
  execute 'reset role';
  if n <> 1 then raise exception 'FAIL 15: tracked_people did not return mom'; end if;

  -- 16. mom sees kid listed as a watcher
  perform set_config('test.uid', mom::text, false);
  execute 'set role authenticated';
  select count(*) into n from public.my_watchers where user_id = kid and share_status = 'active';
  execute 'reset role';
  if n <> 1 then raise exception 'FAIL 16: my_watchers did not return kid'; end if;

  -- 17. breadcrumbs were recorded by the trigger and are visible to kid
  perform set_config('test.uid', kid::text, false);
  execute 'set role authenticated';
  select count(*) into n from public.location_history where user_id = mom;
  execute 'reset role';
  if n < 1 then raise exception 'FAIL 17: no location_history rows'; end if;

  raise notice 'consent + visibility checks passed';
end $$;

-- revocation, re-request, and the error paths
do $$
declare mom uuid; kid uuid; v_share uuid; n int; st text; msg text;
begin
  select id into mom from auth.users where email = 'mom@example.com';
  select id into kid from auth.users where email = 'kid@example.com';
  select id into v_share from public.shares where sharer_id = mom and viewer_id = kid;

  -- 18. mom revokes; kid immediately loses access
  perform set_config('test.uid', mom::text, false);
  execute 'set role authenticated';
  perform public.end_share(v_share);
  execute 'reset role';

  perform set_config('test.uid', kid::text, false);
  execute 'set role authenticated';
  select count(*) into n from public.locations where user_id = mom;
  execute 'reset role';
  if n <> 0 then raise exception 'FAIL 18: kid still sees location after revoke'; end if;

  -- 19. re-requesting after a revoke reopens as pending (not silently active)
  perform set_config('test.uid', kid::text, false);
  execute 'set role authenticated';
  perform public.request_tracking('0123ABC');
  execute 'reset role';

  select status::text into st from public.shares where id = v_share;
  if st <> 'pending' then raise exception 'FAIL 19: re-request gave % not pending', st; end if;

  -- 20. still blocked while pending again
  perform set_config('test.uid', kid::text, false);
  execute 'set role authenticated';
  select count(*) into n from public.locations where user_id = mom;
  execute 'reset role';
  if n <> 0 then raise exception 'FAIL 20: pending re-request leaked location'; end if;

  raise notice 'revocation checks passed';
end $$;

-- error paths, each in its own block so a raise doesn't abort the rest
do $$
declare kid uuid; msg text; ok boolean;
begin
  select id into kid from auth.users where email = 'kid@example.com';
  perform set_config('test.uid', kid::text, false);

  -- 21. own code
  ok := false;
  begin
    execute 'set role authenticated';
    perform public.request_tracking((select finder_id from public.profiles where id = kid));
  exception when others then
    msg := sqlerrm; ok := (msg like '%OWN_CODE%');
  end;
  execute 'reset role';
  if not ok then raise exception 'FAIL 21: own code not rejected (got %)', coalesce(msg,'no error'); end if;

  -- 22. wrong length
  ok := false;
  begin
    execute 'set role authenticated';
    perform public.request_tracking('ABC');
  exception when others then
    msg := sqlerrm; ok := (msg like '%BAD_CODE%');
  end;
  execute 'reset role';
  if not ok then raise exception 'FAIL 22: short code not rejected (got %)', coalesce(msg,'no error'); end if;

  -- 23. well-formed but unassigned code
  ok := false;
  begin
    execute 'set role authenticated';
    perform public.request_tracking('ZZZZZZZ');
  exception when others then
    msg := sqlerrm; ok := (msg like '%NO_SUCH_CODE%');
  end;
  execute 'reset role';
  if not ok then raise exception 'FAIL 23: unknown code not rejected (got %)', coalesce(msg,'no error'); end if;

  raise notice 'error-path checks passed';
end $$;

-- 24. generator produces in-alphabet, unique codes at volume
do $$
declare c text; i int; codes text[] := '{}';
begin
  for i in 1..500 loop
    c := public.generate_finder_id();
    if c !~ '^[0-9A-HJKMNP-TV-Z]{7}$' then
      raise exception 'FAIL 24: generated out-of-alphabet code %', c;
    end if;
    codes := codes || c;
  end loop;
  -- a duplicate in 500 draws from 34e9 would signal a broken RNG
  if (select count(distinct x) from unnest(codes) x) < 495 then
    raise exception 'FAIL 25: generator produced too many duplicates';
  end if;
  raise notice 'generator checks passed';
end $$;

-- 26. pausing sharing hides the last known position, not just future ones
do $$
declare mom uuid; kid uuid; v_share uuid; n int; lat_seen double precision;
begin
  select id into mom from auth.users where email = 'mom@example.com';
  select id into kid from auth.users where email = 'kid@example.com';
  select id into v_share from public.shares where sharer_id = mom and viewer_id = kid;

  -- re-establish an active share (the revocation tests left it pending)
  perform set_config('test.uid', mom::text, false);
  execute 'set role authenticated';
  perform public.respond_to_request(v_share, true);
  execute 'reset role';

  -- kid can see her again
  perform set_config('test.uid', kid::text, false);
  execute 'set role authenticated';
  select count(*) into n from public.locations where user_id = mom;
  execute 'reset role';
  if n <> 1 then raise exception 'FAIL 26: setup — kid should see mom again, saw %', n; end if;

  -- mom pauses sharing
  perform set_config('test.uid', mom::text, false);
  execute 'set role authenticated';
  update public.profiles set sharing_enabled = false where id = mom;
  execute 'reset role';

  -- 27. the stored coordinates are now unreachable
  perform set_config('test.uid', kid::text, false);
  execute 'set role authenticated';
  select count(*) into n from public.locations where user_id = mom;
  if n <> 0 then execute 'reset role'; raise exception 'FAIL 27: paused position still readable'; end if;

  -- 28. the trail is hidden too
  select count(*) into n from public.location_history where user_id = mom;
  if n <> 0 then execute 'reset role'; raise exception 'FAIL 28: paused trail still readable'; end if;

  -- 29. she still appears in the list, but with no coordinates, so the UI can
  --     say "Sharing paused" rather than dropping her silently
  select count(*) into n from public.tracked_people where user_id = mom;
  if n <> 1 then execute 'reset role'; raise exception 'FAIL 29: paused person vanished from list'; end if;
  select lat into lat_seen from public.tracked_people where user_id = mom;
  if lat_seen is not null then
    execute 'reset role'; raise exception 'FAIL 30: paused person still has lat %', lat_seen;
  end if;
  execute 'reset role';

  -- 31. mom can still see her own position while paused
  perform set_config('test.uid', mom::text, false);
  execute 'set role authenticated';
  select count(*) into n from public.locations where user_id = mom;
  execute 'reset role';
  if n <> 1 then raise exception 'FAIL 31: mom cannot see her own location while paused'; end if;

  -- 32. un-pausing restores visibility
  perform set_config('test.uid', mom::text, false);
  execute 'set role authenticated';
  update public.profiles set sharing_enabled = true where id = mom;
  execute 'reset role';

  perform set_config('test.uid', kid::text, false);
  execute 'set role authenticated';
  select count(*) into n from public.locations where user_id = mom;
  execute 'reset role';
  if n <> 1 then raise exception 'FAIL 32: un-pausing did not restore visibility'; end if;

  raise notice 'pause-sharing checks passed';
end $$;

select 'ALL TESTS PASSED' as result;
