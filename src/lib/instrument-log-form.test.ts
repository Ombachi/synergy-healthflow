import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { initialLogValues, buildLogPayload, type LogField } from "./instrument-log-form";

const fields: LogField[] = [
  { key: "calibrated_at", label: "Calibrated at", type: "datetime", defaultNow: true },
  { key: "outcome", label: "Outcome", type: "select", options: ["passed", "failed"] },
  { key: "service_date", label: "Service date", type: "date", defaultNow: true },
  { key: "resolved_at", label: "Resolved at", type: "datetime" },
  { key: "notes", label: "Notes", type: "textarea" },
];

describe("instrument log entry defaults", () => {
  test("a one-click save sends the visible dropdown choice and the current time instead of nulls", () => {
    const now = new Date(2026, 11, 2, 16, 48);
    const values = initialLogValues(fields, now);
    assert.equal(values["outcome"], "passed");
    assert.equal(values["calibrated_at"], "2026-12-02T16:48");
    assert.equal(values["service_date"], "2026-12-02");
    assert.equal(values["resolved_at"], undefined);
    const payload = buildLogPayload(fields, values);
    assert.equal(payload["outcome"], "passed");
    assert.equal(payload["calibrated_at"], now.toISOString());
    assert.equal(payload["notes"], null);
  });
  test("required fields are reported before the database rejects them", () => {
    assert.throws(() => buildLogPayload([{ key: "name", label: "Reagent / consumable", type: "text", required: true }], {}), /Reagent \/ consumable is required/);
  });
});
