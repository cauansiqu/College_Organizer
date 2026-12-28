// Turns a Moodle calendar feed (iCal) into the items sync_save_result expects.
// Pure code with no imports, so Node can test it and Deno can run it.

export type FeedEvent = {
    uid: string;
    title: string;
    start: Date | null;     // null when missing or not a UTC time
    end: Date | null;
    category: string | null;
};

// The keys match what sync_save_result reads
export type FeedItem = {
    ids: string[];          // external ids that mean this item, best one first
    title: string;
    due_at: string;         // ISO timestamp
    notes: string | null;
    item_type: "exam" | "project" | "quiz" | "reading" | "post" | "lab" | "hw" | "other";
    priority: "High" | "Medium";
    course_code: string | null;
    add: boolean;           // false = already ended: update it, never add it
};

const DAY_MS = 24 * 60 * 60 * 1000;

// --- Parsing ---

// Long lines are split ("folded") with a line break plus one space or tab.
// They're joined as bytes, because a fold can land in the middle of an
// accented letter or emoji and decoding first would break it.
function unfold(bytes: Uint8Array): string {
    const out = new Uint8Array(bytes.length);
    let n = 0;
    for (let i = 0; i < bytes.length; i++) {
        const lf = bytes[i] === 13 && bytes[i + 1] === 10 ? i + 1 : i;
        const next = bytes[lf + 1];
        if (bytes[lf] === 10 && (next === 32 || next === 9)) {
            i = lf + 1;
            continue;
        }
        out[n++] = bytes[i];
    }
    return new TextDecoder().decode(out.subarray(0, n));
}

function unescapeText(value: string): string {
    return value
        .replace(/\\([\\;,nN])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c))
        // Postgres can't store the null character
        .replace(/\u0000/g, "")
        .trim();
}

// "20261107T050000Z". Moodle always writes UTC; anything else is skipped
// instead of guessing its timezone.
function parseUtc(value: string): Date | null {
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value.trim());
    if (!m) return null;
    const date = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`);
    return Number.isNaN(date.getTime()) ? null : date;
}

// null when it isn't a complete calendar. A cut-off feed must never be used:
// its missing events would look deleted.
export function parseFeed(bytes: Uint8Array): FeedEvent[] | null {
    const text = unfold(bytes).replace(/^\uFEFF/, "").trim();
    if (!/^BEGIN:VCALENDAR\b/i.test(text) || !/\nEND:VCALENDAR$/i.test(text)) return null;

    const events: FeedEvent[] = [];
    const open: string[] = []; // blocks we're inside of, e.g. VCALENDAR > VEVENT
    let props: Record<string, string> = {};

    for (const line of text.split(/\r?\n/)) {
        // NAME;PARAM=x;PARAM="a:b":value
        const m = /^([A-Za-z-]+)(?:;(?:"[^"]*"|[^":])*)?:(.*)$/.exec(line);
        if (!m) continue;
        const name = m[1].toUpperCase();
        const value = m[2];

        if (name === "BEGIN") {
            open.push(value.trim().toUpperCase());
            if (open.at(-1) === "VEVENT") props = {};
        } else if (name === "END") {
            if (open.pop() === "VEVENT" && props.UID?.trim()) {
                events.push({
                    uid: props.UID.trim(),
                    title: unescapeText(props.SUMMARY ?? ""),
                    start: parseUtc(props.DTSTART ?? ""),
                    end: parseUtc(props.DTEND ?? ""),
                    category: unescapeText(props.CATEGORIES ?? "") || null,
                });
            }
        } else if (open.at(-1) === "VEVENT") {
            // Not when inside something nested, like an alarm with its own text
            props[name] ??= value;
        }
    }
    return events;
}

// --- Rules ---

// "cs476-001" -> "CS 476"
export function courseCode(category: string | null): string | null {
    const m = /^\s*([a-z]{2,4})[\s-]*(\d{3})(?!\d)/i.exec(category ?? "");
    return m ? `${m[1].toUpperCase()} ${m[2]}` : null;
}

// Drops Moodle's " is due" / " closes", then endings like " - Due Nov 9" or
// "(due 11/9)". The ending needs a date, so "Rent - due diligence" is kept.
export function cleanTitle(title: string): string {
    const when = "(?:(?:on|by)\\s+)?(?:\\d|(?:mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\b)";
    const cleaned = title
        .replace(/\s+(?:is due|opens|closes)$/i, "")
        .replace(new RegExp(`\\s*(?:[-–—:,]\\s*|\\()due:?\\s+${when}.*$`, "i"), "")
        .trim();
    return cleaned || title.trim() || "Untitled";
}

export function itemType(title: string): FeedItem["item_type"] {
    // Whole words, but a number may follow: "Quiz3", not "testing"
    const has = (words: string) => new RegExp(`\\b(?:${words})(?![a-z])`, "i").test(title);
    const project = has("projects?|presentations?|reports?|milestones?|sprints?");
    if (has("exams?|midterms?")) return "exam";
    // "Final" is the exam, but "Final Presentation" is a project
    if (has("finals?") && !project) return "exam";
    if (project) return "project";
    if (has("quiz|quizzes|tests?")) return "quiz";
    if (has("readings?")) return "reading";
    if (has("discussions?|posts?")) return "post";
    if (has("labs?")) return "lab";
    // "hw" may run into the next word: "HWbonus", "HW6prolog1"
    if (has("homeworks?|exercises?|assignments?") || /\bhw/i.test(title)) return "hw";
    return "other";
}

// "Opens Fri Nov 6, 7:00 AM."
function opensNote(date: Date): string {
    const format = (options: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", ...options }).format(date);
    const day = format({ weekday: "short", month: "short", day: "numeric" }).replace(",", "");
    // Some versions put a special narrow space before AM/PM
    const time = format({ hour: "numeric", minute: "2-digit" }).replace(/\s/g, " ");
    return `Opens ${day}, ${time}.`;
}

const externalId = (event: FeedEvent) => `moodle:${event.uid}`;

export function buildItems(events: FeedEvent[], now: Date): { items: FeedItem[]; feedIds: string[] } {
    // Every event counts as "still in Moodle", even the ones skipped below, so
    // skipping one can never delete an assignment
    const feedIds = [...new Set(events.map(externalId))];

    // Personal events have no category, and site-wide ones aren't coursework
    const course = events.filter(
        (e): e is FeedEvent & { start: Date } =>
            !!e.start && !!e.category && !/^site events$/i.test(e.category),
    );

    // "Quiz 1 opens" and "Quiz 1 closes" are separate events for one quiz
    const pairKey = (e: FeedEvent) => `${e.category}|${cleanTitle(e.title)}`.toLowerCase();
    const opens = course.filter(e => /\sopens$/i.test(e.title));
    const usedOpens = new Set<FeedEvent>();

    const items: FeedItem[] = [];
    const seen = new Set<string>();
    for (const event of course) {
        // On its own, an opening date isn't a deadline
        if (/\sopens$/i.test(event.title) || seen.has(event.uid)) continue;
        seen.add(event.uid);

        const opening = /\scloses$/i.test(event.title)
            ? opens.find(o => !usedOpens.has(o) && pairKey(o) === pairKey(event) && o.start <= event.start)
            : undefined;
        if (opening) usedOpens.add(opening);

        const title = cleanTitle(event.title);
        const type = itemType(title);
        items.push({
            ids: opening ? [externalId(event), externalId(opening)] : [externalId(event)],
            title,
            due_at: event.start.toISOString(),
            notes: opening ? opensNote(opening.start) : null,
            item_type: type,
            priority: type === "exam" || type === "project" || type === "quiz" ? "High" : "Medium",
            course_code: courseCode(event.category),
            add: (event.end ?? event.start).getTime() > now.getTime() - DAY_MS,
        });
    }
    return { items, feedIds };
}
