// `import type` is erased at runtime, so Node's test runner can load this file
// without resolving the app's modules (same as utils/grades.ts).
import type { Course } from "../types";
import type { LetterGrade } from "./grades";

export const SEMESTER_NAME_MAX = 40; // matches the DB check on semesters.name
export const MIN_CREDITS = 0.5;
export const MAX_CREDITS = 12;

// --- Term names ---

// The term a date falls in. December counts as next Spring: the fall term is
// over by then, so anyone naming a semester is setting up the next one.
export function semesterNameForDate(date: Date): string {
    const year = date.getFullYear();
    const month = date.getMonth(); // 0-based
    if (month === 11) return `Spring ${year + 1}`;
    if (month <= 4) return `Spring ${year}`;
    if (month <= 6) return `Summer ${year}`;
    return `Fall ${year}`;
}

// The suggestion for "Start new semester". A custom name that isn't
// "<term> <year>" falls back to today's date; the user can always rename it.
export function suggestNextTermName(name: string, today: Date = new Date()): string {
    const match = /^(spring|summer|fall)\s+(\d{4})$/i.exec(name.trim());
    if (!match) return semesterNameForDate(today);
    const year = Number(match[2]);
    // Spring skips summer on purpose: most students go straight to fall
    return match[1].toLowerCase() === "fall" ? `Spring ${year + 1}` : `Fall ${year}`;
}

// --- GPA ---

const GRADE_POINTS: Record<LetterGrade, number> = { A: 4, B: 3, C: 2, D: 1, F: 0 };

// SIUE's scale: no plus/minus grades
export function gradePoints(letter: LetterGrade): number {
    return GRADE_POINTS[letter];
}

// The official grade wins over the one the app calculates. null = no grade
// yet, which leaves the course out of the GPA.
export function courseLetter(
    course: Pick<Course, "officialGrade">,
    calculatedLetter: LetterGrade | null,
): LetterGrade | null {
    return course.officialGrade ?? calculatedLetter;
}

// One course as the GPA sees it
export type GpaCourse = { credits: number; letter: LetterGrade | null };

// Credits that count toward the GPA (courses with a letter)
export function countedCredits(courses: GpaCourse[]): number {
    return courses.reduce((sum, c) => (c.letter ? sum + c.credits : sum), 0);
}

// Credit-weighted average; null when nothing counts yet.
export function semesterGpa(courses: GpaCourse[]): number | null {
    const credits = countedCredits(courses);
    if (credits <= 0) return null;
    const points = courses.reduce(
        (sum, c) => (c.letter ? sum + gradePoints(c.letter) * c.credits : sum),
        0,
    );
    return points / credits;
}

// Pools every course, so a 15-credit semester weighs more than a 3-credit
// one. Averaging the semester GPAs would get that wrong.
export function cumulativeGpa(semesters: GpaCourse[][]): number | null {
    return semesterGpa(semesters.flat());
}

// "3.50", or a dash for no GPA. Same approach as formatPercentage: snap to
// millionths first (floating point can leave 3.3 as 3.2999999), then cut off
// instead of rounding, so 3.996 never shows as a perfect 4.00.
export function formatGpa(gpa: number | null): string {
    if (gpa == null) return "—";
    return (Math.floor(Math.round(gpa * 1e6) / 1e4) / 100).toFixed(2);
}

// --- Form input ---

// Credits typed in a form; null if it isn't a plain number from 0.5 to 12.
// The regex is there because parseFloat would accept "3abc" as 3.
export function parseCredits(text: string): number | null {
    const trimmed = text.trim();
    if (!/^(\d+\.?\d*|\.\d+)$/.test(trimmed)) return null;
    const credits = Number(trimmed);
    return credits >= MIN_CREDITS && credits <= MAX_CREDITS ? credits : null;
}

// True for a "YYYY-MM-DD" day that exists. The web date box only checks the
// format, so "13-45-2027" gets through and the database would reject it.
export function isRealDate(iso: string): boolean {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!match) return false;
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(year, month - 1, day);
    // An impossible day rolls over (Feb 30 -> Mar 2), so the parts won't match
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

// Problem with a semester form, or null if it's fine. Mirrors the DB checks
// so the user gets a readable message. Dates are "" when not set.
export function semesterFormError(name: string, start: string, end: string): string | null {
    const trimmed = name.trim();
    if (!trimmed) return "Please enter a semester name.";
    if (trimmed.length > SEMESTER_NAME_MAX) {
        return `Keep the name to ${SEMESTER_NAME_MAX} characters or fewer.`;
    }
    if (start && !isRealDate(start)) return "The start date isn't a real date.";
    if (end && !isRealDate(end)) return "The end date isn't a real date.";
    // ISO dates compare correctly as strings
    if (start && end && end < start) return "The end date can't be before the start date.";
    return null;
}
