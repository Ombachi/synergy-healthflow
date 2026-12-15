import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isBillableWardRound, wardRoundChargeCents } from "./ward-round-rules";

describe("ward round charge", () => {
  it("charges consultant reviews only", () => {
    assert.equal(isBillableWardRound("consultant"), true);
    assert.equal(isBillableWardRound("review"), true);
    assert.equal(isBillableWardRound(null), true);
    assert.equal(isBillableWardRound("nurse"), false);
    assert.equal(isBillableWardRound("allied"), false);
    assert.equal(isBillableWardRound("registrar"), false);
  });
  it("uses the catalogue price and falls back to KES 1,500", () => {
    assert.equal(wardRoundChargeCents(200000), 200000);
    assert.equal(wardRoundChargeCents(null), 150000);
    assert.equal(wardRoundChargeCents(0), 150000);
  });
});
