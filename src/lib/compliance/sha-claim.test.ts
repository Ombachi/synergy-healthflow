import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { buildShaClaim, shaClaimProblems, type ShaClaimInput } from "./sha-claim";

const base: ShaClaimInput = {
  claimId: "c1", createdAt: "2026-12-06T10:00:00Z", invoiceNumber: "INV-1",
  facility: { name: "Litu Diagnostics", mflCode: "12345", regulatoryLevel: "Level 4", county: "Nairobi" },
  patient: { id: "p1", fullName: "Jane Doe", shaNumber: "SHA123", upi: "UPI9", nationalId: "12345678", gender: "female", dateOfBirth: "1990-02-03" },
  visit: { id: "v1", type: "outpatient", start: "2026-12-06T08:00:00Z" },
  preauthCode: "PA-77",
  diagnoses: [{ icdCode: "1F40", text: "Malaria", primary: true }],
  items: [{ description: "Consultation", quantity: 1, unitPriceCents: 50000, totalCents: 50000 }, { description: "Malaria test", quantity: 2, unitPriceCents: 20000, totalCents: 40000 }],
};

describe("SHA electronic claims", () => {
  test("a complete claim has no problems and carries facility, member, diagnosis, pre-authorization and totals", () => {
    assert.deepEqual(shaClaimProblems(base), []);
    const bundle = buildShaClaim(base) as { entry: { resource: Record<string, any> }[] };
    const byType = (t: string) => bundle.entry.find((e) => e.resource["resourceType"] === t)?.resource;
    assert.equal(byType("Organization")?.["identifier"][0].value, "12345");
    assert.equal(byType("Patient")?.["identifier"][0].value, "SHA123");
    const claim = byType("Claim");
    assert.deepEqual(claim?.["insurance"][0].preAuthRef, ["PA-77"]);
    assert.equal(claim?.["diagnosis"][0].diagnosisCodeableConcept.coding[0].code, "1F40");
    assert.deepEqual(claim?.["total"], { value: 900, currency: "KES" });
    assert.equal(claim?.["item"].length, 2);
  });
  test("missing MFL code, SHA number, coded diagnosis or inpatient pre-authorization block sending", () => {
    assert.equal(shaClaimProblems({ ...base, facility: { ...base.facility, mflCode: null } }).length, 1);
    assert.equal(shaClaimProblems({ ...base, patient: { ...base.patient, shaNumber: "" } }).length, 1);
    assert.equal(shaClaimProblems({ ...base, diagnoses: [{ icdCode: null, text: "Fever" }] }).length, 1);
    assert.equal(shaClaimProblems({ ...base, visit: { ...base.visit, type: "inpatient" }, preauthCode: null }).length, 1);
    assert.equal(shaClaimProblems({ ...base, items: [] }).length, 1);
  });
});
