import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { invoiceLineLabel } from "./invoice-line-label";

describe("invoice line label", () => {
  it("keeps a real description", () => assert.equal(invoiceLineLabel({ description: "Rx: Amoxicillin", kind: "pharmacy" }), "Rx: Amoxicillin"));
  it("falls back for blank pharmacy lines", () => assert.equal(invoiceLineLabel({ description: "  ", kind: "pharmacy" }), "Medication"));
  it("falls back when everything is missing", () => assert.equal(invoiceLineLabel({ description: null, kind: null }), "Service item"));
});
