// Account-level preferences, saved in the user's Supabase user_metadata.
// Pure helpers only; the provider that loads and saves them is
// lib/preferences.tsx. The ".ts" in the import lets Node's test runner load it.
import { thresholdsProblem, type GradeThresholds } from "./grades.ts";

export type WeekStart = "sun" | "mon";

export const DEFAULT_WEEK_START: WeekStart = "sun";
export const DEFAULT_CUTOFFS: GradeThresholds = {
    gradeAMin: 90, gradeBMin: 80, gradeCMin: 70, gradeDMin: 60,
};

// --- Reading metadata ---
// Metadata is free-form JSON the user could change through the API, so
// anything missing or invalid falls back to the default.

export function parseWeekStart(value: unknown): WeekStart {
    return value === "sun" || value === "mon" ? value : DEFAULT_WEEK_START;
}

export function parseCutoffs(value: unknown): GradeThresholds {
    if (typeof value !== "object" || value === null) return DEFAULT_CUTOFFS;
    const { a, b, c, d } = value as Record<string, unknown>;
    if (
        typeof a !== "number" || typeof b !== "number" ||
        typeof c !== "number" || typeof d !== "number"
    ) return DEFAULT_CUTOFFS;
    const cutoffs = { gradeAMin: a, gradeBMin: b, gradeCMin: c, gradeDMin: d };
    return thresholdsProblem(cutoffs) ? DEFAULT_CUTOFFS : cutoffs;
}

// The shape stored under "default_cutoffs". Always all four numbers, because
// Supabase replaces a nested object whole instead of merging it.
export function cutoffsToMetadata(t: GradeThresholds) {
    return { a: t.gradeAMin, b: t.gradeBMin, c: t.gradeCMin, d: t.gradeDMin };
}

// "A 90 · B 80 · C 70 · D 60"
export function cutoffsLabel(t: GradeThresholds): string {
    return `A ${t.gradeAMin} · B ${t.gradeBMin} · C ${t.gradeCMin} · D ${t.gradeDMin}`;
}

// --- Calendar layout ---

// Weekday numbers (0 = Sunday, as in Date.getDay()) in display order
export function weekdayOrder(weekStart: WeekStart): number[] {
    return weekStart === "mon" ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
}

// Empty cells before the 1st in a month grid
export function leadingBlankDays(firstOfMonth: Date, weekStart: WeekStart): number {
    return weekdayOrder(weekStart).indexOf(firstOfMonth.getDay());
}
