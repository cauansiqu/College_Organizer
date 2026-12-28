/// <reference types="node" />
// Tests for Moodle calendar links. Run with `npm test` (Node's built-in runner).
// Every link here is made up. Never paste a real one: it works like a password.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
    MOODLE_MESSAGES, connectionLabel, foundLabel, lastSyncedText, moodleSite, parseMoodleLink,
    semesterTerm, syncWaitText, termLabel,
} from "./moodle.ts";

const TOKEN = "ab12".repeat(10);
const PAGE = "https://classes.cs.siue.edu/fall-2026/calendar/export_execute.php";
const BASE = `${PAGE}?userid=424242&authtoken=${TOKEN}`;
const LINK = `${BASE}&preset_what=all&preset_time=recentupcoming`;

// Same cases as the migration's dry run, so the app and the server agree
describe("parseMoodleLink: valid links", () => {
    for (const term of ["spring-2027", "summer-2027", "fall-2026"]) {
        it(`accepts ${term}`, () => {
            const url = LINK.replace("fall-2026", term);
            assert.deepEqual(parseMoodleLink(url), { ok: true, url, term });
        });
    }

    const normalized: [string, string][] = [
        ["other export options", `${BASE}&preset_what=courses&preset_time=weeknow`],
        ["no export options", BASE],
        ["reordered and extra options",
            `${PAGE}?preset_time=custom&authtoken=${TOKEN}&foo=1&userid=424242&preset_what=user`],
        ["outer spaces and new lines", `  \n${LINK}\n `],
        ["an uppercase token", LINK.replace(TOKEN, TOKEN.toUpperCase())],
    ];
    for (const [label, input] of normalized) {
        it(`normalizes ${label}`, () => {
            assert.deepEqual(parseMoodleLink(input), { ok: true, url: LINK, term: "fall-2026" });
        });
    }
});

describe("parseMoodleLink: refused links", () => {
    const { empty, http, otherSite, otherPage, incomplete } = MOODLE_MESSAGES;
    const cases: [string, string, string][] = [
        ["empty", "", empty],
        ["only spaces", "  \n ", empty],
        ["http", LINK.replace("https:", "http:"), http],
        ["not a link", "hello", otherSite],
        ["text before the link", `link: ${LINK}`, otherSite],
        ["another host", LINK.replace("classes.cs.siue.edu", "example.com"), otherSite],
        ["classes.cs.siue.edu.evil.com", LINK.replace("siue.edu/", "siue.edu.evil.com/"), otherSite],
        ["evil.com/classes.cs.siue.edu", LINK.replace("https://", "https://evil.com/"), otherSite],
        ["the link inside another site's query", `https://evil.com/?u=${LINK}`, otherSite],
        ["user@ before the host", LINK.replace("https://", "https://x@"), otherSite],
        ["the host used as a username", LINK.replace("siue.edu/", "siue.edu@evil.com/"), otherSite],
        ["a port", LINK.replace("siue.edu/", "siue.edu:8443/"), otherSite],
        ["a dot replaced", LINK.replace("cs.siue.edu", "csxsiue.edu"), otherSite],
        ["over 2000 characters", `${LINK}&z=${"a".repeat(2000)}`, otherSite],
        ["the home page", "https://classes.cs.siue.edu/", otherPage],
        ["the export form", LINK.replace("export_execute.php", "export.php"), otherPage],
        ["a path after .php", LINK.replace("export_execute.php", "export_execute.php/x"), otherPage],
        ["no term", LINK.replace("/fall-2026/", "/"), otherPage],
        ["an unknown term", LINK.replace("fall-2026", "winter-2026"), otherPage],
        ["/../ in the path", LINK.replace("/fall-2026/", "/x/../fall-2026/"), otherPage],
        ["an extra folder", LINK.replace("/fall-2026/", "/fall-2026/x/"), otherPage],
        ["nothing after .php", PAGE, incomplete],
        ["no token", LINK.replace(`&authtoken=${TOKEN}`, ""), incomplete],
        ["a 39-character token", LINK.replace(TOKEN, TOKEN.slice(1)), incomplete],
        ["a 41-character token", LINK.replace(TOKEN, `${TOKEN}a`), incomplete],
        ["a token that isn't hex", LINK.replace(TOKEN, `z${TOKEN.slice(1)}`), incomplete],
        ["no userid", LINK.replace("userid=424242&", ""), incomplete],
        ["an empty userid", LINK.replace("424242", ""), incomplete],
        ["a userid that isn't a number", LINK.replace("424242", "42x"), incomplete],
        ["two userids", `${LINK}&userid=5`, incomplete],
        ["two tokens", `${LINK}&authtoken=${"cd34".repeat(10)}`, incomplete],
        ["a # part", `${LINK}#x`, incomplete],
        ["a space inside", LINK.replace("&auth", " &auth"), incomplete],
        ["a second link on a new line", `${LINK}\nhttps://evil.com`, incomplete],
    ];
    for (const [label, input, message] of cases) {
        it(`refuses ${label}`, () => {
            assert.deepEqual(parseMoodleLink(input), { ok: false, message });
        });
    }
});

describe("terms", () => {
    it("converts between Moodle terms and semester names", () => {
        assert.equal(termLabel("fall-2026"), "Fall 2026");
        assert.equal(semesterTerm("Fall 2026"), "fall-2026");
        assert.equal(semesterTerm("  spring  2027 "), "spring-2027");
    });

    it("returns null for custom semester names", () => {
        for (const name of ["Senior year", "Fall", "Fall 2026 (part 2)", "Fall 1999", ""]) {
            assert.equal(semesterTerm(name), null, name);
        }
    });

    it("links to the semester's own Moodle site when it can", () => {
        assert.equal(moodleSite("Spring 2027"), "https://classes.cs.siue.edu/spring-2027");
        assert.equal(moodleSite("Senior year"), "https://classes.cs.siue.edu");
    });
});

describe("status text", () => {
    // No "Z", so this is local time and passes in every timezone
    const old = "2020-11-04T07:02:00";

    it("shows waiting, synced and problem", () => {
        assert.deepEqual(connectionLabel({ lastStatus: "never", lastSyncedAt: null }),
            { label: "Waiting for first sync", problem: false });
        assert.deepEqual(connectionLabel({ lastStatus: "ok", lastSyncedAt: old }),
            { label: "Synced Nov 4, 7:02 AM", problem: false });
        // A problem wins even when an earlier sync worked
        assert.deepEqual(connectionLabel({ lastStatus: "error", lastSyncedAt: old }),
            { label: "Sync problem", problem: true });
    });

    it("shows the last sync time", () => {
        assert.equal(lastSyncedText(null), "Never");
        assert.equal(lastSyncedText(old), "Nov 4, 7:02 AM");
    });

    it("counts what was found", () => {
        assert.equal(foundLabel({ lastItemCount: null, lastCourseCount: null }), "Nothing yet");
        assert.equal(foundLabel({ lastItemCount: 12, lastCourseCount: 4 }), "12 deadlines in 4 courses");
        assert.equal(foundLabel({ lastItemCount: 1, lastCourseCount: 1 }), "1 deadline in 1 course");
        assert.equal(foundLabel({ lastItemCount: 0, lastCourseCount: 0 }), "0 deadlines in 0 courses");
    });

    it("says how long to wait before syncing again", () => {
        assert.equal(syncWaitText(120), "You can sync again in 2 minutes.");
        assert.equal(syncWaitText(61), "You can sync again in 2 minutes.");
        assert.equal(syncWaitText(60), "You can sync again in 1 minute.");
        assert.equal(syncWaitText(15), "You can sync again in a few seconds.");
    });
});
