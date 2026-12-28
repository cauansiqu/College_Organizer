/// <reference types="node" />
// Tests for the grade math. Run with `npm test` (Node's built-in runner).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Assignment, Category, Course } from "../types";
import {
    calculatedLetter,
    formatPercentage,
    getAssignmentPercentage,
    getLetterGrade,
    meetsCutoff,
    parseScore,
    summarizeCourse,
    summarizeGrades, thresholdsProblem,
} from "./grades.ts";

const THRESHOLDS = { gradeAMin: 90, gradeBMin: 80, gradeCMin: 70, gradeDMin: 60 };

// Builds an assignment; the tests only care about points and category.
function makeAssignment(
    pointsEarned: number | null,
    pointsPossible: number | null,
    categoryId: string | null = null
): Assignment {
    return {
        id: "a",
        courseId: "course",
        title: "Assignment",
        dueDate: "2026-01-15",
        priority: "Medium",
        completed: false,
        notes: "",
        pointsEarned,
        pointsPossible,
        categoryId,
    };
}

function makeCategory(id: string, weight: number | null): Category {
    return { id, courseId: "course", name: id, weight };
}

// Compares computed percentages while allowing for tiny floating-point error.
function assertClose(actual: number | null, expected: number) {
    assert.ok(
        actual !== null && Math.abs(actual - expected) < 1e-9,
        `expected about ${expected}, got ${actual}`
    );
}

describe("getAssignmentPercentage", () => {
    test("18/20 is 90", () => {
        assertClose(getAssignmentPercentage(makeAssignment(18, 20)), 90);
    });

    test("0/20 is 0, because a zero is a real grade", () => {
        assert.equal(getAssignmentPercentage(makeAssignment(0, 20)), 0);
    });

    test("missing earned or possible points is null", () => {
        assert.equal(getAssignmentPercentage(makeAssignment(null, 20)), null);
        assert.equal(getAssignmentPercentage(makeAssignment(18, null)), null);
    });

    test("0 possible points is null", () => {
        assert.equal(getAssignmentPercentage(makeAssignment(5, 0)), null);
    });
});

describe("summarizeGrades", () => {
    test("averages by points, not by percentage", () => {
        // Averaging the two percentages would give about 72 instead
        const result = summarizeGrades([makeAssignment(10, 10), makeAssignment(40, 90)]);
        assertClose(result.percentage, 50);
        assert.equal(result.earned, 50);
        assert.equal(result.possible, 100);
    });

    test("skips ungraded work", () => {
        const result = summarizeGrades([makeAssignment(18, 20), makeAssignment(null, 100)]);
        assertClose(result.percentage, 90);
        assert.equal(result.gradedCount, 1);
        assert.equal(result.totalCount, 2);
    });

    test("empty list is null", () => {
        assert.equal(summarizeGrades([]).percentage, null);
    });
});

describe("getLetterGrade", () => {
    test("uses the 90/80/70/60 cutoffs", () => {
        const cases: [number, string][] = [
            [90, "A"],
            [89.99, "B"],
            [80, "B"],
            [70, "C"],
            [60, "D"],
            [59.99, "F"],
        ];
        for (const [percentage, letter] of cases) {
            assert.equal(getLetterGrade(percentage, THRESHOLDS), letter, `${percentage}%`);
        }
    });

    test("uses a course's own cutoffs", () => {
        const strict = { gradeAMin: 93, gradeBMin: 85, gradeCMin: 77, gradeDMin: 70 };
        assert.equal(getLetterGrade(93, strict), "A");
        assert.equal(getLetterGrade(90, strict), "B");
        assert.equal(getLetterGrade(80, strict), "C");
        assert.equal(getLetterGrade(70, strict), "D");
        assert.equal(getLetterGrade(69, strict), "F");
    });
});

describe("meetsCutoff", () => {
    test("ignores floating-point error but not a real gap", () => {
        assert.equal(meetsCutoff(89.99999999999999, 90), true);
        assert.equal(meetsCutoff(89.99, 90), false);
    });
});

describe("formatPercentage", () => {
    test("cuts off after one decimal", () => {
        const cases: [number, string][] = [
            [90, "90%"],
            [89.6, "89.6%"],
            [89.96, "89.9%"],
            [89.99999999999999, "90%"],
            [110.00000000000001, "110%"],
            [66.66666, "66.6%"],
            [78.3, "78.3%"],
            [0, "0%"],
        ];
        for (const [percentage, text] of cases) {
            assert.equal(formatPercentage(percentage), text, `${percentage}`);
        }
    });

    test("the shown number always gets the same letter as the real one", () => {
        // Counts in whole hundredths so the 0.01 steps don't drift
        for (let hundredths = 0; hundredths <= 11000; hundredths++) {
            const real = hundredths / 100;
            const shown = parseFloat(formatPercentage(real));
            assert.equal(
                getLetterGrade(shown, THRESHOLDS),
                getLetterGrade(real, THRESHOLDS),
                `${real} is shown as ${shown}`
            );
        }
    });
});

describe("summarizeCourse", () => {
    test("no categories uses the flat average", () => {
        const result = summarizeCourse([makeAssignment(10, 10), makeAssignment(40, 90)], []);
        assert.equal(result.hasCategories, false);
        assertClose(result.percentage, 50);
    });

    test("weights each category", () => {
        const result = summarizeCourse(
            [makeAssignment(90, 100, "hw"), makeAssignment(70, 100, "exams")],
            [makeCategory("hw", 40), makeCategory("exams", 60)]
        );
        assertClose(result.percentage, 78);
    });

    test("an ungraded category doesn't count", () => {
        const result = summarizeCourse(
            [makeAssignment(90, 100, "hw"), makeAssignment(null, 100, "exams")],
            [makeCategory("hw", 40), makeCategory("exams", 60)]
        );
        assertClose(result.percentage, 90);
    });

    test("graded work with no category is counted but doesn't change the percentage", () => {
        const result = summarizeCourse(
            [
                makeAssignment(90, 100, "hw"),
                makeAssignment(70, 100, "exams"),
                makeAssignment(0, 100),
            ],
            [makeCategory("hw", 40), makeCategory("exams", 60)]
        );
        assertClose(result.percentage, 78);
        assert.equal(result.uncategorizedGradedCount, 1);
    });

    test("is null when the only graded category has weight 0 or null", () => {
        for (const weight of [0, null]) {
            const result = summarizeCourse(
                [makeAssignment(90, 100, "hw")],
                [makeCategory("hw", weight), makeCategory("exams", 60)]
            );
            assert.equal(result.percentage, null, `weight ${weight}`);
        }
    });

    test("rounding: an average of exactly 90 is an A", () => {
        // 76 * 0.3 + 96 * 0.7 is 90, but floating point gives 89.99999999999999
        const { percentage } = summarizeCourse(
            [makeAssignment(76, 100, "hw"), makeAssignment(96, 100, "exams")],
            [makeCategory("hw", 30), makeCategory("exams", 70)]
        );
        assert.ok(percentage !== null);
        assert.equal(getLetterGrade(percentage, THRESHOLDS), "A");
    });
});

describe("parseScore", () => {
    test("both filled", () => {
        assert.deepEqual(parseScore(" 18 ", "20"), { kind: "ok", earned: 18, possible: 20 });
        assert.deepEqual(parseScore("0", "20"), { kind: "ok", earned: 0, possible: 20 });
    });
    test("blank and half-filled pairs aren't errors", () => {
        assert.equal(parseScore(" ", "").kind, "blank");
        assert.equal(parseScore("18", "").kind, "incomplete");
        assert.equal(parseScore("", "20").kind, "incomplete");
    });
    test("rejects bad numbers", () => {
        assert.equal(parseScore("-1", "20").kind, "error");
        assert.equal(parseScore("abc", "20").kind, "error");
        assert.equal(parseScore("5", "0").kind, "error");
    });
});

describe("calculatedLetter", () => {
    const course: Course = {
        id: "course", name: "Course", professor: "", color: "", ...THRESHOLDS,
        credits: 3, officialGrade: null,
    };
    test("uses only the course's own work", () => {
        const other = { ...makeAssignment(0, 100), courseId: "other" };
        assert.equal(calculatedLetter(course, [makeAssignment(95, 100), other], []), "A");
    });
    test("null when nothing is graded", () => {
        assert.equal(calculatedLetter(course, [makeAssignment(null, null)], []), null);
        assert.equal(calculatedLetter(course, [], []), null);
    });
    test("uses category weights and the course's cutoffs", () => {
        const work = [makeAssignment(100, 100, "hw"), makeAssignment(70, 100, "exam")];
        const categories = [makeCategory("hw", 20), makeCategory("exam", 80)];
        assert.equal(calculatedLetter(course, work, categories), "C"); // 76%
        assert.equal(calculatedLetter({ ...course, gradeBMin: 75 }, work, categories), "B");
    });
});

describe("thresholdsProblem", () => {
    test("accepts the defaults, equal cutoffs, and the 0 and 100 limits", () => {
        assert.equal(thresholdsProblem(THRESHOLDS), null);
        assert.equal(thresholdsProblem({ gradeAMin: 100, gradeBMin: 80, gradeCMin: 80, gradeDMin: 0 }), null);
    });
    test("rejects values that aren't numbers from 0 to 100", () => {
        for (const bad of [NaN, Infinity, 101]) {
            assert.match(thresholdsProblem({ ...THRESHOLDS, gradeAMin: bad }) ?? "", /between 0 and 100/);
        }
        assert.match(thresholdsProblem({ ...THRESHOLDS, gradeDMin: -1 }) ?? "", /between 0 and 100/);
    });
    test("rejects cutoffs out of order", () => {
        assert.match(thresholdsProblem({ ...THRESHOLDS, gradeCMin: 85 }) ?? "", /greater than or equal/);
    });
});
