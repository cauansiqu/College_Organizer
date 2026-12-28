/// <reference types="node" />
// Tests for the Moodle sync rules. Run with `npm test`. All feeds are made up.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildItems, cleanTitle, courseCode, itemType, parseFeed } from "./feed.ts";
import { semesterProblem } from "./terms.ts";

const SITE = "@classes.cs.siue.edu/fall-2026";
const NOW = new Date("2026-11-05T18:00:00Z");
const bytes = (text: string) => new TextEncoder().encode(text);

function calendar(...events: string[][]): Uint8Array {
    const body = events.flatMap(lines => ["BEGIN:VEVENT", ...lines, "END:VEVENT"]);
    return bytes(["BEGIN:VCALENDAR", "METHOD:PUBLISH", ...body, "END:VCALENDAR", ""].join("\r\n"));
}

function event(id: number, title: string, start: string, category: string | null = "cs476-001"): string[] {
    return [
        `UID:${id}${SITE}`, `SUMMARY:${title}`, `DTSTART:${start}`, `DTEND:${start}`,
        ...(category ? [`CATEGORIES:${category}`] : []),
    ];
}

function build(...events: string[][]) {
    const parsed = parseFeed(calendar(...events));
    assert.ok(parsed);
    return buildItems(parsed, NOW);
}

describe("parseFeed", () => {
    it("reads an event", () => {
        assert.deepEqual(parseFeed(calendar(event(1, "HW5 is due", "20261110T040500Z"))), [{
            uid: `1${SITE}`, title: "HW5 is due", category: "cs476-001",
            start: new Date("2026-11-10T04:05:00Z"), end: new Date("2026-11-10T04:05:00Z"),
        }]);
    });

    it("joins folded lines, with a space or a tab", () => {
        const feed = calendar(["UID:1@x", "SUMMARY:Pairwise Seq", " uence Align", "\tment"]);
        assert.equal(parseFeed(feed)?.[0].title, "Pairwise Sequence Alignment");
    });

    it("joins a fold in the middle of an accented letter", () => {
        const [before, after] = ["BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1@x\r\nSUMMARY:Caf", "\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"];
        const feed = new Uint8Array([...bytes(before), 0xc3, 13, 10, 32, 0xa9, ...bytes(after)]);
        assert.equal(parseFeed(feed)?.[0].title, "Café");
    });

    it("unescapes commas, semicolons, backslashes and new lines", () => {
        const feed = calendar(["UID:1@x", String.raw`SUMMARY:Read 1\, 2\; and C:\\new\nToday`]);
        assert.equal(parseFeed(feed)?.[0].title, "Read 1, 2; and C:\\new\nToday");
    });

    it("handles missing fields", () => {
        const events = parseFeed(calendar(["SUMMARY:No id"], ["UID:2@x"], ["UID:3@x", "DTSTART;VALUE=DATE:20261110"]));
        assert.deepEqual(events, [
            { uid: "2@x", title: "", start: null, end: null, category: null },
            { uid: "3@x", title: "", start: null, end: null, category: null },
        ]);
    });

    it("ignores text inside a nested alarm, and reads quoted parameters", () => {
        const feed = calendar([
            "UID:1@x", "BEGIN:VALARM", "SUMMARY:Alarm", "END:VALARM", 'SUMMARY;X="a:b":Real',
        ]);
        assert.equal(parseFeed(feed)?.[0].title, "Real");
    });

    it("accepts an empty calendar and plain \\n line ends", () => {
        assert.deepEqual(parseFeed(calendar()), []);
        assert.deepEqual(parseFeed(bytes("BEGIN:VCALENDAR\nEND:VCALENDAR")), []);
    });

    it("refuses anything that isn't a complete calendar", () => {
        const whole = new TextDecoder().decode(calendar(event(1, "HW", "20261110T040500Z")));
        for (const text of ["", "Invalid authentication", "<html></html>", whole.slice(0, -20)]) {
            assert.equal(parseFeed(bytes(text)), null, text);
        }
    });
});

describe("buildItems", () => {
    it("makes one item per event", () => {
        const { items, feedIds } = build(event(1, "HW5 - BFS with Scheme is due", "20261110T040500Z", "cs330-001"));
        assert.deepEqual(items, [{
            ids: [`moodle:1${SITE}`], title: "HW5 - BFS with Scheme", due_at: "2026-11-10T04:05:00.000Z",
            notes: null, item_type: "hw", priority: "Medium", course_code: "CS 330", add: true,
        }]);
        assert.deepEqual(feedIds, [`moodle:1${SITE}`]);
    });

    it("joins opens and closes, due at the close time, in any order", () => {
        const opens = event(10, "Quiz-Test 1 opens", "20261106T130000Z");
        const closes = event(11, "Quiz-Test 1 closes", "20261107T050000Z");
        for (const feed of [[opens, closes], [closes, opens]]) {
            const { items, feedIds } = build(...feed);
            assert.equal(items.length, 1);
            assert.deepEqual(items[0].ids, [`moodle:11${SITE}`, `moodle:10${SITE}`]);
            assert.equal(items[0].title, "Quiz-Test 1");
            assert.equal(items[0].due_at, "2026-11-07T05:00:00.000Z");
            assert.equal(items[0].notes, "Opens Fri Nov 6, 7:00 AM.");
            assert.equal(items[0].priority, "High");
            assert.equal(feedIds.length, 2);
        }
    });

    it("doesn't join the same title from different courses", () => {
        const { items } = build(
            event(1, "Quiz 1 opens", "20261106T130000Z", "cs330-001"),
            event(2, "Quiz 1 closes", "20261107T050000Z", "cs476-001"),
        );
        assert.equal(items.length, 1);
        assert.equal(items[0].notes, null);
    });

    it("skips an opening with no close, but still counts it as in Moodle", () => {
        const { items, feedIds } = build(event(1, "Quiz 1 opens", "20261106T130000Z"));
        assert.deepEqual(items, []);
        assert.equal(feedIds.length, 1);
    });

    it("skips personal and site-wide events, but still counts them", () => {
        const { items, feedIds } = build(
            event(1, "Dentist", "20261110T150000Z", null),
            event(2, "Moodle maintenance", "20261110T150000Z", "Site events"),
        );
        assert.deepEqual(items, []);
        assert.equal(feedIds.length, 2);
    });

    it("keeps a course event with no readable code", () => {
        assert.equal(build(event(1, "Survey", "20261110T150000Z", "senior-lounge")).items[0].course_code, null);
    });

    it("doesn't add events that ended more than a day ago", () => {
        const adds = build(
            event(1, "A", "20261104T175900Z"), event(2, "B", "20261104T180100Z"),
        ).items.map(i => i.add);
        assert.deepEqual(adds, [false, true]);
    });

    it("skips an event with no time and a repeated id", () => {
        const { items } = build(
            [`UID:1${SITE}`, "SUMMARY:No time", "CATEGORIES:cs476-001"],
            event(2, "Twice", "20261110T150000Z"), event(2, "Twice", "20261110T150000Z"),
        );
        assert.equal(items.length, 1);
    });
});

describe("cleanTitle", () => {
    const cases: [string, string][] = [
        ["HW5 is due", "HW5"],
        ["Quiz 1 opens", "Quiz 1"],
        ["Quiz 1 closes", "Quiz 1"],
        ["HW5 - Due Nov 9", "HW5"],
        ["HW5 - Due Nov 9 is due", "HW5"],
        ["HW5 – Due: Monday 11/9 at 11pm", "HW5"],
        ["HW5 (due 11/9)", "HW5"],
        ["HW5, due by Friday", "HW5"],
        ["Essay - Due diligence", "Essay - Due diligence"],
        ["What is due process", "What is due process"],
        ["Project 1: Pairwise Alignment", "Project 1: Pairwise Alignment"],
        ["", "Untitled"],
    ];
    for (const [input, expected] of cases) {
        it(`"${input}" -> "${expected}"`, () => assert.equal(cleanTitle(input), expected));
    }
});

describe("itemType", () => {
    const cases: Record<string, string[]> = {
        exam: ["Midterm", "Final", "Exam 2", "Final Exam", "Exam3"],
        project: ["Project 2: UPGMA", "Final Presentation (submit)", "Final Project", "Sprint Report #3/#4", "Milestone 1", "Lab Report"],
        quiz: ["Quiz-Test 2", "Test 2 - CS 330", "Quiz3"],
        reading: ["Reading 4", "Readings for Monday"],
        post: ["Discussion 1", "Intro post"],
        lab: ["Lab 5", "Lab5"],
        hw: ["HW6prolog1", "HWbonus", "Homework 1", "Exercises 3: Sequence Assembly", "Wireshark Assignment: Network Layer"],
        other: ["P2", "Testing survey", "Examples", "Label the diagram"],
    };
    for (const [type, titles] of Object.entries(cases)) {
        for (const title of titles) {
            it(`"${title}" is ${type}`, () => assert.equal(itemType(title), type));
        }
    }
});

describe("courseCode", () => {
    it("reads the code from the category", () => {
        assert.equal(courseCode("cs476-001"), "CS 476");
        assert.equal(courseCode("CYE383-001"), "CYE 383");
        assert.equal(courseCode("CS 140-DC1"), "CS 140");
        for (const other of [null, "", "senior-lounge", "cs4760", "2026"]) {
            assert.equal(courseCode(other), null, String(other));
        }
    });
});

describe("semesterProblem", () => {
    it("is null when the link matches the current semester", () => {
        assert.equal(semesterProblem("spring-2027", " spring 2027 "), null);
    });

    it("explains a newer link, an older link and a custom name", () => {
        assert.equal(semesterProblem("spring-2027", "Fall 2026"),
            "Your Moodle link is for Spring 2027, but your current semester is Fall 2026. Start the new semester in Settings first, or paste the right link.");
        assert.equal(semesterProblem("fall-2026", "Spring 2027"),
            "Your Moodle link is for Fall 2026, but your current semester is Spring 2027. Paste your Spring 2027 link to keep syncing.");
        assert.equal(semesterProblem("fall-2026", "Senior year"),
            'Your current semester is named "Senior year", so the app can\'t tell if it matches your Fall 2026 link. Rename it to "Fall 2026" in Settings to sync.');
        // Same year: summer comes after spring
        assert.match(semesterProblem("summer-2027", "Spring 2027") ?? "", /Start the new semester/);
        assert.ok(semesterProblem("fall-2026", null));
    });

    it("fits the 200 characters the database keeps, even with the longest name", () => {
        assert.ok((semesterProblem("summer-2027", "x".repeat(40)) ?? "").length <= 200);
    });
});
