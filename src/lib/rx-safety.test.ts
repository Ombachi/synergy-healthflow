import { describe, expect, it } from "vitest";
import { allergyFamilies, screenMedication } from "./rx-safety";

const screen = (candidate: string, allergies: string[]) =>
  screenMedication(candidate, { allergies, currentMeds: [], interactions: [], allergyRules: [] });

describe("allergy screening by drug family", () => {
  it("blocks amoxicillin for a patient allergic to Penicillins", () => {
    const w = screen("Amoxicillin 500mg capsules", ["Penicillins"]);
    expect(w).toHaveLength(1);
    expect(w[0]?.kind).toBe("allergy");
    expect(w[0]?.severity).toBe("major");
  });

  it("recognises brand names in the same family", () => {
    expect(screen("Augmentin 625mg", ["penicillin"])[0]?.severity).toBe("major");
    expect(screen("Flucloxacillin 250mg", ["Amoxil"])[0]?.severity).toBe("major");
  });

  it("warns about cross-reacting families without blocking outright", () => {
    const w = screen("Ceftriaxone 1g", ["Penicillins"]);
    expect(w).toHaveLength(1);
    expect(w[0]?.severity).toBe("moderate");
  });

  it("stays silent for unrelated drugs", () => {
    expect(screen("Paracetamol 500mg", ["Penicillins"])).toEqual([]);
    expect(screen("Amoxicillin 500mg", ["Peanuts", "Latex"])).toEqual([]);
  });

  it("maps an allergy entry to its family", () => {
    expect(allergyFamilies("Penicillins")).toContain("Penicillins");
    expect(allergyFamilies("amoxicillin")).toContain("Penicillins");
    expect(allergyFamilies("dust")).toEqual([]);
  });
});
