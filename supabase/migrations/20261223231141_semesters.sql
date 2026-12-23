-- Semesters: each course belongs to one, and each user has at most one current.

-- --- semesters ---
create table public.semesters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  start_date date,
  end_date date,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  -- Passes when either date is null, so dates stay optional
  constraint semesters_dates_in_order check (end_date >= start_date)
);

create index semesters_user_id_idx on public.semesters(user_id);

-- At most ONE current semester per user, enforced by the database
create unique index semesters_one_current_per_user_idx
  on public.semesters(user_id) where is_current;

-- Same rules as courses. Anonymous demo users are 'authenticated', so they
-- work too. (select auth.uid()) runs once per query instead of once per row.
alter table public.semesters enable row level security;

create policy "Users can view own semesters" on public.semesters
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own semesters" on public.semesters
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own semesters" on public.semesters
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own semesters" on public.semesters
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- --- courses ---
alter table public.courses
  -- no action: a semester that still has courses can't be deleted. Unlike
  -- restrict, it checks at the end, so deleting a user (which cascades to
  -- both tables) isn't blocked.
  add column semester_id uuid references public.semesters(id) on delete no action,
  add column credits numeric not null default 3
    check (credits > 0 and credits <= 12),
  add column official_grade text
    check (official_grade in ('A', 'B', 'C', 'D', 'F'));

create index courses_semester_id_idx on public.courses(semester_id);

-- --- Backfill: everything that exists today is Fall 2026 ---
insert into public.semesters (user_id, name, is_current)
select distinct user_id, 'Fall 2026', true from public.courses;

update public.courses c
set semester_id = s.id
from public.semesters s
where s.user_id = c.user_id and s.is_current;

-- --- Default semester for courses inserted without one ---
-- The planner's scheduled tasks (and a future Moodle sync) insert by SQL and
-- don't know about semesters. Uses new.user_id, not auth.uid(), because those
-- inserts have no logged-in user.
create function public.set_course_semester()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.semester_id is null then
    select s.id into new.semester_id
    from public.semesters s
    where s.user_id = new.user_id and s.is_current;
  end if;
  return new;
end;
$$;

create trigger courses_set_semester
  before insert on public.courses
  for each row execute function public.set_course_semester();

-- --- Switch semesters atomically ---
-- A function runs in one transaction: if the insert fails, the update is
-- undone too, so there are never zero or two current semesters.
create function public.start_new_semester(p_name text, p_start date, p_end date)
returns public.semesters
language plpgsql
security invoker            -- RLS still applies
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_row public.semesters;
begin
  if v_user is null then
    raise exception 'Not signed in';
  end if;

  update public.semesters
  set is_current = false
  where user_id = v_user and is_current;

  insert into public.semesters (user_id, name, start_date, end_date, is_current)
  values (v_user, btrim(p_name), p_start, p_end, true)
  returning * into v_row;

  return v_row;
end;
$$;

-- Supabase grants execute to everyone by default; only signed-in users need it
revoke execute on function public.start_new_semester(text, date, date) from public, anon;
grant execute on function public.start_new_semester(text, date, date) to authenticated;
