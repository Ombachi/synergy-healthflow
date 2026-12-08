import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runningBedCharge } from "./bed-accrual";

const admission = { id: "a1", visit_id: "v1", patient_id: "p1", admitted_at: "2026-12-01T08:00:00Z", discharged_at: null, status: "active", bed_id: "b1" };
const ctx = {
  admissions: [admission],
  beds: [{ id: "b1", ward_id: "w1" }],
  wards: [{ id: "w1", daily_bed_rate_cents: 250000 }],
  items: [] as { invoice_id: string; kind: string; amount_cents: number }[],
  now: "2026-12-03T10:00:00Z",
};
const invoice = { id: "i1", visit_id: "v1", patient_id: "p1", status: "issued" };

describe("running bed charge on interim bills", () => {
  it("accrues one ward rate per night while the patient is admitted", () => {
    const r = runningBedCharge(invoice, ctx);
    assert.equal(r?.nights, 3);
    assert.equal(r?.outstandingCents, 750000);
  });

  it("does not show bed nights already invoiced", () => {
    const r = runningBedCharge(invoice, { ...ctx, items: [{ invoice_id: "i1", kind: "bed", amount_cents: 500000 }] });
    assert.equal(r?.outstandingCents, 250000);
  });

  it("stops once the patient is discharged or the bill is settled", () => {
    assert.equal(runningBedCharge(invoice, { ...ctx, admissions: [{ ...admission, status: "discharged", discharged_at: "2026-12-02T08:00:00Z" }] }), null);
    assert.equal(runningBedCharge({ ...invoice, status: "paid" }, ctx), null);
  });

  it("shows nothing for outpatient bills or wards without a rate", () => {
    assert.equal(runningBedCharge({ ...invoice, visit_id: "other" }, ctx), null);
    assert.equal(runningBedCharge(invoice, { ...ctx, wards: [{ id: "w1", daily_bed_rate_cents: 0 }] }), null);
  });
});
