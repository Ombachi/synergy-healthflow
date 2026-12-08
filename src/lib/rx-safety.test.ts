import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { allergyFamilies, screenMedication } from "./rx-safety";

const screen = (candidate: string, allergies: string[]) =>
  screenMedication(candidate, { allergies, currentMeds: [], interactions: [], allergyRules: [] });

describe("allergy screening by drug family", () => {
  it("blocks amoxicillin for a patient allergic to Penicillins", () => {
    const w = screen("Amoxicillin 500mg capsules", ["Penicillins"]);
    assert.equal(w.length, 1);
    assert.equal(w[0]?.kind, "allergy");
    assert.equal(w[0]?.severity, "major");
  });

  it("recognises brand names in the same family", () => {
    assert.equal(screen("Augmentin 625mg", ["penicillin"])[0]?.severity, "major");
    assert.equal(screen("Flucloxacillin 250mg", ["Amoxil"])[0]?.severity, "major");
  });

  it("warns about cross-reacting families without blocking outright", () => {
    const w = screen("Ceftriaxone 1g", ["Penicillins"]);
    assert.equal(w.length, 1);
    assert.equal(w[0]?.severity, "moderate");
  });

  it("stays silent for unrelated drugs", () => {
    assert.deepEqual(screen("Paracetamol 500mg", ["Penicillins"]), []);
    assert.deepEqual(screen("Amoxicillin 500mg", ["Peanuts", "Latex"]), []);
  });

  it("maps an allergy entry to its family", () => {
    assert.ok(allergyFamilies("Penicillins").includes("Penicillins"));
    assert.ok(allergyFamilies("amoxicillin").includes("Penicillins"));
    assert.deepEqual(allergyFamilies("dust"), []);
  });
});
