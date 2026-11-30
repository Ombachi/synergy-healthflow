import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isOwnMobilityRequest } from "./mobility-ownership";

describe("patient trip ownership", () => {
  it("includes requests I made", () => assert.equal(isOwnMobilityRequest({ requester_id: "u1", patient_id: "x" }, "u1", "p1"), true));
  it("includes requests for my patient record", () => assert.equal(isOwnMobilityRequest({ requester_id: "u2", patient_id: "p1" }, "u1", "p1"), true));
  it("excludes other people's bookings", () => assert.equal(isOwnMobilityRequest({ requester_id: "u2", patient_id: "p2" }, "u1", "p1"), false));
  it("never matches a missing patient id", () => assert.equal(isOwnMobilityRequest({ requester_id: "u2", patient_id: null }, "u1", null), false));
});
