import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { defaultInvoiceFilter, isUnsettledInvoice } from "./billing-scope";

describe("billing default list", () => {
  it("keeps unpaid bills from earlier days and adds today's settled bills", () => {
    assert.equal(defaultInvoiceFilter("2026-12-01T00:00:00.000Z"), "status.not.in.(paid,void),created_at.gte.2026-12-01T00:00:00.000Z");
  });
  it("treats draft, issued and part-paid bills as unpaid", () => {
    for (const s of ["draft", "issued", "partially_paid"]) assert.equal(isUnsettledInvoice(s), true, s);
    assert.equal(isUnsettledInvoice("paid"), false);
  });
});
