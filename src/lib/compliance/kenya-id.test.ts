import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { identityProblem, normalizeIdNumber } from "./kenya-id";

describe("Kenyan identity checks at intake", () => {
  test("National ID accepts 7 or 8 digits only", () => {
    assert.equal(identityProblem("national_id", "1234567"), null);
    assert.equal(identityProblem("national_id", "12345678"), null);
    assert.ok(identityProblem("national_id", "123456"));
    assert.ok(identityProblem("national_id", "123456789"));
    assert.ok(identityProblem("national_id", "12A45678"));
  });
  test("Alien ID accepts 6 to 9 digits only", () => {
    assert.equal(identityProblem("alien_id", "123456"), null);
    assert.equal(identityProblem("alien_id", "123456789"), null);
    assert.ok(identityProblem("alien_id", "12345"));
    assert.ok(identityProblem("alien_id", "AB123456"));
  });
  test("an empty number is allowed and other documents are not format-checked", () => {
    assert.equal(identityProblem("national_id", "  "), null);
    assert.equal(identityProblem("passport", "AK0123456"), null);
  });
  test("spaces and dashes are removed before checking digits", () => {
    assert.equal(normalizeIdNumber("national_id", " 1234 5678 "), "12345678");
    assert.equal(normalizeIdNumber("passport", " AK 0123 "), "AK 0123");
  });
});
