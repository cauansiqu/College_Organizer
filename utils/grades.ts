import type { Assignment, Category, Course } from "../types";

export type GradeThresholds = {
    gradeAMin: number;
    gradeBMin: number;
    gradeCMin: number;
    gradeDMin: number;
};

export type LetterGrade = "A" | "B" | "C" | "D" | "F";

export function thresholdsFromCourse(course: Course): GradeThresholds {
    return {
        gradeAMin: course.gradeAMin,
        gradeBMin: course.gradeBMin,
        gradeCMin: course.gradeCMin,
        gradeDMin: course.gradeDMin,
    };
}

// What's wrong with a set of cutoffs, or null if they're usable. Shared by the
// grade scale popup and the saved default cutoffs.
export function thresholdsProblem(t: GradeThresholds): string | null {
    const values = [t.gradeAMin, t.gradeBMin, t.gradeCMin, t.gradeDMin];
    if (!values.every((n) => Number.isFinite(n) && n >= 0 && n <= 100)) {
        return "Each cutoff must be a number between 0 and 100.";
    }
    if (values.some((n, i) => i > 0 && n > values[i - 1])) {
        return "Each cutoff must be greater than or equal to the next.";
    }
    return null;
}

// null when the assignment isn't gradeable yet (missing a value, or a
// possible-points total that isn't a usable positive number).
export function getAssignmentPercentage(
    a: Pick<Assignment, "pointsEarned" | "pointsPossible">
): number | null {
    if (a.pointsEarned == null || a.pointsPossible == null) return null;
    if (!(a.pointsPossible > 0)) return null;
    return (a.pointsEarned / a.pointsPossible) * 100;
}

export function isAssignmentGraded(
    a: Pick<Assignment, "pointsEarned" | "pointsPossible">
): boolean {
    return getAssignmentPercentage(a) !== null;
}

// What a typed earned/possible pair means. Shared by the Grades tab and past
// semesters so both accept and reject the same input.
export type ParsedScore =
    | { kind: "blank" }         // both empty: clear the score
    | { kind: "incomplete" }    // only one filled: probably still typing
    | { kind: "error"; message: string }
    | { kind: "ok"; earned: number; possible: number };

export function parseScore(earnedInput: string, possibleInput: string): ParsedScore {
    const earnedText = earnedInput.trim();
    const possibleText = possibleInput.trim();
    if (!earnedText && !possibleText) return { kind: "blank" };
    if (!earnedText || !possibleText) return { kind: "incomplete" };

    const earned = parseFloat(earnedText);
    const possible = parseFloat(possibleText);
    if (!Number.isFinite(earned) || earned < 0) {
        return { kind: "error", message: "Points earned must be a number of 0 or more." };
    }
    if (!Number.isFinite(possible) || possible <= 0) {
        return { kind: "error", message: "Points possible must be greater than 0." };
    }
    return { kind: "ok", earned, possible };
}

export type CourseGradeSummary = {
    earned: number;
    possible: number;
    percentage: number | null; // null when gradedCount is 0
    gradedCount: number;
    totalCount: number;
};

// Caller pre-filters `assignments` down to whatever group it wants summarized
// (a course, or a single category within a course). Ungraded assignments are
// excluded entirely from the earned/possible totals — never treated as 0.
export function summarizeGrades(assignments: Assignment[]): CourseGradeSummary {
    let earned = 0;
    let possible = 0;
    let gradedCount = 0;

    for (const a of assignments) {
        if (!isAssignmentGraded(a)) continue;
        earned += a.pointsEarned as number;
        possible += a.pointsPossible as number;
        gradedCount++;
    }

    return {
        earned,
        possible,
        percentage: gradedCount > 0 ? (earned / possible) * 100 : null,
        gradedCount,
        totalCount: assignments.length,
    };
}

// Floating point can leave an exact 90 as 89.99999999999999, just under the
// cutoff. Rounding to 6 decimals fixes that, and 89.99 still stays a B.
// Returns whole millionths of a percent (90 -> 90000000).
function toMillionths(percentage: number): number {
    return Math.round(percentage * 1e6);
}

// Use this instead of a plain >= when comparing a percentage to a cutoff.
export function meetsCutoff(percentage: number, cutoff: number): boolean {
    return toMillionths(percentage) / 1e6 >= cutoff;
}

// "89.6%", or "90%" for whole numbers. Cuts off after one decimal instead of
// rounding, because rounding would show 89.96 as 90% next to a B.
export function formatPercentage(percentage: number): string {
    return `${Math.floor(toMillionths(percentage) / 1e5) / 10}%`;
}

export function getLetterGrade(percentage: number, thresholds: GradeThresholds): LetterGrade {
    if (meetsCutoff(percentage, thresholds.gradeAMin)) return "A";
    if (meetsCutoff(percentage, thresholds.gradeBMin)) return "B";
    if (meetsCutoff(percentage, thresholds.gradeCMin)) return "C";
    if (meetsCutoff(percentage, thresholds.gradeDMin)) return "D";
    return "F";
}

export type CategoryBreakdown = {
    category: Category;
    gradedCount: number;
    totalCount: number;
    percentage: number | null; // this category's own percentage; null if nothing graded in it yet
};

export type CourseGradeResult = {
    hasCategories: boolean;
    percentage: number | null; // flat or weighted average, whichever applies
    gradedCount: number; // total graded assignments in the course, regardless of category
    totalCount: number;
    uncategorizedGradedCount: number; // graded assignments with no categoryId (0 when !hasCategories)
    categoryBreakdown: CategoryBreakdown[]; // empty when !hasCategories
};

// A course with no categories keeps the flat points-based average. A course
// with categories switches to a weighted average of each category's own
// percentage — but only categories that have at least one graded assignment
// count, and the weights are renormalized across just those (against the sum
// of their weights, not against 100) so an as-yet-ungraded category (e.g.
// "Exams 50%" before any exam is taken) doesn't drag the average down as if
// it were a zero.
export function summarizeCourse(
    courseAssignments: Assignment[],
    courseCategories: Category[]
): CourseGradeResult {
    const flat = summarizeGrades(courseAssignments);

    if (courseCategories.length === 0) {
        return {
            hasCategories: false,
            percentage: flat.percentage,
            gradedCount: flat.gradedCount,
            totalCount: flat.totalCount,
            uncategorizedGradedCount: 0,
            categoryBreakdown: [],
        };
    }

    const categoryBreakdown: CategoryBreakdown[] = courseCategories.map((category) => {
        const categoryAssignments = courseAssignments.filter((a) => a.categoryId === category.id);
        const summary = summarizeGrades(categoryAssignments);
        return {
            category,
            gradedCount: summary.gradedCount,
            totalCount: categoryAssignments.length,
            percentage: summary.percentage,
        };
    });

    const included = categoryBreakdown.filter((b) => b.percentage != null);
    const totalWeight = included.reduce((sum, b) => sum + (b.category.weight ?? 0), 0);
    const percentage =
        totalWeight > 0
            ? included.reduce(
                  (sum, b) => sum + (b.percentage as number) * ((b.category.weight ?? 0) / totalWeight),
                  0
              )
            : null;

    const uncategorizedGradedCount = courseAssignments.filter(
        (a) => a.categoryId == null && isAssignmentGraded(a)
    ).length;

    return {
        hasCategories: true,
        percentage,
        gradedCount: flat.gradedCount,
        totalCount: flat.totalCount,
        uncategorizedGradedCount,
        categoryBreakdown,
    };
}

// A course's letter from its scores, or null if nothing is graded yet. Takes
// full lists and picks out the course's own rows.
export function calculatedLetter(
    course: Course,
    assignments: Assignment[],
    categories: Category[]
): LetterGrade | null {
    const { percentage } = summarizeCourse(
        assignments.filter((a) => a.courseId === course.id),
        categories.filter((c) => c.courseId === course.id)
    );
    return percentage != null ? getLetterGrade(percentage, thresholdsFromCourse(course)) : null;
}
