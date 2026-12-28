/// <reference types="node" />
// Tests for account preferences. Run with `npm test` (Node's built-in runner).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
    cutoffsLabel, cutoffsToMetadata, DEFAULT_CUTOFFS, leadingBlankDays, parseCutoffs,
    parseWeekStart, weekdayOrder,
} from "./preferences.ts";

describe("parseWeekStart", () => {
    test("keeps valid values and defaults to Sunday", () => {
        assert.equal(parseWeekStart("mon"), "mon");
        assert.equal(parseWeekStart("sun"), "sun");
        assert.equal(parseWeekStart(undefined), "sun");
        assert.equal(parseWeekStart("tue"), "sun");
    });
});

describe("parseCutoffs", () => {
    test("reads back what was saved", () => {
        const custom = { gradeAMin: 93, gradeBMin: 85, gradeCMin: 77.5, gradeDMin: 70 };
        assert.deepEqual(parseCutoffs(cutoffsToMetadata(custom)), custom);
    });
    test("missing or invalid values give the defaults", () => {
        for (const bad of [
            undefined, null, "90", {},
            { a: 90, b: 80, c: 70 },
            { a: "90", b: 80, c: 70, d: 60 },
            { a: 60, b: 70, c: 80, d: 90 },
            { a: 101, b: 80, c: 70, d: 60 },
        ]) {
            assert.deepEqual(parseCutoffs(bad), DEFAULT_CUTOFFS);
        }
    });
    test("label", () => {
        assert.equal(cutoffsLabel(DEFAULT_CUTOFFS), "A 90 · B 80 · C 70 · D 60");
    });
});

describe("calendar layout", () => {
    test("weekdayOrder", () => {
        assert.deepEqual(weekdayOrder("sun"), [0, 1, 2, 3, 4, 5, 6]);
        assert.deepEqual(weekdayOrder("mon"), [1, 2, 3, 4, 5, 6, 0]);
    });
    test("month starting on a Sunday", () => {
        const nov2026 = new Date(2026, 10, 1);
        assert.equal(nov2026.getDay(), 0);
        assert.equal(leadingBlankDays(nov2026, "sun"), 0);
        assert.equal(leadingBlankDays(nov2026, "mon"), 6);
    });
    test("month starting on a Monday", () => {
        const feb2027 = new Date(2027, 1, 1);
        assert.equal(feb2027.getDay(), 1);
        assert.equal(leadingBlankDays(feb2027, "sun"), 1);
        assert.equal(leadingBlankDays(feb2027, "mon"), 0);
    });
});
