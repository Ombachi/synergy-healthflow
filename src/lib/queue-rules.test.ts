import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canCompleteQueueEntry } from "./queue-rules";

describe("queue completion", () => {
  it("stops receptionists from closing triage", () => {
    assert.equal(canCompleteQueueEntry(["receptionist"], "triage"), false);
  });
  it("lets nurses close triage", () => {
    assert.equal(canCompleteQueueEntry(["nurse"], "triage"), true);
    assert.equal(canCompleteQueueEntry(["receptionist", "nurse"], "triage"), true);
  });
});
