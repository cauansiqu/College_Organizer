-- Calendar links (Moodle now, Blackboard later). A link works like a password
-- for reading someone's deadlines, so it can be saved but never read back
-- through the API.

-- --- Private schema ---
-- Not exposed by the API, and no API role may use it. Never add it to
-- "Exposed schemas" in the dashboard.
create schema private;
revoke all on schema private from public, anon, authenticated, service_role;

-- Enums instead of CHECK constraints on purpose: when a CHECK fails, Postgres
-- logs the whole row, which would put the link in the logs.
create type private.calendar_provider as enum ('moodle', 'blackboard');
create type private.sync_status as enum ('never', 'ok', 'error');

create table private.calendar_links (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider private.calendar_provider not null,
  url text not null,                    -- SECRET: never return or log it
  term text,                            -- Moodle site path, e.g. 'fall-2026'
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),   -- when the link was last set
  -- Written by the sync job
  last_synced_at timestamptz,
  last_status private.sync_status not null default 'never',
  last_error varchar(200),              -- short and safe to show; never the link
  last_item_count int,
  last_course_count int,
  primary key (user_id, provider)
);

-- Second lock: even if someone grants access by mistake, RLS with no policies
-- returns nothing.
alter table private.calendar_links enable row level security;
revoke all on private.calendar_links from public, anon, authenticated, service_role;

-- --- Shared check ---
-- The caller's id, or an error for signed-out and demo users. Reads the table
-- instead of the token, so a deleted user's old token is refused too.
create function private.require_real_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if not exists (
    select 1 from auth.users where id = v_user and is_anonymous is false
  ) then
    raise exception 'Sign in with an account to connect calendars';
  end if;
  return v_user;
end;
$$;

revoke execute on function private.require_real_user()
  from public, anon, authenticated, service_role;

-- --- Save or replace the Moodle link ---
-- Same rules as parseMoodleLink() in utils/moodle.ts: change both together.
-- Errors never include the link, because error messages are logged.
create function public.set_moodle_link(p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_real_user();
  v_parts text[];
  v_userids text[];
  v_tokens text[];
begin
  -- The whole link must match: https, this exact host, one term folder, and
  -- the export page. [1] = term, [2] = everything after the "?"
  if length(p_url) <= 2000 then
    v_parts := regexp_match(
      regexp_replace(p_url, '^\s+|\s+$', '', 'g'),
      '^https://classes\.cs\.siue\.edu/((?:spring|summer|fall)-20[0-9]{2})/calendar/export_execute\.php\?([^#[:space:]]+)$'
    );
  end if;

  if v_parts is not null then
    select array_agg(substr(p, 8)) filter (where p like 'userid=%'),
           array_agg(substr(p, 11)) filter (where p like 'authtoken=%')
    into v_userids, v_tokens
    from unnest(string_to_array(v_parts[2], '&')) as p;
  end if;

  -- Exactly one of each. "is not true" also catches nulls.
  if (cardinality(v_userids) = 1 and v_userids[1] ~ '^[0-9]{1,10}$'
      and cardinality(v_tokens) = 1 and v_tokens[1] ~ '^[0-9a-fA-F]{40}$') is not true
  then
    raise exception 'That is not a valid Moodle calendar link';
  end if;

  -- Rebuilt from the checked parts, so nothing else in the link is stored
  insert into private.calendar_links (user_id, provider, url, term)
  values (
    v_user,
    'moodle',
    'https://classes.cs.siue.edu/' || v_parts[1] || '/calendar/export_execute.php'
      || '?userid=' || v_userids[1] || '&authtoken=' || lower(v_tokens[1])
      || '&preset_what=all&preset_time=recentupcoming',
    v_parts[1]
  )
  on conflict (user_id, provider) do update
  set url = excluded.url,
      term = excluded.term,
      updated_at = now(),
      -- A new link starts over: the old results aren't about it
      last_synced_at = null,
      last_status = 'never',
      last_error = null,
      last_item_count = null,
      last_course_count = null;
end;
$$;

-- --- Disconnect: deletes the link. Synced assignments are not touched. ---
create function public.disconnect_calendar(p_provider text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_real_user();
begin
  delete from private.calendar_links
  where user_id = v_user and provider::text = p_provider;
end;
$$;

-- --- Status for the app. NEVER add url to this. ---
-- One row per connected provider; no row means not connected.
create function public.get_calendar_connections()
returns table (
  provider text,
  connected boolean,
  term text,
  last_synced_at timestamptz,
  last_status text,
  last_error text,
  last_item_count int,
  last_course_count int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_real_user();
begin
  return query
  select l.provider::text, true, l.term, l.last_synced_at, l.last_status::text,
         l.last_error::text, l.last_item_count, l.last_course_count
  from private.calendar_links l
  where l.user_id = v_user;
end;
$$;

revoke execute on function public.set_moodle_link(text) from public, anon, service_role;
revoke execute on function public.disconnect_calendar(text) from public, anon, service_role;
revoke execute on function public.get_calendar_connections() from public, anon, service_role;
grant execute on function public.set_moodle_link(text) to authenticated;
grant execute on function public.disconnect_calendar(text) to authenticated;
grant execute on function public.get_calendar_connections() to authenticated;
