import { supabase } from './supabase';
import { courseColors } from '../constants/theme';
import { ensureCurrentSemester } from '../storage/storage';
import { toLocalISODate } from '../utils/dates';
import type { Assignment, Course, PlannerChange } from '../types';

// Sample data for "Try the demo" (anonymous sign-in). Called from
// app/_layout.tsx before the tabs mount, so a demo visitor never sees an
// empty account. Inserts go straight through the Supabase client (not
// storage.ts) so each table is a single bulk insert. Besides courses and
// assignments it seeds planner data (plan tasks, work shifts, activity log,
// sync times) — normally written by the outside sync — so the Plan tab
// isn't empty for demo visitors.

// A "YYYY-MM-DD" date n days from today (negative = past). Built with
// toLocalISODate so it's the user's local calendar day (CLAUDE.md gotcha #2),
// which keeps "overdue" / "due today" correct whenever the demo is opened.
function daysFromNow(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return toLocalISODate(d);
}

// A full timestamp at a local clock hour, n days from today. Unlike a
// calendar day (daysFromNow), this is a real instant, so toISOString() is
// correct here: the local Date is built first, then converted to UTC.
function localTimestamp(dayOffset: number, hour: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

// A full timestamp n hours before now.
function hoursAgo(n: number): string {
  return new Date(Date.now() - n * 60 * 60 * 1000).toISOString();
}

const DEMO_COURSES = [
  { name: 'Data Structures', code: 'CS 240', professor: 'Dr. Patel', color: courseColors[0], credits: 4 },
  { name: 'Calculus II', code: 'MATH 152', professor: 'Dr. Nguyen', color: courseColors[1], credits: 5 },
  { name: 'Intro to Psychology', code: 'PSYC 101', professor: 'Prof. Alvarez', color: courseColors[4], credits: 3 },
  { name: 'Technical Writing', code: 'ENGL 290', professor: 'Prof. Kim', color: courseColors[5], credits: 3 },
];

type DemoAssignment = {
  course: string; // matched to a DEMO_COURSES name
  title: string;
  due: number;    // days from today
  priority: Assignment['priority'];
  notes?: string;
  // Only completed assignments carry a grade; incomplete ones stay null.
  grade?: { earned: number; possible: number };
};

const DEMO_ASSIGNMENTS: DemoAssignment[] = [
  // Overdue + due today, so those dashboard sections always have something
  { course: 'Calculus II', title: 'Problem Set 6', due: -2, priority: 'High', notes: 'Sections 8.1–8.3' },
  { course: 'Data Structures', title: 'Linked List Lab', due: 0, priority: 'High' },
  // Upcoming
  { course: 'Technical Writing', title: 'Memo Draft', due: 1, priority: 'Medium' },
  { course: 'Intro to Psychology', title: 'Reading Response 4', due: 3, priority: 'Low' },
  { course: 'Data Structures', title: 'Binary Tree Project', due: 5, priority: 'High', notes: 'Implement insert, delete, and in-order traversal.' },
  { course: 'Calculus II', title: 'Midterm Exam', due: 8, priority: 'High', notes: 'Covers chapters 7–9.' },
  { course: 'Technical Writing', title: 'User Manual Outline', due: 12, priority: 'Medium' },
  { course: 'Intro to Psychology', title: 'Research Summary', due: 15, priority: 'Medium' },
  // Completed (graded) — gives the Grades tab real averages
  { course: 'Data Structures', title: 'Array Warm-up', due: -10, priority: 'Low', grade: { earned: 18, possible: 20 } },
  { course: 'Calculus II', title: 'Problem Set 5', due: -9, priority: 'Medium', grade: { earned: 41, possible: 50 } },
  { course: 'Intro to Psychology', title: 'Chapter 2 Quiz', due: -6, priority: 'Low', grade: { earned: 9, possible: 10 } },
  { course: 'Technical Writing', title: 'Resume Revision', due: -4, priority: 'Medium', grade: { earned: 88, possible: 100 } },
];

// One finished semester, so Past semesters has something to show. Its dates
// are fixed (not relative to today) because they have to match its name.
const DEMO_PAST_SEMESTER = { name: 'Fall 2026', start_date: '2026-08-24', end_date: '2026-12-18' };

type DemoPastCourse = Pick<Course, 'name' | 'professor' | 'color' | 'credits' | 'officialGrade'> & {
  code: string;
  work: { title: string; due: string; earned: number; possible: number }[];
};

const DEMO_PAST_COURSES: DemoPastCourse[] = [
  {
    name: 'Intro to Programming', code: 'CS 140', professor: 'Dr. Rivera', color: courseColors[2], credits: 4,
    officialGrade: null, // 93%: letter comes from the scores
    work: [
      { title: 'Loops Lab', due: '2026-09-18', earned: 19, possible: 20 },
      { title: 'Midterm Exam', due: '2026-10-15', earned: 90, possible: 100 },
      { title: 'Final Project', due: '2026-12-10', earned: 96, possible: 100 },
    ],
  },
  {
    name: 'Calculus I', code: 'MATH 150', professor: 'Dr. Nguyen', color: courseColors[3], credits: 5,
    officialGrade: 'B', // scores give 78% (a C): shows the official grade winning
    work: [
      { title: 'Problem Set 3', due: '2026-09-25', earned: 40, possible: 50 },
      { title: 'Final Exam', due: '2026-12-15', earned: 77, possible: 100 },
    ],
  },
];

type DemoPlanTask = {
  day: number;        // days from today
  title: string;
  assignment: string; // matched to a DEMO_ASSIGNMENTS title; course comes from it
  completed?: boolean;
  rolled?: number;    // times carried over to a later day
  note?: string;
};

// Listed in display order: sort_order is each task's position within its day.
const DEMO_PLAN_TASKS: DemoPlanTask[] = [
  // Past days, already done
  { day: -3, title: 'Outline memo ideas', assignment: 'Memo Draft', completed: true },
  { day: -2, title: 'Review linked list notes', assignment: 'Linked List Lab', completed: true },
  { day: -1, title: 'Write insert and delete', assignment: 'Linked List Lab', completed: true },
  // Today and ahead
  { day: 0, title: 'Finish Problem Set 6', assignment: 'Problem Set 6', rolled: 1 },
  { day: 0, title: 'Test and submit the lab', assignment: 'Linked List Lab' },
  { day: 1, title: 'Proofread and submit memo', assignment: 'Memo Draft' },
  { day: 2, title: 'Read chapter 4', assignment: 'Reading Response 4', note: 'Take notes for the response' },
  { day: 3, title: 'Write reading response', assignment: 'Reading Response 4' },
  { day: 3, title: 'Tree project: insert', assignment: 'Binary Tree Project' },
  { day: 4, title: 'Tree project: delete', assignment: 'Binary Tree Project', note: 'The two-child case is the hard one' },
  { day: 5, title: 'Test traversal and submit', assignment: 'Binary Tree Project' },
  { day: 6, title: 'Midterm review: chapter 7', assignment: 'Midterm Exam' },
  { day: 7, title: 'Midterm review: chapters 8-9', assignment: 'Midterm Exam' },
  { day: 10, title: 'Draft manual outline', assignment: 'User Manual Outline' },
];

// Work shifts: local clock hours (24 h), days from today
const DEMO_SHIFTS: { day: number; start: number; end: number }[] = [
  { day: -2, start: 16, end: 20 },
  { day: 1, start: 17, end: 21 },
  { day: 4, start: 16, end: 20 },
  { day: 6, start: 11, end: 15 },
  { day: 9, start: 17, end: 21 },
];

// Recent activity log entries (show in the Plan tab's "New: …" banner)
const DEMO_CHANGES: { kind: PlannerChange['kind']; message: string; hoursAgo: number }[] = [
  { kind: 'added', message: 'Reading Response 4', hoursAgo: 2 },
  { kind: 'moved', message: 'Binary Tree Project moved back 2 days', hoursAgo: 3 },
];

async function seedPastSemester(userId: string): Promise<void> {
  const { data: semester, error: semesterError } = await supabase
    .from('semesters')
    .insert({ ...DEMO_PAST_SEMESTER, user_id: userId, is_current: false })
    .select('id')
    .single();
  if (semesterError) throw semesterError;

  const { data: courses, error: coursesError } = await supabase
    .from('courses')
    .insert(DEMO_PAST_COURSES.map(c => ({
      name: c.name,
      code: c.code,
      professor: c.professor,
      color: c.color,
      credits: c.credits,
      official_grade: c.officialGrade,
      semester_id: semester.id,
      user_id: userId,
    })))
    .select('id, name');
  if (coursesError) throw coursesError;

  // Match by name rather than trusting the returned row order
  const courseIdByName = new Map((courses ?? []).map(c => [c.name as string, c.id as string]));
  const { error: workError } = await supabase.from('assignments').insert(
    DEMO_PAST_COURSES.flatMap(c => c.work.map(w => ({
      course_id: courseIdByName.get(c.name),
      title: w.title,
      due_date: w.due,
      completed: true,
      points_earned: w.earned,
      points_possible: w.possible,
      user_id: userId,
    }))),
  );
  if (workError) throw workError;
}

export async function seedDemoData(userId: string): Promise<void> {
  // Clear anything left from an earlier, interrupted seed (e.g. the page was
  // reloaded mid-seed, before demo_seeded got set), so a retry can't
  // duplicate rows. Only ever runs for a brand-new anonymous user. Planner
  // tables go first, since plan_tasks reference assignments.
  const { error: clearPlanTasksError } = await supabase
    .from('plan_tasks').delete().eq('user_id', userId);
  if (clearPlanTasksError) throw clearPlanTasksError;
  const { error: clearShiftsError } = await supabase
    .from('work_shifts').delete().eq('user_id', userId);
  if (clearShiftsError) throw clearShiftsError;
  const { error: clearChangesError } = await supabase
    .from('planner_changes').delete().eq('user_id', userId);
  if (clearChangesError) throw clearChangesError;
  const { error: clearMetaError } = await supabase
    .from('planner_meta').delete().eq('user_id', userId);
  if (clearMetaError) throw clearMetaError;
  const { error: clearAssignmentsError } = await supabase
    .from('assignments').delete().eq('user_id', userId);
  if (clearAssignmentsError) throw clearAssignmentsError;
  const { error: clearCoursesError } = await supabase
    .from('courses').delete().eq('user_id', userId);
  if (clearCoursesError) throw clearCoursesError;
  // After courses: a semester that still has courses can't be deleted
  const { error: clearSemestersError } = await supabase
    .from('semesters').delete().eq('user_id', userId);
  if (clearSemestersError) throw clearSemestersError;

  await seedPastSemester(userId);
  const semester = await ensureCurrentSemester();

  const { data: courses, error: coursesError } = await supabase
    .from('courses')
    .insert(DEMO_COURSES.map(c => ({ ...c, user_id: userId, semester_id: semester.id })))
    .select('id, name');
  if (coursesError) throw coursesError;

  // Look courses up by name rather than trusting the returned row order.
  const courseIdByName = new Map((courses ?? []).map(c => [c.name as string, c.id as string]));

  const rows = DEMO_ASSIGNMENTS.map(a => {
    const courseId = courseIdByName.get(a.course);
    if (!courseId) throw new Error(`Demo seed: course "${a.course}" was not created.`);
    return {
      course_id: courseId,
      title: a.title,
      due_date: daysFromNow(a.due),
      priority: a.priority,
      completed: !!a.grade,
      notes: a.notes ?? null,
      points_earned: a.grade?.earned ?? null,
      points_possible: a.grade?.possible ?? null,
      user_id: userId,
    };
  });

  const { data: assignments, error: assignmentsError } = await supabase
    .from('assignments')
    .insert(rows)
    .select('id, title, course_id');
  if (assignmentsError) throw assignmentsError;

  // Same idea as courses: match plan tasks to assignments by title, not row order.
  const assignmentByTitle = new Map(
    (assignments ?? []).map(a => [a.title as string, { id: a.id as string, courseId: a.course_id as string | null }]),
  );

  // sort_order = position within the day, counted in DEMO_PLAN_TASKS order
  const nextSortOrder = new Map<number, number>();
  const taskRows = DEMO_PLAN_TASKS.map(t => {
    const assignment = assignmentByTitle.get(t.assignment);
    if (!assignment) throw new Error(`Demo seed: assignment "${t.assignment}" was not created.`);
    const sortOrder = nextSortOrder.get(t.day) ?? 0;
    nextSortOrder.set(t.day, sortOrder + 1);
    return {
      user_id: userId,
      course_id: assignment.courseId,
      assignment_id: assignment.id,
      plan_date: daysFromNow(t.day), // calendar day — gotcha #2
      title: t.title,
      note: t.note ?? null,
      sort_order: sortOrder,
      rolled_count: t.rolled ?? 0,
      completed: !!t.completed,
    };
  });

  const { error: tasksError } = await supabase.from('plan_tasks').insert(taskRows);
  if (tasksError) throw tasksError;

  const { error: shiftsError } = await supabase.from('work_shifts').insert(
    DEMO_SHIFTS.map(s => ({
      user_id: userId,
      title: 'Campus Library',
      starts_at: localTimestamp(s.day, s.start),
      ends_at: localTimestamp(s.day, s.end),
      source: 'demo',
    })),
  );
  if (shiftsError) throw shiftsError;

  const { error: changesError } = await supabase.from('planner_changes').insert(
    DEMO_CHANGES.map(c => ({
      user_id: userId,
      kind: c.kind,
      message: c.message,
      happened_at: hoursAgo(c.hoursAgo),
    })),
  );
  if (changesError) throw changesError;

  const syncedAt = hoursAgo(2);
  const { error: metaError } = await supabase.from('planner_meta').insert({
    user_id: userId,
    coursework_synced_at: syncedAt,
    sling_synced_at: syncedAt,
    plan_made_at: syncedAt,
  });
  if (metaError) throw metaError;

  // Must stay LAST: marks the account as seeded. This also fires
  // onAuthStateChange (USER_UPDATED) with the updated user, which clears the
  // layout's spinner — so everything above has to be inserted first.
  const { error: userError } = await supabase.auth.updateUser({ data: { demo_seeded: true } });
  if (userError) throw userError;
}
