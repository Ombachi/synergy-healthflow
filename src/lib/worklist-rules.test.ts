import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { openOrTodayFilter, showPrescriptionOnWorklist, tripBucket, isAwaitingOrder, activeOrderFilter, LAB_DONE, IMAGING_DONE } from "./worklist-rules";

const TODAY = "2026-12-05T00:00:00.000Z";

describe("department worklists", () => {
  test("lab and radiology keep pending orders from any date and add today's finished ones", () => {
    assert.equal(openOrTodayFilter(LAB_DONE, TODAY), `status.not.in.(resulted,completed,cancelled),status.is.null,created_at.gte.${TODAY}`);
    assert.equal(openOrTodayFilter(IMAGING_DONE, TODAY), `status.not.in.(reported,completed,cancelled),status.is.null,created_at.gte.${TODAY}`);
  });
  test("an order with no status, or an older 'ordered' one, still counts as pending", () => {
    for (const status of [null, undefined, "", "pending", "ordered", "Pending"]) assert.equal(isAwaitingOrder(status), true, String(status));
    for (const status of ["collected", "scheduled", "resulted", "reported", "cancelled"]) assert.equal(isAwaitingOrder(status), false, status);
  });
  test("an undispensed prescription from an earlier day stays on the pharmacy list", () => {
    assert.equal(showPrescriptionOnWorklist({ created_at: "2026-11-20T09:00:00.000Z" }, null, TODAY), true);
  });
  test("a dispensed prescription shows only when it was written or dispensed today", () => {
    assert.equal(showPrescriptionOnWorklist({ created_at: "2026-11-20T09:00:00.000Z" }, "2026-11-21T09:00:00.000Z", TODAY), false);
    assert.equal(showPrescriptionOnWorklist({ created_at: "2026-11-20T09:00:00.000Z" }, "2026-12-05T08:00:00.000Z", TODAY), true);
    assert.equal(showPrescriptionOnWorklist({ created_at: "2026-12-05T07:00:00.000Z" }, "2026-12-05T08:00:00.000Z", TODAY), true);
  });
});

describe("dashboard pending counts", () => {
  test("count only work still to do: cancelled and finished orders are left out, orders without a status are kept", () => {
    assert.equal(activeOrderFilter(LAB_DONE), "status.is.null,status.not.in.(resulted,completed,cancelled)");
    assert.equal(activeOrderFilter(IMAGING_DONE), "status.is.null,status.not.in.(reported,completed,cancelled)");
  });
});

describe("my trips", () => {
  test("a completed trip moves to history even if its booking still says requested", () => {
    assert.equal(tripBucket("REQUESTED", "COMPLETED", "now"), "history");
    assert.equal(tripBucket("ASSIGNED", "CANCELLED", "later"), "history");
  });
  test("a trip in progress stays active", () => {
    assert.equal(tripBucket("REQUESTED", "IN_TRANSIT", "later"), "active");
    assert.equal(tripBucket("ASSIGNED", null, "now"), "active");
  });
  test("a scheduled booking with no trip yet is upcoming", () => {
    assert.equal(tripBucket("REQUESTED", null, "later"), "upcoming");
    assert.equal(tripBucket("COMPLETED", null, "now"), "history");
  });
});
