import { describe, expect, it } from "vitest";
import { DEFAULT_SIGN_IN_HOME, signInHome } from "./sign-in-destination";

const none = { accountRoles: [], memberships: [], onboardedAs: null };

describe("signInHome", () => {
  it("sends a platform administrator to facilities, whatever branch roles remain", () => {
    expect(signInHome({ ...none, accountRoles: ["superadmin", "doctor"], memberships: [{ role: "facility_admin", is_primary: true }] })).toBe("/admin/facilities");
  });
  it("sends a patient to their own portal", () => {
    expect(signInHome({ ...none, accountRoles: ["patient"] })).toBe("/me");
  });
  it("sends a facility administrator to the branch dashboard", () => {
    expect(signInHome({ ...none, accountRoles: ["cashier"], memberships: [{ role: "facility_admin", is_primary: true }] })).toBe("/dashboard");
  });
  it("sends doctors, nurses and receptionists to the workstation", () => {
    for (const role of ["doctor", "nurse", "receptionist"]) expect(signInHome({ ...none, accountRoles: [role] })).toBe("/dashboard");
  });
  it("sends departmental staff straight to their department", () => {
    expect(signInHome({ ...none, accountRoles: ["cashier"] })).toBe("/billing");
    expect(signInHome({ ...none, accountRoles: ["lab_tech"] })).toBe("/lab");
    expect(signInHome({ ...none, accountRoles: ["pharmacist"] })).toBe("/pharmacy");
  });
  it("uses the primary branch role when the account has no roles of its own", () => {
    expect(signInHome({ ...none, memberships: [{ role: "lab_tech", is_primary: false }, { role: "store_keeper", is_primary: true }] })).toBe("/store");
  });
  it("falls back to the dashboard when nothing is known", () => {
    expect(signInHome(none)).toBe(DEFAULT_SIGN_IN_HOME);
  });
});
