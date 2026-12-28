-- SIUE-only sign-up, account deletion, and weekly cleanup of old demo users.

-- --- 1. SIUE-only sign-up ---
-- The one server-side definition of "a SIUE email". Anchored at both ends and
-- only one @, so subdomains and look-alikes fail. Keep in step with
-- isSiueEmail() in utils/email.ts.
create function public.is_siue_email(p_email text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(lower(btrim(p_email)) ~ '^[^@[:space:]]+@siue\.edu$', false);
$$;

-- "Before User Created" auth hook. Runs only when a NEW user is created, so
-- existing accounts are never checked. Must also be turned on in the
-- dashboard (Authentication > Hooks).
create function public.hook_siue_only_signup(event jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_email text := coalesce(event->'user'->>'email', '');
  v_phone text := coalesce(event->'user'->>'phone', '');
begin
  -- Demo visitors: anonymous sign-ins have no email and no phone, and email
  -- sign-ups always have an email. Doesn't rely on is_anonymous, so the demo
  -- keeps working if that field is ever missing from the event.
  if v_email = '' and v_phone = '' then
    return '{}'::jsonb;
  end if;

  if public.is_siue_email(v_email) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Use your @siue.edu email. College Organizer is only for SIUE students right now.'
  ));
end;
$$;

-- Only the auth server may run these. service_role is listed because Supabase
-- grants it execute on every new function by default.
revoke execute on function public.is_siue_email(text)
  from public, anon, authenticated, service_role;
revoke execute on function public.hook_siue_only_signup(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.is_siue_email(text) to supabase_auth_admin;
grant execute on function public.hook_siue_only_signup(jsonb) to supabase_auth_admin;

-- --- 2. Same rule when a demo user adds an email ---
-- updateUser({ email }) turns an anonymous user into a permanent one without
-- creating a user, so the hook above never runs. The app doesn't do this, but
-- anyone can call the API directly.
create function public.enforce_siue_email_for_demo_users()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (coalesce(new.email, '') <> '' and not public.is_siue_email(new.email))
     or (coalesce(new.email_change, '') <> '' and not public.is_siue_email(new.email_change))
  then
    raise exception 'Use your @siue.edu email. College Organizer is only for SIUE students right now.';
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_siue_email_for_demo_users()
  from public, anon, authenticated, service_role;

-- The WHEN clause keeps this away from real accounts and normal sign-ins
create trigger demo_users_siue_email_only
  before update on auth.users
  for each row
  when (
    old.is_anonymous
    and (new.email is distinct from old.email
         or new.email_change is distinct from old.email_change)
  )
  execute function public.enforce_siue_email_for_demo_users();

-- --- 3. Delete my account ---
-- security definer because users have no rights on auth.users. It takes no
-- arguments, so a caller can only ever delete themselves. Every app table
-- goes with the user (on delete cascade), in one transaction. Photos are
-- removed first by the app: storage files can't be deleted with SQL.
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Not signed in';
  end if;

  delete from auth.users
  where id = v_user and is_anonymous is false;

  if not found then
    raise exception 'This account can''t be deleted';
  end if;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon, service_role;
grant execute on function public.delete_my_account() to authenticated;

-- --- 4. Weekly demo cleanup ---
create extension pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- pg_cron uses UTC: Sunday 09:00 = 3 AM Central in winter, 4 AM in summer
select cron.schedule(
  'delete-old-demo-users',
  '0 9 * * 0',
  $$delete from auth.users
    where is_anonymous is true
      and created_at < now() - interval '7 days'$$
);
