import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dischargeView, splitByVisit } from "./visit-sections";

describe("dischargeView", () => {
  it("shows the outpatient form only when the visit has no admission", () => {
    assert.equal(dischargeView(null), "outpatient");
    assert.equal(dischargeView(undefined), "outpatient");
  });
  it("shows discharge planning while the patient is still admitted", () => {
    assert.equal(dischargeView({ discharged_at: null }), "inpatient-active");
  });
  it("shows the completed inpatient discharge once the patient has been discharged", () => {
    assert.equal(dischargeView({ discharged_at: "2026-12-19T10:00:00Z" }), "inpatient-completed");
  });
});

describe("splitByVisit", () => {
  it("keeps this visit's orders apart from earlier ones, in their original order", () => {
    const orders = [
      { id: "a", visit_id: "v2" },
      { id: "b", visit_id: "v1" },
      { id: "c", visit_id: null },
      { id: "d", visit_id: "v2" },
    ];
    const { current, past } = splitByVisit(orders, "v2");
    assert.deepEqual(current.map((o) => o.id), ["a", "d"]);
    assert.deepEqual(past.map((o) => o.id), ["b", "c"]);
  });
});
