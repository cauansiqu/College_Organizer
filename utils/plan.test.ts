/// <reference types="node" />
// Tests for the planner sync status. Run with `npm test`.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CLASSES_MAX_HOURS, SHIFTS_MAX_HOURS, syncStatus } from "./plan.ts";

// Built from local parts, so results are the same in any timezone.
// Wednesday, Jan 20, 2027, 6:00 PM
const NOW = new Date(2027, 0, 20, 18, 0);
const at = (...parts: [number, number, number, number, number]) => new Date(...parts).toISOString();

describe("syncStatus label", () => {
    const label = (iso: string, now = NOW) => syncStatus(iso, now, CLASSES_MAX_HOURS).label;

    test("today and yesterday", () => {
        assert.equal(label(at(2027, 0, 20, 17, 53)), "Today 5:53 PM");
        assert.equal(label(at(2027, 0, 19, 8, 53)), "Yesterday 8:53 AM");
    });
    test("yesterday goes by calendar day, not hours", () => {
        const justAfterMidnight = new Date(2027, 0, 20, 0, 5);
        assert.equal(label(at(2027, 0, 19, 23, 55), justAfterMidnight), "Yesterday 11:55 PM");
    });
    test("weekday for the last 6 days, then a date", () => {
        assert.equal(label(at(2027, 0, 18, 8, 53)), "Mon 8:53 AM");
        assert.equal(label(at(2027, 0, 14, 8, 53)), "Thu 8:53 AM");
        assert.equal(label(at(2027, 0, 13, 8, 53)), "Jan 13");
    });
    test("adds the year when it isn't this one", () => {
        assert.equal(label(at(2026, 11, 3, 8, 53)), "Dec 3, 2026");
    });
});

describe("syncStatus late", () => {
    const hoursBefore = (h: number, extraMs = 0) =>
        new Date(NOW.getTime() - h * 3600000 - extraMs).toISOString();

    for (const max of [CLASSES_MAX_HOURS, SHIFTS_MAX_HOURS]) {
        test(`exactly ${max} hours is fine, one ms more is late`, () => {
            assert.equal(syncStatus(hoursBefore(max), NOW, max).late, false);
            assert.equal(syncStatus(hoursBefore(max, 1), NOW, max).late, true);
        });
    }
    test("never synced", () => {
        assert.deepEqual(syncStatus(null, NOW, CLASSES_MAX_HOURS), { label: "Never", late: false });
        assert.deepEqual(syncStatus(undefined, NOW, CLASSES_MAX_HOURS), { label: "Never", late: false });
    });
});
