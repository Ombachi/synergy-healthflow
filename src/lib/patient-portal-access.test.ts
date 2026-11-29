import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { resolveWorkspaceRoles } from "./administrator-access";
import { canAccess } from "./role-permissions";

describe("patient portal without staff membership", () => {
  test("patients can open their own portal without joining branch staff", () => {
    const roles = resolveWorkspaceRoles(["patient"], [], "fac-main");
    assert.deepEqual(roles, ["patient"]);
    assert.equal(canAccess("/me", roles), true);
    assert.equal(canAccess("/my-inpatients", roles), false);
    assert.equal(canAccess("/billing", roles), false);
  });
  test("athletes retain their patient self-service portal", () => {
    const roles = resolveWorkspaceRoles(["athlete"], [], "fac-main");
    assert.equal(canAccess("/me", roles), true);
    assert.equal(canAccess("/facility/staff", roles), false);
  });
  test("unassigned staff gain no branch privileges", () => {
    assert.deepEqual(resolveWorkspaceRoles(["doctor"], [], "fac-main"), []);
  });
});