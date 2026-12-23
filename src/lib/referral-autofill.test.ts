import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildReferralAutofill } from "./referral-autofill";

describe("referral auto-fill", () => {
  it("puts the primary diagnosis first with its ICD-11 code and the doctor's notes after it", () => {
    const out = buildReferralAutofill({
      complaint: "Polyuria", notes: "Poor glycaemic control.",
      diagnoses: [{ diagnosis: "Hypertension", icd_code: "BA00", is_primary: false }, { diagnosis: "Type 2 diabetes mellitus", icd_code: "5A11", is_primary: true }],
      labs: [], prescriptions: [],
    });
    assert.equal(out.clinical_summary, "Presenting complaint: Polyuria\nDiagnosis: Type 2 diabetes mellitus (ICD-11 5A11) — primary; Hypertension (ICD-11 BA00)\nClinical notes: Poor glycaemic control.");
  });
  it("lists only tests that have a result, with units and an abnormal flag", () => {
    const out = buildReferralAutofill({
      complaint: null, notes: null, diagnoses: [], prescriptions: [],
      labs: [
        { name: "HbA1c", value: "9.1", units: "%", flag: "H", date: null },
        { name: "Creatinine", value: "80", units: "umol/L", flag: "normal", date: null },
        { name: "Lipid panel", value: null, units: null, flag: null, date: null },
      ],
    });
    assert.equal(out.investigations, "HbA1c: 9.1 % [H]\nCreatinine: 80 umol/L");
  });
  it("lists each medicine once and leaves a box empty when nothing is on file", () => {
    const out = buildReferralAutofill({
      complaint: null, notes: null, diagnoses: [], labs: [],
      prescriptions: [{ medication: "Metformin 500mg", dose: "500mg", frequency: "BD", duration: null }, { medication: "metformin 500mg", dose: null, frequency: null, duration: null }],
    });
    assert.equal(out.current_medications, "Metformin 500mg · 500mg · BD");
    assert.equal(out.clinical_summary, "");
  });
});
