import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isDuplicateVitals, sameVitals } from "./vitals-dedupe";

describe("duplicate vitals guard", () => {
  const now = Date.parse("2026-12-11T12:56:28Z");
  const reading = { temperature_c: 36.8, heart_rate: 80, systolic_bp: 120, diastolic_bp: 80, notes: null };
  it("blocks an identical reading saved two seconds earlier", () => {
    assert.equal(isDuplicateVitals(reading, { ...reading, captured_at: "2026-12-11T12:56:26Z" }, now), true);
  });
  it("treats numbers stored as text as the same reading", () => {
    assert.equal(sameVitals(reading, { ...reading, temperature_c: "36.8", heart_rate: "80" }), true);
  });
  it("allows the same values again after 60 seconds", () => {
    assert.equal(isDuplicateVitals(reading, { ...reading, captured_at: "2026-12-11T12:55:27Z" }, now), false);
  });
  it("allows a changed reading inside the window", () => {
    assert.equal(isDuplicateVitals({ ...reading, heart_rate: 96 }, { ...reading, captured_at: "2026-12-11T12:56:26Z" }, now), false);
  });
  it("allows the first reading", () => assert.equal(isDuplicateVitals(reading, null, now), false));
});
