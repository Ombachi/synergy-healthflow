import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildChronicEnrollment, type ChronicEnrollmentInput } from "./chronic-enrollment";

const base: ChronicEnrollmentInput = {
  id: "a", patientId: "p", visitId: "v", prescriberId: "u", medication: "Amlodipine 5mg tablet",
  dose: "5mg", frequency: "OD", condition: "Hypertension", refillsAllowed: "5", refillThresholdDays: "7", quantity: "30", startDate: "2026-12-01",
};

describe("chronic care enrollment", () => {
  it("enrolls any medication, not only metformin", () => {
    for (const medication of ["Amlodipine 5mg tablet", "Levothyroxine 50mcg", "Metformin 500mg"]) {
      const row = buildChronicEnrollment({ ...base, medication });
      assert.equal(row["medication"], medication);
      assert.equal(row["status"], "active");
    }
  });
  it("links the regimen to the prescribing visit and refill allowance", () => {
    const row = buildChronicEnrollment(base);
    assert.equal(row["encounter_id"], "v");
    assert.equal(row["refills_allowed"], 5);
    assert.equal(row["quantity"], 30);
  });
  it("rejects negative refills", () => {
    assert.throws(() => buildChronicEnrollment({ ...base, refillsAllowed: "-1" }));
  });
});
