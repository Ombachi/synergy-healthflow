import { describe, expect, it } from "vitest";
import { centsToKesInput, formatKes, kesToCents } from "./money";

describe("KES amounts", () => {
  it("stores a typed shilling amount as cents", () => {
    expect(kesToCents("1500")).toBe(150000);
    expect(kesToCents("1,500.00")).toBe(150000);
    expect(kesToCents("500")).toBe(50000);
    expect(kesToCents(0.1 + 0.2)).toBe(30);
  });
  it("rejects blank, negative and non-numeric amounts", () => {
    expect(kesToCents("")).toBeNull();
    expect(kesToCents("-5")).toBeNull();
    expect(kesToCents("abc")).toBeNull();
  });
  it("shows stored cents as shillings", () => {
    expect(centsToKesInput(150000)).toBe("1500");
    expect(formatKes(150000)).toBe("KES 1,500.00");
    expect(formatKes(null)).toBe("KES 0.00");
  });
});
