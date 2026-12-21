import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { provisionFacilityAccount } from "./staff-provisioning.server";
import { emailStaffWelcome } from "./staff-welcome-email.server";

const branchSchema = z.object({
  id: z.string().uuid().optional(), name: z.string().trim().min(2).max(150),
  code: z.string().trim().regex(/^[A-Z0-9-]{2,20}$/),
  facility_type: z.enum(["hospital", "clinic", "satellite"]),
  tier: z.enum(["starter", "pro", "enterprise"]),
  address: z.string().max(300), phone: z.string().max(50), email: z.union([z.string().email(), z.literal("")]),
  is_active: z.boolean(), settings: z.record(z.union([z.string(), z.number(), z.boolean(), z.record(z.boolean())])),
});

async function assertPlatformAdmin(context: { supabase: any; userId: string }) {
  const platform = await context.supabase.rpc("is_platform_admin" as never);
  if (!platform.error && platform.data) return;
  for (const role of ["superadmin", "admin"]) {
    const r = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: role });
    if (!r.error && r.data) return;
  }
  throw new Error("Administrator access required.");
}

export const saveFacility = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => branchSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertPlatformAdmin(context);
    const { id, ...values } = data;
    const query = id ? context.supabase.from("facilities").update(values).eq("id", id) : context.supabase.from("facilities").insert(values);
    const result = await query.select("id").single();
    if (result.error) throw new Error(result.error.code === "23505" ? "Branch code already exists." : "Unable to save this facility.");
    const modules = data.settings.modules;
    if (modules && typeof modules === "object") {
      const moduleResult = await context.supabase.from("facility_modules").upsert(
        Object.entries(modules).map(([module, enabled]) => ({ facility_id: result.data.id, module, enabled, updated_at: new Date().toISOString() })),
        { onConflict: "facility_id,module" },
      );
      if (moduleResult.error) throw new Error("Facility details saved, but module settings could not be saved. Reopen the facility and try again.");
    }
    return result.data;
  });

export const assignFacilityStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ facilityId: z.string().uuid(), userId: z.string().uuid(), role: z.string().min(1), remove: z.boolean().default(false) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertPlatformAdmin(context);
    if (data.remove) {
      const result = await context.supabase.from("user_facilities").delete().eq("facility_id", data.facilityId).eq("user_id", data.userId);
      if (result.error) throw new Error("Unable to remove staff assignment.");
      return { ok: true };
    }
    const roles = await context.supabase.from("user_roles").select("role").eq("user_id", data.userId);
    const role = roles.data?.find((r) => r.role === data.role)?.role;
    if (roles.error || !role || role === "patient" || role === "athlete") throw new Error("Select an existing staff role for this account.");
    const result = await context.supabase.from("user_facilities").upsert({ facility_id: data.facilityId, user_id: data.userId, role }, { onConflict: "user_id,facility_id" });
    if (result.error) throw new Error("Unable to assign staff.");
    return { ok: true };
  });

/** Platform administrator names a branch's Facility Administrator by email, creating the account when it is new. */
export const designateFacilityAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    facilityId: z.string().uuid(),
    email: z.string().trim().toLowerCase().email().max(255),
    fullName: z.string().trim().min(2).max(120),
    password: z.union([z.string().min(12).max(72), z.literal("")]),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await assertPlatformAdmin(context);
    const exists = await context.supabase.from("facilities").select("id").eq("id", data.facilityId).maybeSingle();
    if (exists.error || !exists.data) throw new Error("Facility not found.");
    const result = await provisionFacilityAccount({
      email: data.email, fullName: data.fullName, password: data.password || undefined,
      facilityId: data.facilityId, role: "facility_admin", allowExisting: true,
    });
    // Only a login created just now has a temporary password to send; an existing account keeps its own.
    const emailed = result.created && data.password
      ? await emailStaffWelcome({ facilityId: data.facilityId, email: data.email, fullName: data.fullName, password: data.password, role: "facility_admin" })
      : false;
    return { created: result.created, emailed };
  });
