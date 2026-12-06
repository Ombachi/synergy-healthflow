import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { moh705Line, moh705FormFor, tallyMoh705, moh705Csv, moh705DueDate, previousMonth, MOH705_OTHER } from "./moh705";

describe("MOH 705 outpatient morbidity", () => {
  test("ICD-11 codes map to the report line, specific before broad", () => {
    assert.equal(moh705Line("1F40.0", "x"), "Confirmed malaria");
    assert.equal(moh705Line("1A00", null), "Cholera");
    assert.equal(moh705Line("1A40", null), "Diarrhoea");
    assert.equal(moh705Line("CA40.0", null), "Pneumonia");
    assert.equal(moh705Line("CA03", null), "Tonsillitis");
    assert.equal(moh705Line("CA07", null), "Upper respiratory tract infections");
    assert.equal(moh705Line("5A11", null), "Diabetes");
  });
  test("written diagnoses are used when there is no usable code", () => {
    assert.equal(moh705Line(null, "Suspected Malaria"), "Suspected malaria");
    assert.equal(moh705Line("", "Recurrent UTI"), "Urinary tract infection");
    assert.equal(moh705Line(null, "Routine check"), MOH705_OTHER);
  });
  test("under-fives go on 705A, everyone else and unknown ages on 705B", () => {
    assert.equal(moh705FormFor("2023-06-10", "2026-11-03"), "705A");
    assert.equal(moh705FormFor("2021-11-03", "2026-11-03"), "705B");
    assert.equal(moh705FormFor(null, "2026-11-03"), "705B");
  });
  test("a month is tallied per day and per form", () => {
    const rows = [
      { icd_code: "1F40", diagnosis: null, recorded_at: "2026-11-03T08:00:00Z", date_of_birth: "2024-01-01" },
      { icd_code: "1F40", diagnosis: null, recorded_at: "2026-11-03T09:00:00Z", date_of_birth: "2024-01-01" },
      { icd_code: "1F40", diagnosis: null, recorded_at: "2026-11-04T09:00:00Z", date_of_birth: "1990-01-01" },
      { icd_code: "1F40", diagnosis: null, recorded_at: "2026-10-30T09:00:00Z", date_of_birth: "2024-01-01" },
    ];
    const a = tallyMoh705(rows, "2026-11", "705A").find((r) => r.label === "Confirmed malaria");
    assert.equal(a?.total, 2);
    assert.equal(a?.days[2], 2);
    assert.equal(a?.days.length, 30);
    const b = tallyMoh705(rows, "2026-11", "705B").find((r) => r.label === "Confirmed malaria");
    assert.equal(b?.total, 1);
    const csv = moh705Csv(tallyMoh705(rows, "2026-11", "705A"), { form: "705A", month: "2026-11", facility: "Litu", mflCode: "12345" });
    assert.ok(csv.includes("MFL code,12345"));
    assert.ok(csv.includes("TOTAL NEW CASES"));
  });
  test("returns are due on the 5th of the next month", () => {
    assert.equal(moh705DueDate("2026-11"), "2026-12-05");
    assert.equal(moh705DueDate("2026-12"), "2027-01-05");
    assert.equal(previousMonth("2027-01-03"), "2026-12");
  });
});
