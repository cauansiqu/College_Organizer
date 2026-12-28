// Moodle calendar links. The real check is on the server (set_moodle_link in
// supabase/migrations); this copy gives a readable message first. Change both
// together.
//
// A link works like a password for reading someone's calendar, so nothing here
// puts it in a message, and it must never be logged.
import type { CalendarConnection } from "../types";
import { semesterTerm } from "../supabase/functions/sync-moodle/terms.ts";
import { syncedLabel } from "./plan.ts";

// Shared with the sync function, so both agree on which semester a link is for
export { semesterProblem, semesterTerm, termLabel } from "../supabase/functions/sync-moodle/terms.ts";

const SITE = "https://classes.cs.siue.edu";
const MAX_LENGTH = 2000;

export type MoodleLinkResult =
    | { ok: true; url: string; term: string }
    | { ok: false; message: string };

export const MOODLE_MESSAGES = {
    empty: "Paste your Moodle calendar link first.",
    http: "The link has to start with https://. Copy it again from Moodle.",
    otherSite:
        "That doesn't look like a Moodle calendar link. It should start with https://classes.cs.siue.edu/.",
    otherPage:
        "That's a Moodle page, but not your calendar link. In Moodle, press Get calendar URL and copy the link it shows.",
    incomplete: "Part of the link is missing or wrong. Copy the whole link from Moodle and try again.",
};

// Checks a pasted link and rebuilds it with only the parts we need, asking for
// everything in the next 60 days whatever export options were picked.
// Plain patterns instead of the URL class on purpose: URL quietly repairs odd
// links ("/x/../", uppercase hosts) that the server would then refuse.
export function parseMoodleLink(input: string): MoodleLinkResult {
    const link = input.trim();
    const fail = (message: string): MoodleLinkResult => ({ ok: false, message });

    if (!link) return fail(MOODLE_MESSAGES.empty);
    if (/^http:\/\/classes\.cs\.siue\.edu(\/|$)/.test(link)) return fail(MOODLE_MESSAGES.http);
    if (input.length > MAX_LENGTH || !link.startsWith(`${SITE}/`)) {
        return fail(MOODLE_MESSAGES.otherSite);
    }

    const page = /^\/((?:spring|summer|fall)-20[0-9]{2})\/calendar\/export_execute\.php(?:\?([\s\S]*))?$/
        .exec(link.slice(SITE.length));
    if (!page) return fail(MOODLE_MESSAGES.otherPage);

    const term = page[1];
    const query = page[2] ?? "";
    const params = query.split("&");
    const userIds = params.filter(p => p.startsWith("userid=")).map(p => p.slice(7));
    const tokens = params.filter(p => p.startsWith("authtoken=")).map(p => p.slice(10));
    if (
        /[#\s]/.test(query)
        || userIds.length !== 1 || !/^[0-9]{1,10}$/.test(userIds[0])
        || tokens.length !== 1 || !/^[0-9a-fA-F]{40}$/.test(tokens[0])
    ) {
        return fail(MOODLE_MESSAGES.incomplete);
    }

    return {
        ok: true,
        term,
        url: `${SITE}/${term}/calendar/export_execute.php?userid=${userIds[0]}`
            + `&authtoken=${tokens[0].toLowerCase()}&preset_what=all&preset_time=recentupcoming`,
    };
}

// Moodle's page for a semester. The plain address opens whichever term SIUE
// picked, which can still be the last one, so link to the term when we know it.
export function moodleSite(semesterName: string): string {
    const term = semesterTerm(semesterName);
    return term ? `${SITE}/${term}` : SITE;
}

// --- Status text ---

// "Waiting for first sync", "Synced 7:02 AM", or "Sync problem"
export function connectionLabel(
    c: Pick<CalendarConnection, "lastStatus" | "lastSyncedAt">,
): { label: string; problem: boolean } {
    if (c.lastStatus === "error") return { label: "Sync problem", problem: true };
    if (c.lastStatus === "never" || !c.lastSyncedAt) {
        return { label: "Waiting for first sync", problem: false };
    }
    return { label: capitalize(syncedLabel(c.lastSyncedAt)), problem: false };
}

// "Never", or the time without the word "synced": "7:02 AM", "Nov 4, 7:02 AM"
export function lastSyncedText(lastSyncedAt: string | null): string {
    return lastSyncedAt ? syncedLabel(lastSyncedAt).replace("synced ", "") : "Never";
}

// "12 deadlines in 4 courses"
export function foundLabel(
    c: Pick<CalendarConnection, "lastItemCount" | "lastCourseCount">,
): string {
    if (c.lastItemCount == null || c.lastCourseCount == null) return "Nothing yet";
    const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
    return `${plural(c.lastItemCount, "deadline")} in ${plural(c.lastCourseCount, "course")}`;
}

// "You can sync again in 2 minutes."
export function syncWaitText(seconds: number): string {
    if (seconds <= 15) return "You can sync again in a few seconds.";
    const minutes = Math.ceil(seconds / 60);
    return `You can sync again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

function capitalize(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}
