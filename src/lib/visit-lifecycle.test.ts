import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { isVisitFinished } from "./visit-lifecycle";

describe("doctor queue visit lifecycle", () => {
  test("closed or completed visits leave the doctor queue even when the stage was not updated", () => {
    assert.equal(isVisitFinished({ status: "completed", current_stage: "consultation" }), true);
    assert.equal(isVisitFinished({ status: "closed", current_stage: null }), true);
    assert.equal(isVisitFinished({ status: "open", current_stage: "discharged" }), true);
  });
  test("open visits stay in the doctor queue", () => {
    assert.equal(isVisitFinished({ status: "open", current_stage: "consultation" }), false);
    assert.equal(isVisitFinished({ status: null, current_stage: null }), false);
  });
});
