/// <reference types="node" />
// Tests for the profile display helpers. Run with `npm test` (Node's built-in runner).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { graduationYears, initials, parseGraduationTerm, profileSummary } from "./profile.ts";

describe("initials", () => {
    test("first and last name", () => {
        assert.equal(initials("Cauan Siqueira", "x@example.com"), "CS");
        assert.equal(initials("  ana maria  da silva ", null), "AS");
    });
    test("one name gives one letter", () => {
        assert.equal(initials("cauan", null), "C");
    });
    test("falls back to the email, then to ?", () => {
        assert.equal(initials(null, "student@siue.edu"), "S");
        assert.equal(initials("   ", ""), "?");
    });
});

describe("profileSummary", () => {
    test("joins major, school and term", () => {
        assert.equal(
            profileSummary({ major: "Computer Science", school: "SIUE", graduationTerm: "Spring 2027" }),
            "Computer Science · SIUE · Spring 2027",
        );
    });
    test("skips empty parts", () => {
        assert.equal(profileSummary({ major: null, school: "SIUE", graduationTerm: " " }), "SIUE");
    });
    test("empty or missing profile is an empty string", () => {
        assert.equal(profileSummary({ major: null, school: null, graduationTerm: null }), "");
        assert.equal(profileSummary(null), "");
    });
});

describe("graduationYears", () => {
    test("starts this year through November", () => {
        assert.deepEqual(
            graduationYears(new Date(2026, 10, 30)),
            [2026, 2027, 2028, 2029, 2030, 2031, 2032],
        );
    });
    test("starts next year in December", () => {
        assert.deepEqual(
            graduationYears(new Date(2026, 11, 1)),
            [2027, 2028, 2029, 2030, 2031, 2032, 2033],
        );
    });
});

describe("parseGraduationTerm", () => {
    test("splits a stored term", () => {
        assert.deepEqual(parseGraduationTerm("Fall 2028"), { season: "Fall", year: 2028 });
    });
    test("unknown text comes back empty", () => {
        assert.deepEqual(parseGraduationTerm("May 2027"), { season: null, year: null });
        assert.deepEqual(parseGraduationTerm(null), { season: null, year: null });
    });
});
