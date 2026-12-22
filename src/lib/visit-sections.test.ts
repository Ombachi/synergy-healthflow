import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { admissionClosePatch, dischargeView, splitByVisit, transitionedEncounterId } from "./visit-sections";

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

describe("outpatient visit that became an admission", () => {
  const ip = "1a2b3c4d-0000-4000-8000-000000000001";
  it("is completed with a transition note naming the inpatient encounter", () => {
    const patch = admissionClosePatch({ notes: "Chest pain", closed_at: null }, ip, "2026-12-22T10:00:00Z");
    assert.equal(patch?.status, "completed");
    assert.equal(patch?.closed_at, "2026-12-22T10:00:00Z");
    assert.equal(patch?.notes, `Chest pain\nAdmitted to inpatient — Encounter #IP-1A2B3C4D (${ip})`);
    assert.equal(transitionedEncounterId(patch?.notes), ip);
  });
  it("is left alone when it was already closed", () => {
    assert.equal(admissionClosePatch({ notes: null, closed_at: "2026-12-01T00:00:00Z" }, ip, "2026-12-22T10:00:00Z"), null);
  });
  it("shows the transition card instead of the outpatient form", () => {
    assert.equal(dischargeView(null, ip), "transitioned");
    assert.equal(dischargeView(null, null), "outpatient");
    assert.equal(transitionedEncounterId("Routine review"), null);
    assert.equal(transitionedEncounterId(`Patient admitted to inpatient (Encounter: ${ip})`), ip);
  });
});
