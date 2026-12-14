import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isItemVisibleForRoles } from "./navigation-visibility";

describe("admin sidebar boundaries", () => {
  it("keeps platform admin focused on administration", () => {
    assert.equal(isItemVisibleForRoles("/admin/facilities", "admin", ["superadmin"]), true);
    for (const path of ["/users", "/audit", "/admin/errors"]) assert.equal(isItemVisibleForRoles(path, "admin", ["superadmin"]), true, path);
    for (const path of ["/sla", "/admin/access-reviews", "/admin/breaches", "/admin/consent", "/admin/soft-deleted", "/admin/portal-invitations"]) {
      assert.equal(isItemVisibleForRoles(path, "admin", ["superadmin"]), false, path);
      assert.equal(isItemVisibleForRoles(path, "admin", ["facility_admin"]), true, path);
    }
    assert.equal(isItemVisibleForRoles("/coming-soon/nursing-triage", "outpatient", ["superadmin"]), false);
  });
  it("gives facility admin branch operations but no platform provisioning", () => {
    assert.equal(isItemVisibleForRoles("/roster", "hr-management", ["facility_admin"]), false);
    for (const path of ["/beds", "/nursing-station", "/ward-analytics"]) assert.equal(isItemVisibleForRoles(path, "inpatient", ["facility_admin"]), true, path);
    assert.equal(isItemVisibleForRoles("/inventory", "store", ["facility_admin"]), true);
    assert.equal(isItemVisibleForRoles("/audit-inventory", "store", ["facility_admin"]), true);
    assert.equal(isItemVisibleForRoles("/service-catalog", "admin", ["facility_admin"]), true);
    assert.equal(isItemVisibleForRoles("/service-catalog", "admin", ["superadmin"]), false);
    assert.equal(isItemVisibleForRoles("/facility/radiology-templates", "admin", ["facility_admin"]), true);
    assert.equal(isItemVisibleForRoles("/facility/radiology-templates", "admin", ["superadmin"]), false);
    assert.equal(isItemVisibleForRoles("/admin/facilities", "admin", ["facility_admin"]), false);
    assert.equal(isItemVisibleForRoles("/coming-soon/resuscitation", "emergency", ["facility_admin"]), false);
  });
});
