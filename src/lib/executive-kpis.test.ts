import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { averageLengthOfStayDays, averageTurnaroundHours, occupancyPercent } from "./executive-kpis";

describe("executive KPIs", () => {
  it("computes bed occupancy", () => {
    assert.equal(occupancyPercent([]), null);
    assert.equal(occupancyPercent([{ status: "occupied" }, { status: "free" }, { status: "cleaning" }, { status: "occupied" }]), 50);
  });
  it("averages length of stay over discharged admissions only", () => {
    assert.equal(averageLengthOfStayDays([{ admitted_at: "2026-01-01T00:00:00Z", discharged_at: null }]), null);
    assert.equal(averageLengthOfStayDays([
      { admitted_at: "2026-01-01T00:00:00Z", discharged_at: "2026-01-03T00:00:00Z" },
      { admitted_at: "2026-01-01T00:00:00Z", discharged_at: "2026-01-05T00:00:00Z" },
    ]), 3);
  });
  it("averages turnaround in hours", () => {
    assert.equal(averageTurnaroundHours([{ start: "2026-01-01T08:00:00Z", end: "2026-01-01T10:00:00Z" }, { start: "2026-01-01T08:00:00Z", end: "2026-01-01T12:00:00Z" }, { start: "2026-01-01T08:00:00Z", end: null }]), 3);
  });
});
