/// <reference types="node" />
// Tests for the CSV and calendar builders. Run with `npm test`.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Assignment, Course, Semester } from "../types";
import { buildExportRows, exportFileName, toCsv, toIcs, type ExportRow } from "./export.ts";

const NOW = new Date("2027-01-15T18:30:00.000Z");

function assignment(overrides: Partial<Assignment> = {}): Assignment {
    return {
        id: "a1", courseId: "c1", title: "Essay", dueDate: "2027-03-04", priority: "High",
        completed: false, notes: "", pointsEarned: null, pointsPossible: null, categoryId: null,
        ...overrides,
    };
}

function course(overrides: Partial<Course> = {}): Course {
    return {
        id: "c1", name: "Operating Systems", professor: "", color: "#000000", code: "CS 330",
        gradeAMin: 90, gradeBMin: 80, gradeCMin: 70, gradeDMin: 60,
        semesterId: "s1", credits: 3, officialGrade: null,
        ...overrides,
    };
}

function row(a: Partial<Assignment> = {}, c: Partial<Course> | null = {}): ExportRow {
    return {
        assignment: assignment(a),
        course: c && course(c),
        semesterName: c ? "Spring 2027" : "",
    };
}

// The first data row, without the BOM, header or final line break
const csvRow = (r: ExportRow) => toCsv([r]).split("\r\n").slice(1, -1).join("\r\n");
// Undoes line folding, the way a calendar app reads the file
const icsLines = (r: ExportRow) => toIcs([r], NOW).replace(/\r\n /g, "").split("\r\n");

describe("buildExportRows", () => {
    const semester: Semester = {
        id: "s1", name: "Spring 2027", startDate: null, endDate: null, isCurrent: true, createdAt: "",
    };
    test("joins course and semester, sorted by due date", () => {
        const rows = buildExportRows([semester], [course()], [
            assignment({ id: "late", dueDate: "2027-04-01" }),
            assignment({ id: "none", courseId: "", dueDate: "2027-02-01" }),
        ]);
        assert.deepEqual(rows.map((r) => r.assignment.id), ["none", "late"]);
        assert.equal(rows[0].course, null);
        assert.equal(rows[0].semesterName, "");
        assert.equal(rows[1].course?.code, "CS 330");
        assert.equal(rows[1].semesterName, "Spring 2027");
    });
});

describe("exportFileName", () => {
    test("makes safe names", () => {
        assert.equal(exportFileName("Spring 2027", "csv"), "college-organizer-spring-2027.csv");
        assert.equal(exportFileName("All semesters", "ics"), "college-organizer-all-semesters.ics");
        assert.equal(exportFileName("Verão / 2027", "csv"), "college-organizer-verao-2027.csv");
        assert.equal(exportFileName("🎓", "csv"), "college-organizer-semester.csv");
    });
});

describe("toCsv", () => {
    test("starts with a BOM and the header", () => {
        const csv = toCsv([]);
        assert.equal(csv.charCodeAt(0), 0xfeff);
        assert.equal(
            csv.slice(1),
            "Semester,Course code,Course,Title,Type,Due date,Due time,Priority,Completed," +
            "Points earned,Points possible,Percentage,Notes\r\n",
        );
    });
    test("a full row", () => {
        // Built from local parts, so the expected time holds in any timezone
        const dueAt = new Date(2027, 2, 4, 23, 59).toISOString();
        assert.equal(
            csvRow(row({ dueAt, itemType: "exam", completed: true, pointsEarned: 43, pointsPossible: 48 })),
            "Spring 2027,CS 330,Operating Systems,Essay,exam,2027-03-04,11:59 PM,High,Yes,43,48,89.5%,",
        );
    });
    test("no course, no time, no grade", () => {
        assert.equal(csvRow(row({}, null)), ",,,Essay,,2027-03-04,,High,No,,,,");
    });
    test("no code, and a score of 0 isn't blank", () => {
        assert.equal(
            csvRow(row({ pointsEarned: 0, pointsPossible: 10 }, { code: null })),
            "Spring 2027,,Operating Systems,Essay,,2027-03-04,,High,No,0,10,0%,",
        );
    });
    test("escapes quotes, commas and newlines", () => {
        const line = csvRow(row({ title: 'Read "Dune", ch. 1', notes: "one\ntwo" }));
        assert.ok(line.includes(',"Read ""Dune"", ch. 1",'));
        assert.ok(line.endsWith(',"one\ntwo"'));
    });
    test("guards against formulas", () => {
        for (const start of ["=", "+", "-", "@", "\t"]) {
            assert.ok(csvRow(row({ title: `${start}1` })).includes(`,'${start}1,`));
        }
        // Guarded and quoted together
        assert.ok(csvRow(row({ title: '=A1,"x"' })).includes(`,"'=A1,""x""",`));
        // Only the first character matters
        assert.ok(csvRow(row({ title: "1-2" })).includes(",1-2,"));
    });
    test("keeps emoji", () => {
        assert.ok(csvRow(row({ title: "Projeto é 🚀" })).includes(",Projeto é 🚀,"));
    });
});

describe("toIcs", () => {
    test("calendar wrapper with CRLF line endings", () => {
        const ics = toIcs([row()], NOW);
        assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:"));
        assert.ok(ics.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n"));
        assert.equal(ics.replace(/\r\n/g, "").includes("\n"), false);
    });
    test("all-day event ends the next day", () => {
        assert.deepEqual(icsLines(row({ dueDate: "2027-02-28" })).slice(3, 10), [
            "BEGIN:VEVENT",
            "UID:a1@college-organizer",
            "DTSTAMP:20270115T183000Z",
            "DTSTART;VALUE=DATE:20270228",
            "DTEND;VALUE=DATE:20270301",
            "SUMMARY:Due: CS 330 · Essay",
            "END:VEVENT",
        ]);
    });
    test("timed event is the 30 minutes before the due time, in UTC", () => {
        // Postgres returns an offset like +00:00, not Z
        const lines = icsLines(row({ dueAt: "2027-03-05T00:10:00+00:00" }));
        assert.ok(lines.includes("DTSTART:20270304T234000Z"));
        assert.ok(lines.includes("DTEND:20270305T001000Z"));
    });
    test("course name without a code, and no course at all", () => {
        assert.ok(icsLines(row({}, { code: null })).includes("SUMMARY:Due: Operating Systems · Essay"));
        assert.ok(icsLines(row({}, null)).includes("SUMMARY:Due: Essay"));
    });
    test("escapes special characters", () => {
        assert.ok(
            icsLines(row({ title: "a\\b, c; d\ne" }, null)).includes("SUMMARY:Due: a\\\\b\\, c\\; d\\ne"),
        );
    });
    test("folds at 75 bytes without splitting an emoji", () => {
        const title = "🚀 é ".repeat(40).trim();
        const ics = toIcs([row({ title })], NOW);
        const physical = ics.split("\r\n");
        assert.ok(physical.some((l) => l.startsWith(" ")));
        for (const line of physical) {
            assert.ok(Buffer.byteLength(line, "utf8") <= 75);
            // A split emoji would leave a lone surrogate, which encodes to U+FFFD
            assert.equal(Buffer.from(line, "utf8").toString("utf8"), line);
        }
        assert.ok(icsLines(row({ title })).includes(`SUMMARY:Due: CS 330 · ${title}`));
    });
    test("a line of exactly 75 bytes isn't folded", () => {
        const title = "x".repeat(75 - "SUMMARY:Due: ".length);
        assert.ok(toIcs([row({ title }, null)], NOW).includes(`\r\nSUMMARY:Due: ${title}\r\n`));
        assert.ok(toIcs([row({ title: `${title}y` }, null)], NOW).includes("\r\n y\r\n"));
    });
});
