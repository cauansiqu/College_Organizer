/// <reference types="node" />
// Tests for synced-assignment text. Run with `npm test`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deleteConfirmation } from "./sync.ts";

describe("deleteConfirmation", () => {
    it("says a Moodle item won't come back", () => {
        assert.deepEqual(deleteConfirmation({ title: "HW5", source: "moodle" }), {
            title: 'Delete "HW5"?',
            message: "This came from Moodle. Once deleted, it won't be added back by the next sync.",
        });
    });

    it("keeps the usual question for everything else", () => {
        // Only Moodle deletions are remembered, so Blackboard must not promise it
        for (const a of [undefined, { title: "HW5", source: "manual" as const }, { title: "HW5", source: "blackboard" as const }]) {
            assert.deepEqual(deleteConfirmation(a), { title: "Delete Assignment", message: "Are you sure?" });
        }
    });
});
