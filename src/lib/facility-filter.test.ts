import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { requireFacilityId, isActiveAdmission, facilityOrLegacyFilter, rowInFacility, isMissingFacilityColumn, chunkIds } from "./facility-filter";
import { canAccess } from "./role-permissions";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("facility access", () => {
  test("active admitted patients are visible until discharge", () => {
    assert.equal(isActiveAdmission({ status: "active", discharged_at: null }), true);
    assert.equal(isActiveAdmission({ status: "admitted", discharged_at: null }), true);
    assert.equal(isActiveAdmission({ status: null, discharged_at: null }), true);
    assert.equal(isActiveAdmission({ status: "active", discharged_at: "2026-11-29T12:12:00Z" }), false);
    assert.equal(isActiveAdmission({ status: "cancelled", discharged_at: null }), false);
    assert.equal(isActiveAdmission({ status: "pending", discharged_at: null }), false);
  });
  test("unsaved fallback branches cannot load operational records", () => {
    assert.throws(() => requireFacilityId("fac-main"));
    assert.equal(requireFacilityId("11111111-1111-4111-8111-111111111111"), "11111111-1111-4111-8111-111111111111");
  });
  test("a record tagged with a branch shows only in that branch", () => {
    const none = new Map<string, string | null>();
    assert.equal(rowInFacility({ facility_id: A, visit_id: "v1" }, A, none, none), true);
    assert.equal(rowInFacility({ facility_id: B, visit_id: "v1" }, A, new Map([["v1", A]]), none), false);
  });
  test("an untagged order follows its visit, even when the patient belongs to another branch", () => {
    const row = { visit_id: "v1", patient_id: "p1" };
    assert.equal(rowInFacility(row, A, new Map([["v1", A]]), new Map([["p1", B]])), true);
    assert.equal(rowInFacility(row, A, new Map([["v1", B]]), new Map([["p1", A]])), false);
  });
  test("an untagged record without a visit follows its patient", () => {
    const none = new Map<string, string | null>();
    assert.equal(rowInFacility({ visit_id: null, patient_id: "p1" }, A, none, new Map([["p1", A]])), true);
    assert.equal(rowInFacility({ visit_id: null, patient_id: "p1" }, A, none, new Map([["p1", B]])), false);
  });
  test("legacy records whose visit or patient has no branch stay visible", () => {
    const none = new Map<string, string | null>();
    assert.equal(rowInFacility({ visit_id: "v1", patient_id: "p1" }, A, new Map([["v1", null]]), none), true);
    assert.equal(rowInFacility({ visit_id: null, patient_id: "p1" }, A, none, new Map([["p1", null]])), true);
    assert.equal(rowInFacility({ visit_id: null, patient_id: null }, A, none, none), true);
  });
  test("only a missing branch column lets an order be saved untagged", () => {
    assert.equal(isMissingFacilityColumn({ code: "PGRST204", message: "Could not find the 'facility_id' column of 'lab_orders'" }), true);
    assert.equal(isMissingFacilityColumn({ code: "42501", message: "new row violates row-level security policy" }), false);
    assert.equal(isMissingFacilityColumn({ code: "PGRST204", message: "Could not find the 'priority' column" }), false);
  });
  test("long id lists are looked up in batches of 100", () => {
    const ids = Array.from({ length: 250 }, (_, i) => String(i));
    assert.deepEqual(chunkIds(ids).map((c) => c.length), [100, 100, 50]);
    assert.deepEqual(chunkIds([]), []);
  });
  test("legacy records without a branch stay visible next to the active branch's records", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    assert.equal(facilityOrLegacyFilter(id), `facility_id.eq.${id},facility_id.is.null`);
    assert.throws(() => facilityOrLegacyFilter("fac-main"));
  });
  test("disabled HAIMS is denied even to administrators", () => {
    assert.equal(canAccess("/haims", ["admin"], { inpatient_haims: false }), false);
  });
  test("enabled theatre does not grant a receptionist clinical permission", () => {
    assert.equal(canAccess("/surgery", ["receptionist"], { theatre: true }), false);
  });
  test("facility control plane remains platform-administrator-only", () => {
    assert.equal(canAccess("/admin/facilities", ["doctor"]), false);
    assert.equal(canAccess("/admin/facilities", ["superadmin"]), true);
    assert.equal(canAccess("/admin/facilities", ["admin"]), false);
    assert.equal(canAccess("/admin/facilities", ["facility_admin"]), false);
  });
});