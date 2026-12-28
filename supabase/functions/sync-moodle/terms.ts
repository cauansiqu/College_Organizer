// Moodle terms and semester names. Used by the app (through utils/moodle.ts)
// and by the sync function, so both agree on what matches.

// "fall-2026" -> "Fall 2026"
export function termLabel(term: string): string {
    const [season, year] = term.split("-");
    return `${season.charAt(0).toUpperCase()}${season.slice(1)} ${year}`;
}

// "Fall 2026" -> "fall-2026". null for custom names like "Senior year".
export function semesterTerm(name: string): string | null {
    const match = /^(spring|summer|fall)\s+(20\d{2})$/i.exec(name.trim());
    return match ? `${match[1].toLowerCase()}-${match[2]}` : null;
}

// Sortable: spring < summer < fall within a year
function termOrder(term: string): number {
    const [season, year] = term.split("-");
    return Number(year) * 10 + ["spring", "summer", "fall"].indexOf(season);
}

// Why a link can't sync into the current semester, or null if it can. Shown to
// the user and saved in last_error, so keep it under 200 characters.
export function semesterProblem(linkTerm: string, semesterName: string | null): string | null {
    if (!semesterName) return "Open the app to set up your current semester, then sync again.";
    const link = termLabel(linkTerm);
    const current = semesterTerm(semesterName);
    if (current === linkTerm) return null;
    if (!current) {
        return `Your current semester is named "${semesterName}", so the app can't tell if it matches your ${link} link. Rename it to "${link}" in Settings to sync.`;
    }
    const start = `Your Moodle link is for ${link}, but your current semester is ${termLabel(current)}.`;
    return termOrder(linkTerm) > termOrder(current)
        ? `${start} Start the new semester in Settings first, or paste the right link.`
        : `${start} Paste your ${termLabel(current)} link to keep syncing.`;
}
