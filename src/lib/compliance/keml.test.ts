import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { suggestKeml, ppbProblem, ppbLabel } from "./keml";

describe("essential medicines and PPB schedules", () => {
  test("stock names are matched to the longest KEML medicine", () => {
    assert.deepEqual(suggestKeml("Amoxicillin 500mg caps"), { medicine: "amoxicillin", schedule: "prescription" });
    assert.equal(suggestKeml("Amoxicillin/Clavulanic acid 625mg")?.medicine, "amoxicillin + clavulanic acid");
    assert.equal(suggestKeml("Morphine 10mg inj")?.schedule, "controlled");
    assert.equal(suggestKeml("Surgical gloves"), null);
  });
  test("prescription-only and controlled medicines need a PPB registration number", () => {
    assert.ok(ppbProblem("controlled", ""));
    assert.ok(ppbProblem("prescription", null));
    assert.equal(ppbProblem("prescription", "PPB/CTD12345"), null);
    assert.equal(ppbProblem("otc", ""), null);
    assert.equal(ppbLabel(null), "Not classified");
  });
});
