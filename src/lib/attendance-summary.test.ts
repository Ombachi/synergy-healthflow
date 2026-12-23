import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { summariseTeamAttendance } from "./attendance-summary";

describe("team attendance summary", () => {
  it("adds finished shift hours per staff member and marks an open shift as on shift", () => {
    const rows = [
      { user_id: "a", clock_in: "2026-12-21T08:00:00Z", clock_out: "2026-12-21T16:00:00Z", department: "Laboratory" },
      { user_id: "a", clock_in: "2026-12-22T08:00:00Z", clock_out: null, department: "Laboratory" },
      { user_id: "b", clock_in: "2026-12-22T09:00:00Z", clock_out: "2026-12-22T13:30:00Z", department: null },
    ];
    const [first, second] = summariseTeamAttendance(rows);
    assert.deepEqual(first, { userId: "a", onShift: true, hours: 8, entries: 2, lastClockIn: "2026-12-22T08:00:00Z", department: "Laboratory" });
    assert.equal(second?.onShift, false);
    assert.equal(second?.hours, 4.5);
  });
  it("ignores rows without a staff member or a clock-in", () => {
    assert.deepEqual(summariseTeamAttendance([{ user_id: null, clock_in: "2026-12-22T09:00:00Z", clock_out: null, department: null }, { user_id: "a", clock_in: null, clock_out: null, department: null }]), []);
  });
});
