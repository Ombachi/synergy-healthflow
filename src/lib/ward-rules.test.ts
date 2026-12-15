import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { wardDeleteBlocker } from "./ward-rules";

describe("delete ward", () => {
  it("is allowed with zero occupied beds", () => {
    assert.equal(wardDeleteBlocker([], []), null);
    assert.equal(wardDeleteBlocker([{ id: "a", status: "free" }, { id: "b", status: "cleaning" }], []), null);
  });
  it("is blocked by an occupied bed or a bed with an admitted patient", () => {
    assert.match(wardDeleteBlocker([{ id: "a", status: "occupied" }], []) ?? "", /1 bed is occupied/);
    assert.match(wardDeleteBlocker([{ id: "a", status: "free" }, { id: "b", status: "occupied" }], ["a"]) ?? "", /2 beds are occupied/);
  });
});
