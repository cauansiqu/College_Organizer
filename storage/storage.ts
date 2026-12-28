import { supabase } from "../lib/supabase";
import { cancelAssignmentReminders, scheduleAssignmentReminders } from "../lib/notifications";
import { semesterNameForDate } from "../utils/semesters";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import {
    Course, Assignment, Category, PlanTask, WorkShift, PlannerChange, PlannerMeta,
    Profile, ProfileFields, Semester, SemesterFields, CalendarConnection,
} from "../types";

// The DB uses snake_case columns; the app's types use camelCase. These
// shapes describe what Supabase actually returns, and the map*FromRow
// helpers below translate rows into the app's existing Course/Assignment
// types so nothing outside this file needs to know about the DB's naming.
type CourseRow = {
    id: string;
    name: string;
    professor: string | null;
    color: string | null;
    grade_a_min: number;
    grade_b_min: number;
    grade_c_min: number;
    grade_d_min: number;
    code: string | null;
    semester_id: string | null;
    credits: number;
    official_grade: Course["officialGrade"];
};

type SemesterRow = {
    id: string;
    name: string;
    start_date: string | null;
    end_date: string | null;
    is_current: boolean;
    created_at: string;
};

type AssignmentRow = {
    id: string;
    course_id: string | null;
    title: string;
    due_date: string;
    priority: Assignment["priority"];
    completed: boolean;
    notes: string | null;
    points_earned: number | null;
    points_possible: number | null;
    category_id: string | null;
    source: NonNullable<Assignment["source"]>;
    external_id: string | null;
    due_at: string | null;
    item_type: string | null;
};

type CategoryRow = {
    id: string;
    course_id: string | null;
    name: string;
    weight: number | null;
};

type PlanTaskRow = {
    id: string;
    course_id: string | null;
    assignment_id: string | null;
    plan_date: string;
    title: string;
    note: string | null;
    sort_order: number;
    rolled_count: number;
    completed: boolean;
    created_at: string;
};

type WorkShiftRow = {
    id: string;
    external_id: string | null;
    title: string;
    starts_at: string;
    ends_at: string;
    source: string;
};

type PlannerChangeRow = {
    id: string;
    happened_at: string;
    kind: PlannerChange["kind"];
    message: string;
};

type PlannerMetaRow = {
    coursework_synced_at: string | null;
    sling_synced_at: string | null;
    plan_made_at: string | null;
};

type ProfileRow = {
    full_name: string | null;
    school: string | null;
    major: string | null;
    graduation_term: string | null;
    avatar_path: string | null;
    updated_at: string | null;
};

function profileFromRow(row: ProfileRow): Profile {
    return {
        fullName: row.full_name ?? null,
        school: row.school ?? null,
        major: row.major ?? null,
        graduationTerm: row.graduation_term ?? null,
        avatarPath: row.avatar_path ?? null,
        updatedAt: row.updated_at ?? null,
    };
}

function courseFromRow(row: CourseRow): Course {
    return {
        id: row.id,
        name: row.name,
        professor: row.professor ?? "",
        color: row.color ?? "",
        gradeAMin: row.grade_a_min,
        gradeBMin: row.grade_b_min,
        gradeCMin: row.grade_c_min,
        gradeDMin: row.grade_d_min,
        code: row.code ?? null,
        semesterId: row.semester_id ?? null,
        credits: row.credits,
        officialGrade: row.official_grade ?? null,
    };
}

function semesterFromRow(row: SemesterRow): Semester {
    return {
        id: row.id,
        name: row.name,
        startDate: row.start_date ?? null,
        endDate: row.end_date ?? null,
        isCurrent: row.is_current,
        createdAt: row.created_at,
    };
}

function assignmentFromRow(row: AssignmentRow): Assignment {
    return {
        id: row.id,
        courseId: row.course_id ?? "",
        title: row.title,
        dueDate: row.due_date,
        priority: row.priority,
        completed: row.completed,
        notes: row.notes ?? "",
        pointsEarned: row.points_earned ?? null,
        pointsPossible: row.points_possible ?? null,
        categoryId: row.category_id ?? null,
        source: row.source ?? "manual",
        externalId: row.external_id ?? null,
        dueAt: row.due_at ?? null,
        itemType: row.item_type ?? null,
    };
}

function categoryFromRow(row: CategoryRow): Category {
    return {
        id: row.id,
        courseId: row.course_id ?? "",
        name: row.name,
        weight: row.weight ?? null,
    };
}

function planTaskFromRow(row: PlanTaskRow): PlanTask {
    return {
        id: row.id,
        courseId: row.course_id ?? null,
        assignmentId: row.assignment_id ?? null,
        planDate: row.plan_date,
        title: row.title,
        note: row.note ?? null,
        sortOrder: row.sort_order,
        rolledCount: row.rolled_count,
        completed: row.completed,
        createdAt: row.created_at,
    };
}

function workShiftFromRow(row: WorkShiftRow): WorkShift {
    return {
        id: row.id,
        externalId: row.external_id ?? null,
        title: row.title,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        source: row.source,
    };
}

function plannerChangeFromRow(row: PlannerChangeRow): PlannerChange {
    return {
        id: row.id,
        happenedAt: row.happened_at,
        kind: row.kind,
        message: row.message,
    };
}

function plannerMetaFromRow(row: PlannerMetaRow): PlannerMeta {
    return {
        courseworkSyncedAt: row.coursework_synced_at ?? null,
        slingSyncedAt: row.sling_synced_at ?? null,
        planMadeAt: row.plan_made_at ?? null,
    };
}

// Every screen that reaches storage.ts is already behind the root layout's
// auth gate, so a session is always expected to exist here.
async function currentUserId(): Promise<string> {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) {
        throw new Error("No logged-in user — storage.ts requires an active session.");
    }
    return userId;
}

// --- SEMESTERS ---

// The user's current semester, or null if they have none yet
export async function getCurrentSemester(): Promise<Semester | null> {
    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("semesters")
        .select("*")
        .eq("user_id", userId)
        .eq("is_current", true)
        .maybeSingle();
    if (error) throw error;
    return data ? semesterFromRow(data) : null;
}

const UNIQUE_VIOLATION = "23505"; // Postgres error code

async function findOrCreateCurrentSemester(): Promise<Semester> {
    const existing = await getCurrentSemester();
    if (existing) return existing;

    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("semesters")
        .insert({ user_id: userId, name: semesterNameForDate(new Date()), is_current: true })
        .select()
        .single();
    if (error) {
        // Another device or tab created it first; the DB only allows one
        if (error.code === UNIQUE_VIOLATION) {
            const other = await getCurrentSemester();
            if (other) return other;
        }
        throw error;
    }

    // Courses added before the user had any semester would otherwise never
    // show up (the insert trigger had nothing to point them at).
    const { error: claimError } = await supabase
        .from("courses")
        .update({ semester_id: data.id })
        .eq("user_id", userId)
        .is("semester_id", null);
    if (claimError) throw claimError;

    return semesterFromRow(data);
}

// The current semester, created if there isn't one (e.g. a new account).
// Screens load courses, assignments and categories at the same time, so
// overlapping calls share one request instead of each doing their own.
let pendingEnsure: Promise<Semester> | null = null;
export function ensureCurrentSemester(): Promise<Semester> {
    if (!pendingEnsure) {
        pendingEnsure = findOrCreateCurrentSemester().finally(() => {
            pendingEnsure = null;
        });
    }
    return pendingEnsure;
}

// All of the user's semesters, newest first. Ordered by creation because
// dates are optional.
export async function getSemesters(): Promise<Semester[]> {
    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("semesters")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map(semesterFromRow);
}

// Rename a semester or change its dates (null clears a date)
export async function updateSemester(id: string, fields: SemesterFields): Promise<void> {
    const { error } = await supabase
        .from("semesters")
        .update({
            name: fields.name.trim(),
            start_date: fields.startDate,
            end_date: fields.endDate,
        })
        .eq("id", id);
    if (error) throw error;
}

// End the current semester and start a new one. The database function does
// both steps in one transaction, so a failure can't leave zero or two.
export async function startNewSemester(
    name: string,
    startDate: string | null,
    endDate: string | null,
): Promise<Semester> {
    const old = await getCurrentSemester();
    const oldAssignments = old ? await fetchAssignments(old.id) : [];

    const { data, error } = await supabase.rpc("start_new_semester", {
        p_name: name.trim(),
        p_start: startDate,
        p_end: endDate,
    });
    if (error) throw error;

    // Stop this phone reminding about the semester that just ended.
    // Best-effort: the switch already happened, and the next launch clears
    // leftovers anyway.
    try {
        for (const a of oldAssignments) await cancelAssignmentReminders(a.id);
    } catch (e) {
        console.warn("Could not cancel old reminders:", e);
    }
    return semesterFromRow(data as SemesterRow);
}

export type SemesterData = {
    courses: Course[];
    assignments: Assignment[];
    categories: Category[];
};

// Everything in one specific semester, for the past-semester screens
export async function getSemesterData(semesterId: string): Promise<SemesterData> {
    const [courses, assignments, categories] = await Promise.all([
        fetchCourses(semesterId), fetchAssignments(semesterId), fetchCategories(semesterId),
    ]);
    return { courses, assignments, categories };
}

// Every semester's courses and assignments, plus assignments with no course,
// for the "All semesters" export. One query per table, not per semester.
export async function getAllSemestersData(): Promise<{
    semesters: Semester[];
    courses: Course[];
    assignments: Assignment[];
}> {
    const userId = await currentUserId();
    const [semesters, courses, assignments] = await Promise.all([
        getSemesters(),
        supabase.from("courses").select("*").eq("user_id", userId),
        fetchEveryAssignment(userId),
    ]);
    if (courses.error) throw courses.error;
    return { semesters, courses: courses.data.map(courseFromRow), assignments };
}

// Supabase returns at most 1,000 rows per request and doesn't say when it
// left some out, so this keeps asking until it has the full count.
async function fetchEveryAssignment(userId: string): Promise<Assignment[]> {
    const rows: AssignmentRow[] = [];
    while (true) {
        const { data, error, count } = await supabase
            .from("assignments")
            .select("*", { count: "exact" })
            .eq("user_id", userId)
            .order("id") // a fixed order, so pages can't overlap or skip rows
            .range(rows.length, rows.length + 999);
        if (error) throw error;
        rows.push(...data);
        // The empty check stops the loop if rows are deleted meanwhile
        if (data.length === 0 || rows.length >= (count ?? 0)) return rows.map(assignmentFromRow);
    }
}

// The fetch* helpers load ONE semester's rows. Assignments and categories
// have no semester of their own, so they're matched through their course:
// `courses!inner` drops rows whose course isn't in the semester.

async function fetchCourses(semesterId: string): Promise<Course[]> {
    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("courses")
        .select("*")
        .eq("user_id", userId)
        .eq("semester_id", semesterId);
    if (error) throw error;
    return (data ?? []).map(courseFromRow);
}

async function fetchAssignments(semesterId: string): Promise<Assignment[]> {
    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("assignments")
        .select("*, courses!inner(semester_id)")
        .eq("user_id", userId)
        .eq("courses.semester_id", semesterId);
    if (error) throw error;
    return (data ?? []).map(assignmentFromRow);
}

async function fetchCategories(semesterId: string): Promise<Category[]> {
    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("categories")
        .select("*, courses!inner(semester_id)")
        .eq("user_id", userId)
        .eq("courses.semester_id", semesterId);
    if (error) throw error;
    return (data ?? []).map(categoryFromRow);
}

// --- COURSES ---

// Load the current semester's courses
export async function getCourses(): Promise<Course[]> {
    return fetchCourses((await ensureCurrentSemester()).id);
}

// Save a new course. Postgres generates the real id — the id on the
// passed-in course object is ignored, and the DB-created row is returned
// so callers can use its real id instead. New courses always join the
// current semester.
export async function saveCourse(course: Course): Promise<Course> {
    const userId = await currentUserId();
    const semester = await ensureCurrentSemester();
    const { data, error } = await supabase
        .from("courses")
        .insert({
            name: course.name,
            professor: course.professor,
            color: course.color,
            credits: course.credits,
            grade_a_min: course.gradeAMin,
            grade_b_min: course.gradeBMin,
            grade_c_min: course.gradeCMin,
            grade_d_min: course.gradeDMin,
            semester_id: semester.id,
            user_id: userId,
        })
        .select()
        .single();
    if (error) throw error;
    return courseFromRow(data);
}

// Delete a course by ID
export async function deleteCourse(id: string): Promise<void> {
    const { error } = await supabase.from("courses").delete().eq("id", id);
    if (error) throw error;
}

// --- ASSIGNMENTS ---

// Load the current semester's assignments, plus any with no course. Those
// can't belong to a semester, and hiding them would make a deleted course's
// assignments vanish, which the delete dialog promises won't happen.
export async function getAssignments(): Promise<Assignment[]> {
    const semester = await ensureCurrentSemester();
    const [inSemester, noCourse] = await Promise.all([
        fetchAssignments(semester.id), fetchAssignmentsWithoutCourse(),
    ]);
    return [...inSemester, ...noCourse];
}

async function fetchAssignmentsWithoutCourse(): Promise<Assignment[]> {
    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("assignments")
        .select("*")
        .eq("user_id", userId)
        .is("course_id", null);
    if (error) throw error;
    return (data ?? []).map(assignmentFromRow);
}

// Save a new assignment. Postgres generates the real id, same as saveCourse.
export async function saveAssignment(assignment: Assignment): Promise<Assignment> {
    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("assignments")
        .insert({
            course_id: assignment.courseId || null,
            title: assignment.title,
            due_date: assignment.dueDate,
            priority: assignment.priority,
            completed: assignment.completed,
            notes: assignment.notes,
            points_earned: assignment.pointsEarned,
            points_possible: assignment.pointsPossible,
            category_id: assignment.categoryId,
            user_id: userId,
        })
        .select()
        .single();
    if (error) throw error;
    const saved = assignmentFromRow(data);
    await scheduleAssignmentReminders(saved);
    return saved;
}

// Delete an assignment by ID
export async function deleteAssignment(id: string): Promise<void> {
    const { error } = await supabase.from("assignments").delete().eq("id", id);
    if (error) throw error;
    await cancelAssignmentReminders(id);
}

// Toggle an assignment's completion status
export async function toggleAssignment(id: string): Promise<void> {
    const { data: current, error: fetchError } = await supabase
        .from("assignments")
        .select("*")
        .eq("id", id)
        .single();
    if (fetchError) throw fetchError;

    const { error } = await supabase
        .from("assignments")
        .update({ completed: !current.completed })
        .eq("id", id);
    if (error) throw error;

    if (current.completed) {
        // Was completed, now un-completing — reminders should exist again.
        await scheduleAssignmentReminders(assignmentFromRow({ ...current, completed: false }));
    } else {
        await cancelAssignmentReminders(id);
    }
}

// Replace a course with an updated version
export async function updateCourse(updated: Course): Promise<void> {
    const { error } = await supabase
        .from("courses")
        .update({
            name: updated.name,
            professor: updated.professor,
            color: updated.color,
            credits: updated.credits,
            grade_a_min: updated.gradeAMin,
            grade_b_min: updated.gradeBMin,
            grade_c_min: updated.gradeCMin,
            grade_d_min: updated.gradeDMin,
        })
        .eq("id", updated.id);
    if (error) throw error;
}

// Set or clear (null) a course's official grade. Writes only that column, so
// a past semester's course can't be changed in any other way.
export async function setOfficialGrade(
    courseId: string,
    grade: Course["officialGrade"],
): Promise<void> {
    const { error } = await supabase
        .from("courses")
        .update({ official_grade: grade })
        .eq("id", courseId);
    if (error) throw error;
}

// Save only an assignment's score. For past semesters: unlike
// updateAssignment, it never schedules reminders for old work.
export async function updateAssignmentScore(
    id: string,
    pointsEarned: number | null,
    pointsPossible: number | null,
): Promise<void> {
    const { error } = await supabase
        .from("assignments")
        .update({ points_earned: pointsEarned, points_possible: pointsPossible })
        .eq("id", id);
    if (error) throw error;
}

// Replace an assignment with an updated version
export async function updateAssignment(updated: Assignment): Promise<void> {
    const { error } = await supabase
        .from("assignments")
        .update({
            course_id: updated.courseId || null,
            title: updated.title,
            due_date: updated.dueDate,
            priority: updated.priority,
            completed: updated.completed,
            notes: updated.notes,
            points_earned: updated.pointsEarned,
            points_possible: updated.pointsPossible,
            category_id: updated.categoryId,
        })
        .eq("id", updated.id);
    if (error) throw error;

    if (updated.completed) {
        await cancelAssignmentReminders(updated.id);
    } else {
        await scheduleAssignmentReminders(updated);
    }
}

// --- CATEGORIES ---

// Load the current semester's categories
export async function getCategories(): Promise<Category[]> {
    return fetchCategories((await ensureCurrentSemester()).id);
}

// Save a new category. Postgres generates the real id, same as saveCourse.
export async function saveCategory(category: Category): Promise<Category> {
    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("categories")
        .insert({
            course_id: category.courseId,
            name: category.name,
            weight: category.weight,
            user_id: userId,
        })
        .select()
        .single();
    if (error) throw error;
    return categoryFromRow(data);
}

// Replace a category with an updated version
export async function updateCategory(updated: Category): Promise<void> {
    const { error } = await supabase
        .from("categories")
        .update({
            course_id: updated.courseId,
            name: updated.name,
            weight: updated.weight,
        })
        .eq("id", updated.id);
    if (error) throw error;
}

// Delete a category by ID
export async function deleteCategory(id: string): Promise<void> {
    const { error } = await supabase.from("categories").delete().eq("id", id);
    if (error) throw error;
}

// --- PLANNER ---

// Load the current user's plan tasks between two "YYYY-MM-DD" dates
// (inclusive), in the order they should appear: by day, then sort_order.
// Same rule as getAssignments: the current semester's, plus tasks with no course.
export async function getPlanTasks(fromDate: string, toDate: string): Promise<PlanTask[]> {
    const userId = await currentUserId();
    const semester = await ensureCurrentSemester();
    const [inSemester, noCourse] = await Promise.all([
        supabase
            .from("plan_tasks")
            .select("*, courses!inner(semester_id)")
            .eq("user_id", userId)
            .eq("courses.semester_id", semester.id)
            .gte("plan_date", fromDate)
            .lte("plan_date", toDate),
        supabase
            .from("plan_tasks")
            .select("*")
            .eq("user_id", userId)
            .is("course_id", null)
            .gte("plan_date", fromDate)
            .lte("plan_date", toDate),
    ]);
    if (inSemester.error) throw inSemester.error;
    if (noCourse.error) throw noCourse.error;
    // Sorted here because the rows come from two queries
    return [...inSemester.data, ...noCourse.data]
        .map(planTaskFromRow)
        .sort((a, b) => a.planDate.localeCompare(b.planDate) || a.sortOrder - b.sortOrder);
}

// Mark a plan task done/not done. RLS limits this to the user's own rows.
export async function setPlanTaskCompleted(id: string, completed: boolean): Promise<void> {
    const { error } = await supabase
        .from("plan_tasks")
        .update({ completed })
        .eq("id", id);
    if (error) throw error;
}

// Load the current user's work shifts that OVERLAP [fromISO, toISO) — not
// just ones that start inside it — so a shift crossing midnight still shows
// up on the day it ends.
export async function getWorkShifts(fromISO: string, toISO: string): Promise<WorkShift[]> {
    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("work_shifts")
        .select("*")
        .eq("user_id", userId)
        .gt("ends_at", fromISO)
        .lt("starts_at", toISO)
        .order("starts_at", { ascending: true });
    if (error) throw error;
    return (data ?? []).map(workShiftFromRow);
}

// Load the most recent planner activity-log entries, newest first
export async function getPlannerChanges(limit = 30): Promise<PlannerChange[]> {
    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("planner_changes")
        .select("*")
        .eq("user_id", userId)
        .order("happened_at", { ascending: false })
        .limit(limit);
    if (error) throw error;
    return (data ?? []).map(plannerChangeFromRow);
}

// Load the user's last-sync/plan timestamps. Returns null if the user has
// never synced (no row yet) — maybeSingle() instead of single(), which
// would throw on zero rows.
export async function getPlannerMeta(): Promise<PlannerMeta | null> {
    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("planner_meta")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
    if (error) throw error;
    return data ? plannerMetaFromRow(data) : null;
}

// --- PROFILE ---

const AVATAR_BUCKET = "avatars";
const AVATAR_SIZE = 512; // px, square

// Load the current user's profile. null until they first save one —
// maybeSingle() returns null on zero rows instead of throwing.
export async function getProfile(): Promise<Profile | null> {
    const userId = await currentUserId();
    const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
    if (error) throw error;
    return data ? profileFromRow(data) : null;
}

// Create or update the profile's text fields. Blank strings become null so
// "cleared" and "never set" look the same. updated_at is set here because
// the column default only applies on insert, not on the update half of upsert.
export async function saveProfile(fields: ProfileFields): Promise<void> {
    const userId = await currentUserId();
    const clean = (v: string | null) => (v && v.trim() ? v.trim() : null);
    const { error } = await supabase.from("profiles").upsert(
        {
            user_id: userId,
            full_name: clean(fields.fullName),
            school: clean(fields.school),
            major: clean(fields.major),
            graduation_term: clean(fields.graduationTerm),
            updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
    );
    if (error) throw error;
}

// Sets only avatar_path, creating the profile row if there isn't one yet.
async function setAvatarPath(userId: string, path: string | null): Promise<void> {
    const { error } = await supabase.from("profiles").upsert(
        { user_id: userId, avatar_path: path, updated_at: new Date().toISOString() },
        { onConflict: "user_id" },
    );
    if (error) throw error;
}

// Turns a picked image (any size/shape) into a 512x512 JPEG and returns its
// bytes. Crops to a centered square first: the web picker has no cropper, so
// a plain 512x512 resize would stretch a non-square photo. base64 output is
// used because it works the same for web's data:/blob: URIs and native's
// file:// URIs; atob is built into browsers and Hermes, so no extra library.
async function toSquareJpeg(uri: string): Promise<Uint8Array> {
    const original = await ImageManipulator.manipulate(uri).renderAsync();
    const side = Math.min(original.width, original.height);
    const rendered = await ImageManipulator.manipulate(original)
        .crop({
            originX: Math.floor((original.width - side) / 2),
            originY: Math.floor((original.height - side) / 2),
            width: side,
            height: side,
        })
        .resize({ width: AVATAR_SIZE, height: AVATAR_SIZE })
        .renderAsync();
    const { base64 } = await rendered.saveAsync({
        format: SaveFormat.JPEG,
        compress: 0.8,
        base64: true,
    });
    if (!base64) throw new Error("Could not process the image.");
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

// Upload a new profile photo from a picked image's uri and return its path.
// Every upload gets a new file name, so a cached copy of the old photo can
// never be shown for the new one. Order matters: upload → save avatar_path →
// only then delete the old file. If saving the path fails, the new file is
// removed again so nothing points at it; deleting the old file is best-effort
// (a failure only leaves an unused file behind, never a broken photo).
export async function uploadAvatar(uri: string): Promise<string> {
    const userId = await currentUserId();
    const previousPath = (await getProfile())?.avatarPath ?? null;
    const bytes = await toSquareJpeg(uri);

    // First folder must be the user id — the storage policies check it
    const path = `${userId}/avatar-${Date.now()}.jpg`;
    const { error: uploadError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(path, bytes, { contentType: "image/jpeg" });
    if (uploadError) throw uploadError;

    try {
        await setAvatarPath(userId, path);
    } catch (e) {
        await supabase.storage.from(AVATAR_BUCKET).remove([path]);
        throw e;
    }

    if (previousPath && previousPath !== path) {
        const { error } = await supabase.storage.from(AVATAR_BUCKET).remove([previousPath]);
        if (error) console.warn("Could not delete the old avatar:", error.message);
    }
    return path;
}

// Delete the current photo (whatever avatar_path points to) and clear the path.
export async function removeAvatar(): Promise<void> {
    const userId = await currentUserId();
    const path = (await getProfile())?.avatarPath;
    if (!path) return;
    const { error } = await supabase.storage.from(AVATAR_BUCKET).remove([path]);
    if (error) throw error;
    await setAvatarPath(userId, null);
}

// The bucket is private, so photos are shown through a signed URL that
// expires after an hour. null if it can't be created (e.g. file missing).
export async function getAvatarUrl(path: string): Promise<string | null> {
    const { data, error } = await supabase.storage
        .from(AVATAR_BUCKET)
        .createSignedUrl(path, 60 * 60);
    if (error) {
        console.warn("Could not load the avatar:", error.message);
        return null;
    }
    return data.signedUrl;
}

// --- CONNECTED CALENDARS ---
// Links are saved in a private table the app can't read, so everything goes
// through these three server functions. A link works like a password: never log
// one or add it to what these return.
// They throw real Errors because Supabase's error is a plain object, which
// screens would show as "[object Object]".

type CalendarConnectionRow = {
    provider: CalendarConnection["provider"];
    term: string | null;
    last_status: CalendarConnection["lastStatus"];
    last_synced_at: string | null;
    last_error: string | null;
    last_item_count: number | null;
    last_course_count: number | null;
};

// The user's connected calendars and how their last sync went
export async function getCalendarConnections(): Promise<CalendarConnection[]> {
    // The server refuses demo visitors with an error, so don't ask
    const { data: auth } = await supabase.auth.getSession();
    if (auth.session?.user.is_anonymous) return [];

    const { data, error } = await supabase.rpc("get_calendar_connections");
    if (error) throw new Error(error.message);
    return ((data ?? []) as CalendarConnectionRow[]).map((row) => ({
        provider: row.provider,
        term: row.term,
        lastStatus: row.last_status,
        lastSyncedAt: row.last_synced_at,
        lastError: row.last_error,
        lastItemCount: row.last_item_count,
        lastCourseCount: row.last_course_count,
    }));
}

// Syncs the signed-in user's Moodle calendar now. Returns how many seconds are
// left to wait if they synced too recently, or 0 if it ran. How it went
// (including Moodle problems) is in getCalendarConnections().
export async function syncMoodleNow(): Promise<number> {
    const { data, error } = await supabase.functions.invoke("sync-moodle", { method: "POST" });
    // A plain message: the real error is technical, like "non-2xx status code"
    if (error) throw new Error("Check your connection and try again.");
    return data?.status === "wait" ? Number(data.wait_seconds) : 0;
}

// Saves or replaces the Moodle link. Pass the url from parseMoodleLink().
export async function setMoodleLink(url: string): Promise<void> {
    const { error } = await supabase.rpc("set_moodle_link", { p_url: url });
    if (error) throw new Error(error.message);
}

// Deletes the link. Assignments that were already synced stay.
export async function disconnectCalendar(provider: CalendarConnection["provider"]): Promise<void> {
    const { error } = await supabase.rpc("disconnect_calendar", { p_provider: provider });
    if (error) throw new Error(error.message);
}

// --- ACCOUNT ---

// Permanently deletes the signed-in user's account. Photos go first: once the
// user is gone, nobody has permission to remove them. If that step fails,
// nothing else is deleted; if the second fails, only the photo is gone (the
// app shows initials instead), so the account keeps working either way.
export async function deleteMyAccount(): Promise<void> {
    const userId = await currentUserId();
    const bucket = supabase.storage.from(AVATAR_BUCKET);

    // The whole folder, not just avatar_path: replaced photos are deleted
    // best-effort, so an old file can still be there.
    const { data: files, error: listError } = await bucket.list(userId, { limit: 1000 });
    if (listError) throw listError;
    if (files.length > 0) {
        const { data: removed, error } = await bucket.remove(files.map((f) => `${userId}/${f.name}`));
        if (error) throw error;
        // A blocked delete isn't an error, it just removes fewer files
        if (removed.length < files.length) throw new Error("Could not remove your photo.");
    }

    // One transaction: the auth user and, by cascade, every row they own
    const { error } = await supabase.rpc("delete_my_account");
    if (error) {
        // The connection may have dropped after the delete went through, so
        // ask the server before reporting a failure.
        const { error: userError } = await supabase.auth.getUser();
        if (userError?.code !== "user_not_found") throw error;
    }
}
