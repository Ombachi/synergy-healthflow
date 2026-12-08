import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isInpatientRow, catalogTestMatches, safeSearchTerm } from "./encounter-type";

describe("isInpatientRow", () => {
  const sets = { inpatientVisitIds: new Set(["v-in"]), inpatientPatientIds: new Set(["p-admitted"]) };
  it("counts an order on an admission visit as inpatient", () => {
    assert.equal(isInpatientRow({ visit_id: "v-in", patient_id: "p-x" }, sets), true);
  });
  it("counts any order for an admitted patient as inpatient, even with no visit or another visit", () => {
    assert.equal(isInpatientRow({ visit_id: null, patient_id: "p-admitted" }, sets), true);
    assert.equal(isInpatientRow({ visit_id: "v-old", patient_id: "p-admitted" }, sets), true);
  });
  it("keeps other orders outpatient", () => {
    assert.equal(isInpatientRow({ visit_id: "v-out", patient_id: "p-x" }, sets), false);
    assert.equal(isInpatientRow({ visit_id: "v-in", patient_id: "p-admitted" }, undefined), false);
  });
});

describe("catalogTestMatches", () => {
  const crp = { id: "1", name: "C-Reactive Protein", code: "LAB-CRP" };
  it("finds a test by its code when the name does not contain the term", () => {
    assert.equal(catalogTestMatches(crp, "crp"), true);
  });
  it("finds a test by name or short name", () => {
    assert.equal(catalogTestMatches(crp, "reactive"), true);
    assert.equal(catalogTestMatches({ name: "Full Haemogram", short_name: "FBC" }, "fbc"), true);
  });
  it("does not match unrelated or empty terms", () => {
    assert.equal(catalogTestMatches(crp, "malaria"), false);
    assert.equal(catalogTestMatches(crp, "  "), false);
  });
});

describe("safeSearchTerm", () => {
  it("removes filter punctuation", () => {
    assert.equal(safeSearchTerm("crp, (urgent)%"), "crp urgent");
  });
});
