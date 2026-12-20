import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SIGN_IN_HOME, signInHome } from "./sign-in-destination";

const none = { accountRoles: [], memberships: [], onboardedAs: null };

describe("signInHome", () => {
  it("sends a platform administrator to facilities, whatever branch roles remain", () => {
    assert.equal(signInHome({ ...none, accountRoles: ["superadmin", "doctor"], memberships: [{ role: "facility_admin", is_primary: true }] }), "/admin/facilities");
  });
  it("sends a patient to their own portal", () => {
    assert.equal(signInHome({ ...none, accountRoles: ["patient"] }), "/me");
  });
  it("sends a facility administrator to the branch dashboard", () => {
    assert.equal(signInHome({ ...none, accountRoles: ["cashier"], memberships: [{ role: "facility_admin", is_primary: true }] }), "/dashboard");
  });
  it("sends doctors, nurses and receptionists to the workstation", () => {
    for (const role of ["doctor", "nurse", "receptionist"]) assert.equal(signInHome({ ...none, accountRoles: [role] }), "/dashboard");
  });
  it("sends departmental staff straight to their department", () => {
    assert.equal(signInHome({ ...none, accountRoles: ["cashier"] }), "/billing");
    assert.equal(signInHome({ ...none, accountRoles: ["lab_tech"] }), "/lab");
    assert.equal(signInHome({ ...none, accountRoles: ["pharmacist"] }), "/pharmacy");
  });
  it("uses the primary branch role when the account has no roles of its own", () => {
    assert.equal(signInHome({ ...none, memberships: [{ role: "lab_tech", is_primary: false }, { role: "store_keeper", is_primary: true }] }), "/store");
  });
  it("falls back to the dashboard when nothing is known", () => {
    assert.equal(signInHome(none), DEFAULT_SIGN_IN_HOME);
  });
});
