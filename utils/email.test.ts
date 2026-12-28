/// <reference types="node" />
// Tests for the sign-up email rule. Run with `npm test` (Node's built-in runner).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSiueEmail } from "./email.ts";

// Same cases as the migration's dry run, so the app and the server agree
describe("isSiueEmail", () => {
    it("accepts @siue.edu in any letter case, ignoring outer spaces", () => {
        for (const email of ["a@siue.edu", "A@SIUE.EDU", "  a@Siue.edu ", "first.last+x@siue.edu"]) {
            assert.equal(isSiueEmail(email), true, email);
        }
    });

    it("refuses other domains, look-alikes and subdomains", () => {
        for (const email of [
            "a@gmail.com", "a@siue.edu.evil.com", "a@notsiue.edu", "a@mail.siue.edu", "a@siuexedu",
        ]) {
            assert.equal(isSiueEmail(email), false, email);
        }
    });

    it("refuses malformed input", () => {
        for (const email of ["", "@siue.edu", "siue.edu", "a@b@siue.edu", "a b@siue.edu", "a@siue.edu\nx@gmail.com"]) {
            assert.equal(isSiueEmail(email), false, JSON.stringify(email));
        }
    });
});
