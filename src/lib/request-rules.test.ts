import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canDecideRequest, isRequestApprover, STORE_REQUEST_CATEGORIES } from "./request-rules";

describe("internal request approvers", () => {
  it("lets the Storekeeper and Facility Admin decide equipment and procurement requests", () => {
    for (const role of ["store_keeper", "facility_admin"] as const)
      for (const category of ["equipment", "procurement", "maintenance", "it_support"])
        assert.equal(canDecideRequest([role], category), true);
  });
  it("keeps HR requests with HR, not the store or Facility Admin", () => {
    assert.equal(canDecideRequest(["store_keeper"], "hr"), false);
    assert.equal(canDecideRequest(["facility_admin"], "hr"), false);
    assert.equal(canDecideRequest(["hr_officer"], "hr"), true);
  });
  it("no longer sends equipment requests to HR", () => {
    assert.equal(canDecideRequest(["hr_manager"], "equipment"), false);
    assert.equal(STORE_REQUEST_CATEGORIES.includes("hr"), false);
  });
  it("gives ordinary staff no approver inbox", () => assert.equal(isRequestApprover(["nurse", "doctor"]), false));
});
