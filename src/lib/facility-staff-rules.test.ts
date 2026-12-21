import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEPARTMENT_ROLES, canEditDepartmentRole, canRemoveFromBranch, isStaffAccount, onboardingMessage } from "./facility-staff-rules";
import { resolveWorkspaceRoles } from "./administrator-access";

describe("branch departmental assignments", () => {
  it("permits clinical and departmental roles without offering administrative escalation", () => {
    assert.ok(DEPARTMENT_ROLES.includes("doctor"));
    assert.ok(DEPARTMENT_ROLES.includes("lab_tech"));
    for (const role of ["superadmin", "facility_admin", "admin", "patient", "athlete"]) {
      assert.equal((DEPARTMENT_ROLES as readonly string[]).includes(role), false);
      assert.equal(canEditDepartmentRole(role), false);
    }
    assert.equal(canEditDepartmentRole("nurse"), true);
    assert.equal(canEditDepartmentRole(null), true);
  });
  it("does not carry a branch administrator or departmental assignment into another facility", () => {
    const memberships = [{ facility_id: "branch-a", role: "facility_admin" as const }, { facility_id: "branch-b", role: "nurse" as const }];
    assert.deepEqual(resolveWorkspaceRoles(["facility_admin"], memberships, "branch-a"), ["facility_admin"]);
    assert.deepEqual(resolveWorkspaceRoles(["facility_admin"], memberships, "branch-b"), ["nurse"]);
    assert.deepEqual(resolveWorkspaceRoles(["facility_admin"], memberships, "unassigned"), []);
  });
  it("keeps patients, athletes and platform administrators off the branch staff list", () => {
    assert.equal(isStaffAccount("patient", []), false);
    assert.equal(isStaffAccount("athlete", ["nurse"]), false);
    assert.equal(isStaffAccount("superadmin", []), false);
    assert.equal(isStaffAccount(null, ["patient"]), false);
    assert.equal(isStaffAccount(null, ["superadmin"]), false);
    assert.equal(isStaffAccount(null, []), true);
    assert.equal(isStaffAccount(null, ["patient", "nurse"]), true);
    assert.equal(isStaffAccount("nurse", ["patient"]), true);
  });
  it("lets a branch administrator remove departmental staff but not themselves or administrators", () => {
    assert.equal(canRemoveFromBranch("nurse", false), true);
    assert.equal(canRemoveFromBranch(null, false), true);
    assert.equal(canRemoveFromBranch("nurse", true), false);
    assert.equal(canRemoveFromBranch("facility_admin", false), false);
    assert.equal(canRemoveFromBranch("superadmin", false), false);
  });
  it("puts the sign-in address, email and temporary password in the welcome message", () => {
    const text = onboardingMessage({ fullName: "Jane Wanjiru", email: "jane@example.com", password: "Temp12345678", role: "lab_tech", facilityName: "Litu Diagnostics", signInUrl: "https://app.example/auth" });
    for (const part of ["Jane Wanjiru", "Litu Diagnostics", "https://app.example/auth", "jane@example.com", "Temp12345678", "lab tech"]) assert.ok(text.includes(part));
  });
});

describe("first sign-in password", () => {
  it("asks only logins still on their temporary password", async () => {
    const { mustChangePassword } = await import("./facility-staff-rules");
    assert.equal(mustChangePassword({ must_change_password: true }), true);
    assert.equal(mustChangePassword({ must_change_password: false }), false);
    assert.equal(mustChangePassword({ full_name: "Jane" }), false);
    assert.equal(mustChangePassword(null), false);
  });
  it("refuses a short or mismatched new password", async () => {
    const { newPasswordProblem } = await import("./facility-staff-rules");
    assert.notEqual(newPasswordProblem("short", "short"), null);
    assert.notEqual(newPasswordProblem("LongEnough12345", "LongEnough12346"), null);
    assert.equal(newPasswordProblem("LongEnough12345", "LongEnough12345"), null);
  });
});
