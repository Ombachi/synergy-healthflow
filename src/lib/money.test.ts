import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { centsToKesInput, formatKes, kesToCents } from "./money";

describe("KES amounts", () => {
  test("stores a typed shilling amount as cents", () => {
    assert.equal(kesToCents("1500"), 150000);
    assert.equal(kesToCents("1,500.00"), 150000);
    assert.equal(kesToCents("500"), 50000);
    assert.equal(kesToCents(0.1 + 0.2), 30);
  });
  test("rejects blank, negative and non-numeric amounts", () => {
    assert.equal(kesToCents(""), null);
    assert.equal(kesToCents("-5"), null);
    assert.equal(kesToCents("abc"), null);
  });
  test("shows stored cents as shillings", () => {
    assert.equal(centsToKesInput(150000), "1500");
    assert.equal(formatKes(150000), "KES 1,500.00");
    assert.equal(formatKes(null), "KES 0.00");
  });
});
