/// <reference types="node" />
// Tests for semester names and GPA math. Run with `npm test` (Node's built-in runner).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { GpaCourse } from "./semesters.ts";
import {
    countedCredits, courseLetter, cumulativeGpa, formatGpa, gradePoints, isRealDate, parseCredits,
    semesterFormError, semesterGpa, semesterNameForDate, suggestNextTermName,
} from "./semesters.ts";

describe("semesterNameForDate", () => {
    test("maps each part of the year to a term", () => {
        assert.equal(semesterNameForDate(new Date(2027, 0, 1)), "Spring 2027");
        assert.equal(semesterNameForDate(new Date(2027, 4, 31)), "Spring 2027");
        assert.equal(semesterNameForDate(new Date(2027, 5, 1)), "Summer 2027");
        assert.equal(semesterNameForDate(new Date(2027, 7, 1)), "Fall 2027");
        assert.equal(semesterNameForDate(new Date(2027, 10, 30)), "Fall 2027");
    });
    test("December is next year's spring", () => {
        assert.equal(semesterNameForDate(new Date(2026, 11, 1)), "Spring 2027");
    });
});

describe("suggestNextTermName", () => {
    test("moves to the next term", () => {
        assert.equal(suggestNextTermName("Fall 2026"), "Spring 2027");
        assert.equal(suggestNextTermName("Spring 2027"), "Fall 2027");
        assert.equal(suggestNextTermName("Summer 2027"), "Fall 2027");
    });
    test("ignores case and extra spaces", () => {
        assert.equal(suggestNextTermName("  fall  2026 "), "Spring 2027");
    });
    test("anything else uses today's date", () => {
        const today = new Date(2027, 8, 1);
        assert.equal(suggestNextTermName("Junior year", today), "Fall 2027");
        assert.equal(suggestNextTermName("Fall 26", today), "Fall 2027");
        assert.equal(suggestNextTermName("", today), "Fall 2027");
    });
});

describe("gradePoints", () => {
    test("4.0 scale without plus/minus", () => {
        assert.deepEqual((["A", "B", "C", "D", "F"] as const).map(gradePoints), [4, 3, 2, 1, 0]);
    });
});

describe("courseLetter", () => {
    test("official grade overrides the calculated one", () => {
        assert.equal(courseLetter({ officialGrade: "B" }, "A"), "B");
    });
    test("an official F still counts as set", () => {
        assert.equal(courseLetter({ officialGrade: "F" }, "A"), "F");
    });
    test("falls back to the calculated letter", () => {
        assert.equal(courseLetter({ officialGrade: null }, "C"), "C");
    });
    test("no letter without either", () => {
        assert.equal(courseLetter({ officialGrade: null }, null), null);
    });
});

describe("semesterGpa", () => {
    test("weights by credits", () => {
        // (4*4 + 2*1) / 5
        assert.equal(semesterGpa([{ credits: 4, letter: "A" }, { credits: 1, letter: "C" }]), 3.6);
    });
    test("leaves out courses with no letter", () => {
        const courses: GpaCourse[] = [{ credits: 3, letter: "B" }, { credits: 12, letter: null }];
        assert.equal(semesterGpa(courses), 3);
        assert.equal(countedCredits(courses), 3);
    });
    test("an F counts as 0, not as ungraded", () => {
        assert.equal(semesterGpa([{ credits: 3, letter: "A" }, { credits: 3, letter: "F" }]), 2);
    });
    test("all F is 0, not null", () => {
        assert.equal(semesterGpa([{ credits: 3, letter: "F" }]), 0);
    });
    test("null when nothing counts", () => {
        assert.equal(semesterGpa([]), null);
        assert.equal(semesterGpa([{ credits: 3, letter: null }]), null);
    });
});

describe("cumulativeGpa", () => {
    test("pools credits instead of averaging semester GPAs", () => {
        const big: GpaCourse[] = [{ credits: 12, letter: "A" }];
        const small: GpaCourse[] = [{ credits: 3, letter: "C" }];
        // (48 + 6) / 15 = 3.6; averaging 4.0 and 2.0 would give 3.0
        assert.equal(cumulativeGpa([big, small]), 3.6);
    });
    test("skips empty and ungraded semesters", () => {
        assert.equal(cumulativeGpa([[], [{ credits: 3, letter: null }], [{ credits: 3, letter: "B" }]]), 3);
    });
    test("null with no semesters", () => {
        assert.equal(cumulativeGpa([]), null);
    });
});

describe("formatGpa", () => {
    test("always two decimals", () => {
        assert.equal(formatGpa(4), "4.00");
        assert.equal(formatGpa(3.5), "3.50");
        assert.equal(formatGpa(0), "0.00");
    });
    test("cuts off instead of rounding up", () => {
        assert.equal(formatGpa(3.996), "3.99");
        assert.equal(formatGpa(11 / 3), "3.66");
    });
    test("isn't fooled by floating point", () => {
        assert.equal(formatGpa(3.2999999999999994), "3.30");
        // 0.1-style credits: exactly 3.3, but the raw sums aren't exact
        assert.equal(formatGpa(semesterGpa([{ credits: 0.3, letter: "A" }, { credits: 0.7, letter: "B" }])), "3.30");
    });
    test("dash for no GPA", () => {
        assert.equal(formatGpa(null), "—");
    });
});

describe("parseCredits", () => {
    test("accepts 0.5 to 12", () => {
        assert.equal(parseCredits("3"), 3);
        assert.equal(parseCredits(" 1.5 "), 1.5);
        assert.equal(parseCredits("0.5"), 0.5);
        assert.equal(parseCredits(".5"), 0.5);
        assert.equal(parseCredits("12"), 12);
    });
    test("rejects everything else", () => {
        for (const bad of ["", "0", "0.4", "12.5", "-3", "abc", "3abc", "1e1", "."]) {
            assert.equal(parseCredits(bad), null, bad);
        }
    });
});

describe("isRealDate", () => {
    test("accepts real days", () => {
        assert.equal(isRealDate("2027-01-11"), true);
        assert.equal(isRealDate("2028-02-29"), true);
    });
    test("rejects days that don't exist", () => {
        assert.equal(isRealDate("2027-13-45"), false);
        assert.equal(isRealDate("2027-02-29"), false);
        assert.equal(isRealDate(""), false);
    });
});

describe("semesterFormError", () => {
    test("dates are optional", () => {
        assert.equal(semesterFormError("Fall 2026", "", ""), null);
        assert.equal(semesterFormError("Fall 2026", "2026-08-24", ""), null);
        assert.equal(semesterFormError("Fall 2026", "2026-08-24", "2026-08-24"), null);
    });
    test("catches bad names and dates", () => {
        assert.ok(semesterFormError("   ", "", ""));
        assert.ok(semesterFormError("x".repeat(41), "", ""));
        assert.ok(semesterFormError("Fall 2026", "2026-12-18", "2026-08-24"));
        assert.ok(semesterFormError("Fall 2026", "2026-02-30", ""));
    });
});
