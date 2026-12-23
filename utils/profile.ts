// `import type` is erased at runtime, so Node's test runner can load this file
// without resolving the app's modules (same as utils/grades.ts).
import type { Profile } from "../types";

// Graduation terms, in calendar order
export const GRADUATION_SEASONS = ["Spring", "Summer", "Fall"] as const;

// Up to two initials from a name ("Cauan Siqueira" -> "CS"), or the first
// letter of the email when there's no name yet. "?" if both are empty.
export function initials(name: string | null | undefined, email: string | null | undefined): string {
    const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
    if (words.length === 1) return words[0][0].toUpperCase();
    const fromEmail = (email ?? "").trim()[0];
    return fromEmail ? fromEmail.toUpperCase() : "?";
}

// The Settings card's second line, e.g. "Computer Science · SIUE · Spring 2027".
// Missing parts are skipped; "" when there's nothing to show.
export function profileSummary(
    p: Pick<Profile, "major" | "school" | "graduationTerm"> | null | undefined,
): string {
    if (!p) return "";
    return [p.major, p.school, p.graduationTerm]
        .map((part) => (part ?? "").trim())
        .filter(Boolean)
        .join(" · ");
}

// Years offered by the graduation picker: 7 years starting with this one, or
// with next year in December, when this year's terms are over.
export function graduationYears(now: Date = new Date()): number[] {
    const isDecember = now.getMonth() === 11; // months are 0-based
    const firstYear = now.getFullYear() + (isDecember ? 1 : 0);
    return Array.from({ length: 7 }, (_, i) => firstYear + i);
}

// Splits a stored term like "Spring 2027" into its parts, so the picker can
// show what's selected. Anything unexpected comes back as nulls.
export function parseGraduationTerm(
    term: string | null | undefined,
): { season: (typeof GRADUATION_SEASONS)[number] | null; year: number | null } {
    const match = /^(Spring|Summer|Fall) (\d{4})$/.exec((term ?? "").trim());
    if (!match) return { season: null, year: null };
    return { season: match[1] as (typeof GRADUATION_SEASONS)[number], year: Number(match[2]) };
}
