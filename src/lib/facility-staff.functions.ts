import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DEPARTMENT_ROLES, canRemoveFromBranch, isStaffAccount, newStaffSchema } from "./facility-staff-rules";
import { accountRolesFor, provisionFacilityAccount, removeBranchMembership } from "./staff-provisioning.server";
import { emailStaffWelcome } from "./staff-welcome-email.server";

export const listFacilityStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ facilityId: z.string().uuid(), page: z.number().int().min(1).max(10000) }).parse(input))
  .handler(async ({ data, context }) => {
    const own = await context.supabase.from("user_facilities").select("role")
      .eq("user_id", context.userId).eq("facility_id", data.facilityId).maybeSingle();
    if (own.error || own.data?.role !== "facility_admin") throw new Error("Facility administrator access required for this branch.");
    // Branches hold few accounts, so the list is filtered after loading: patients, athletes and platform
    // administrators are not branch staff, and a role filter in the request would fail on older role lists.
    const members = await context.supabase.from("user_facilities").select("user_id, role, is_primary")
      .eq("facility_id", data.facilityId).order("created_at").order("user_id").limit(1000);
    if (members.error) throw new Error("Unable to load branch staff. Check branch access and try again.");
    const all = members.data ?? [];
    const accountRoles = await accountRolesFor(all.map((r) => r.user_id));
    const staffRows = all.filter((r) => {
      const roles = accountRoles.get(r.user_id) ?? [];
      return isStaffAccount(r.role, roles) && !roles.includes("superadmin");
    });
    const rows = staffRows.slice((data.page - 1) * 25, data.page * 25);
    if (!rows.length) return { members: [], total: staffRows.length };
    const profiles = await context.supabase.from("profiles").select("id, full_name")
      .in("id", rows.map((r) => r.user_id));
    if (profiles.error) throw new Error("Unable to load staff names. Check branch profile access and try again.");
    return {
      members: rows.map((r) => ({ ...r, full_name: profiles.data?.find((p) => p.id === r.user_id)?.full_name ?? "Staff member" })),
      total: staffRows.length,
    };
  });

export const setFacilityDepartmentRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ facilityId: z.string().uuid(), userId: z.string().uuid(), role: z.enum(DEPARTMENT_ROLES) }).parse(input))
  .handler(async ({ data, context }) => {
    // The RPC checks the caller and target memberships and changes only this branch.
    const result = await context.supabase.rpc("set_facility_department_role" as never, {
      _facility_id: data.facilityId, _user_id: data.userId, _role: data.role,
    } as never);
    if (result.error) {
      if (result.error.code === "PGRST202" || result.error.code === "42883") {
        throw new Error("Branch role assignment is not installed in this database. Apply the facility staff migration before saving roles.");
      }
      throw new Error("Role not saved. Only this branch's administrator can change existing departmental staff assignments.");
    }
    return { ok: true };
  });

/** Revokes a departmental staff member's assignment to the caller's branch; the login itself is kept. */
export const removeFacilityStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ facilityId: z.string().uuid(), userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const own = await context.supabase.from("user_facilities").select("role")
      .eq("user_id", context.userId).eq("facility_id", data.facilityId).maybeSingle();
    if (own.error || own.data?.role !== "facility_admin") throw new Error("Facility administrator access required for this branch.");
    const target = await context.supabase.from("user_facilities").select("role")
      .eq("user_id", data.userId).eq("facility_id", data.facilityId).maybeSingle();
    if (target.error) throw new Error("Unable to check this staff member's assignment. Try again.");
    if (!target.data) throw new Error("This person is no longer assigned to this branch.");
    if (!canRemoveFromBranch(target.data.role, data.userId === context.userId)) throw new Error("Administrators cannot be removed from the branch here.");
    await removeBranchMembership(data.facilityId, data.userId);
    return { ok: true };
  });

/** Creates a staff login with a temporary password and attaches it to the caller's branch. */
export const createFacilityStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => newStaffSchema.extend({ facilityId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const own = await context.supabase.from("user_facilities").select("role")
      .eq("user_id", context.userId).eq("facility_id", data.facilityId).maybeSingle();
    if (own.error || own.data?.role !== "facility_admin") throw new Error("Facility administrator access required for this branch.");
    // Existing accounts are never attached here: that would let one branch claim another branch's staff.
    await provisionFacilityAccount({ email: data.email, fullName: data.fullName, password: data.password, facilityId: data.facilityId, role: data.role, allowExisting: false });
    // The account exists either way; a failed email only means the details are handed over by the administrator.
    const emailed = await emailStaffWelcome({ facilityId: data.facilityId, email: data.email, fullName: data.fullName, password: data.password, role: data.role });
    return { ok: true, emailed };
  });
