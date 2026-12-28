-- Moodle sync: the database side. The Edge Function (supabase/functions/
-- sync-moodle) fetches and parses each feed, then hands the result over here,
-- so every change for a user happens in one transaction or not at all.

create extension if not exists pg_net with schema extensions;

-- When a sync last started. Used for the "Sync now" limit.
alter table private.calendar_links add column last_attempt_at timestamptz;

-- --- Deleted items stay deleted ---
-- Private like calendar_links: only the functions below use it.
create table private.dismissed_synced_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  external_id text not null,
  dismissed_at timestamptz not null default now(),
  primary key (user_id, external_id)
);
alter table private.dismissed_synced_items enable row level security;
revoke all on private.dismissed_synced_items from public, anon, authenticated, service_role;

-- Remembers a Moodle item only when its owner deletes it. The sync job and the
-- outside planner have no signed-in user, so auth.uid() is null for them.
create function private.remember_dismissed_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.source = 'moodle' and old.external_id is not null and auth.uid() = old.user_id then
    -- "from auth.users": when the whole account is being deleted the user is
    -- already gone, and inserting would fail and block the deletion.
    insert into private.dismissed_synced_items (user_id, external_id)
    select u.id, old.external_id from auth.users u where u.id = old.user_id
    on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function private.remember_dismissed_item()
  from public, anon, authenticated, service_role;

create trigger assignments_remember_dismissed
  after delete on public.assignments
  for each row execute function private.remember_dismissed_item();

-- --- Reader: the only way to get links out ---
-- One user ("Sync now", with a time limit), or everyone, which also needs the
-- cron secret. Marks the links as attempted, so two calls can't take the same one.
create function public.sync_claim_links(p_user_id uuid default null, p_cron_secret text default null)
returns table (
  user_id uuid,
  url text,                 -- SECRET. null when the user has to wait
  term text,
  link_updated_at timestamptz,
  semester_id uuid,
  semester_name text,
  wait_seconds int
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_is_cron boolean := false;
begin
  if p_cron_secret is not null then
    v_is_cron := coalesce(p_cron_secret = (
      select s.decrypted_secret from vault.decrypted_secrets s
      where s.name = 'sync_moodle_cron_secret'
    ), false);
  end if;
  if not v_is_cron and (p_cron_secret is not null or p_user_id is null) then
    raise exception 'Not allowed';
  end if;

  return query
  with due as (
    select l.user_id
    from private.calendar_links l
    where l.provider = 'moodle'
      and case
        -- Everyone: skip links tried in the last hour. The function calls this
        -- again until none are left.
        when p_user_id is null then
          l.last_attempt_at is null or l.last_attempt_at < now() - interval '1 hour'
        when l.user_id <> p_user_id then false
        when v_is_cron then true
        -- Sync now: every 2 minutes. A link saved since the last try only
        -- waits 10 seconds, so connecting can sync right away.
        else l.last_attempt_at is null or l.last_attempt_at < now() -
          case when l.updated_at > l.last_attempt_at
            then interval '10 seconds' else interval '2 minutes' end
      end
    order by l.last_attempt_at nulls first
    limit 40
    for update skip locked
  ), claimed as (
    update private.calendar_links l
    set last_attempt_at = now()
    from due
    where l.user_id = due.user_id and l.provider = 'moodle'
    returning l.user_id, l.url, l.term, l.updated_at
  )
  select c.user_id, c.url, c.term, c.updated_at, s.id, s.name, 0
  from claimed c
  left join public.semesters s on s.user_id = c.user_id and s.is_current;

  -- Connected but too soon: say how long to wait, without the link
  if not found and p_user_id is not null then
    return query
    select l.user_id, null::text, l.term, l.updated_at, null::uuid, null::text,
      greatest(1, ceil(extract(epoch from l.last_attempt_at - now() +
        case when l.updated_at > l.last_attempt_at
          then interval '10 seconds' else interval '2 minutes' end)))::int
    from private.calendar_links l
    where l.user_id = p_user_id and l.provider = 'moodle';
  end if;
end;
$$;

-- --- Writer: saves one user's result ---
-- Returns 'saved', or 'ignored' if the link was replaced or removed, or a new
-- semester was started, since the link was read.
-- p_items: [{ids, title, due_at, notes, item_type, priority, course_code, add}]
--   ids = external ids that mean this item, best one first
--   add = false for items that already ended: update them, never add them
-- p_feed_ids: every external id in the feed, including skipped events
create function public.sync_save_result(
  p_user_id uuid,
  p_link_updated_at timestamptz,
  p_semester_id uuid,
  p_error text,
  p_items jsonb,
  p_feed_ids text[]
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_term text;
  v_today date := (now() at time zone 'America/Chicago')::date;
  v_item record;
  v_row_id uuid;
  v_due_date date;
  v_course uuid;
  v_key text;
begin
  -- Locks the link, so two syncs of one user can't overlap here
  select l.term into v_term
  from private.calendar_links l
  where l.user_id = p_user_id and l.provider = 'moodle' and l.updated_at = p_link_updated_at
  for update;
  if not found then return 'ignored'; end if;

  -- last_synced_at and the counts keep describing the last sync that worked
  if p_error is not null then
    update private.calendar_links
    set last_status = 'error', last_error = left(p_error, 200)
    where user_id = p_user_id and provider = 'moodle';
    return 'saved';
  end if;

  perform 1 from public.semesters s
  where s.id = p_semester_id and s.user_id = p_user_id and s.is_current
  for share;
  if not found then return 'ignored'; end if;

  for v_item in
    select * from jsonb_to_recordset(p_items) as x(
      ids text[], title text, due_at timestamptz, notes text, item_type text,
      priority text, course_code text, add boolean)
  loop
    v_due_date := (v_item.due_at at time zone 'America/Chicago')::date;

    select a.id into v_row_id
    from public.assignments a
    where a.user_id = p_user_id and a.source = 'moodle' and a.external_id = any (v_item.ids)
    order by a.external_id = v_item.ids[1] desc
    limit 1;

    if found then
      -- Only the due date. Everything else belongs to the user.
      update public.assignments a
      set due_at = v_item.due_at, due_date = v_due_date
      where a.id = v_row_id
        and (a.due_at is distinct from v_item.due_at or a.due_date <> v_due_date)
        and (a.course_id is null or exists (
          select 1 from public.courses c
          where c.id = a.course_id and c.semester_id = p_semester_id));
      continue;
    end if;

    continue when not v_item.add or exists (
      select 1 from private.dismissed_synced_items d
      where d.user_id = p_user_id and d.external_id = any (v_item.ids));

    -- Course: by code, or by a name that starts with it, because courses added
    -- in the app have no code. This semester only.
    v_course := null;
    if v_item.course_code is not null then
      v_key := regexp_replace(upper(v_item.course_code), '[^A-Z0-9]', '', 'g');
      select c.id into v_course
      from public.courses c
      where c.user_id = p_user_id and c.semester_id = p_semester_id
        and (regexp_replace(upper(coalesce(c.code, '')), '[^A-Z0-9]', '', 'g') = v_key
          or (coalesce(c.code, '') = ''
            and regexp_replace(upper(c.name), '[^A-Z0-9]', '', 'g') ~ ('^' || v_key || '([^0-9]|$)')))
      order by coalesce(c.code, '') <> '' desc, c.id
      limit 1;

      if v_course is null then
        insert into public.courses (user_id, semester_id, name, code, color)
        values (p_user_id, p_semester_id, v_item.course_code, v_item.course_code,
          -- First palette color this semester doesn't use yet, else the first.
          -- Same list as courseColors in constants/theme.ts: change both.
          coalesce((
            select p.color
            from unnest(array['#4A90E2', '#E74C3C', '#2ECC71', '#F39C12', '#9B59B6', '#1ABC9C'])
              with ordinality as p(color, n)
            where not exists (
              select 1 from public.courses c
              where c.user_id = p_user_id and c.semester_id = p_semester_id
                and upper(c.color) = p.color)
            order by p.n
            limit 1), '#4A90E2'))
        returning id into v_course;
      end if;
    end if;

    insert into public.assignments (
      user_id, course_id, title, due_date, due_at, priority, notes, item_type, source, external_id)
    values (
      p_user_id, v_course, v_item.title, v_due_date, v_item.due_at, v_item.priority,
      v_item.notes, v_item.item_type, 'moodle', v_item.ids[1])
    on conflict (user_id, external_id) do nothing;
  end loop;

  -- Gone from Moodle: remove it unless it's finished or scored. Only this
  -- term's items, only inside the 60 days the feed covers, and never when the
  -- feed came back with no events.
  if cardinality(p_feed_ids) > 0 then
    delete from public.assignments a
    where a.user_id = p_user_id
      and a.source = 'moodle'
      and a.external_id like 'moodle:%@classes.cs.siue.edu/' || v_term
      and a.external_id <> all (p_feed_ids)
      and a.due_date between v_today and v_today + 58
      and not a.completed
      and a.points_earned is null
      and (a.course_id is null or exists (
        select 1 from public.courses c
        where c.id = a.course_id and c.semester_id = p_semester_id));
  end if;

  update private.calendar_links
  set last_status = 'ok',
      last_error = null,
      last_synced_at = now(),
      last_item_count = (
        select count(*) from jsonb_array_elements(p_items) i where (i->>'add')::boolean),
      last_course_count = (
        select count(distinct i->>'course_code') from jsonb_array_elements(p_items) i
        where (i->>'add')::boolean)
  where user_id = p_user_id and provider = 'moodle';
  return 'saved';
end;
$$;

-- Only the Edge Function's server role may call these two
revoke execute on function public.sync_claim_links(uuid, text) from public, anon, authenticated;
revoke execute on function public.sync_save_result(uuid, timestamptz, uuid, text, jsonb, text[])
  from public, anon, authenticated;
grant execute on function public.sync_claim_links(uuid, text) to service_role;
grant execute on function public.sync_save_result(uuid, timestamptz, uuid, text, jsonb, text[])
  to service_role;

-- --- Every 6 hours ---
-- The secret is generated here and stays in Vault. The job reads it when it
-- runs, so it isn't in this file or in the job's own text.
select vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'hex'),
  'sync_moodle_cron_secret',
  'Lets the sync-moodle cron job sync every connected user'
);

select cron.schedule('sync-moodle', '17 */6 * * *', $$
  select net.http_post(
    url := 'https://duigpgubxnkkuizvehlo.supabase.co/functions/v1/sync-moodle',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets
                        where name = 'sync_moodle_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000);
$$);
