import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { MUST_CHANGE_PASSWORD_KEY } from "./facility-staff-rules";

export interface ProvisionInput {
  email: string;
  fullName: string;
  /** Temporary password; required whenever a new account has to be created. */
  password?: string | undefined;
  facilityId: string;
  role: string;
  /** Attach an account that already exists instead of refusing. Only platform administrators may do this. */
  allowExisting: boolean;
}

async function findUserIdByEmail(email: string): Promise<string | null> {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 500 });
    if (error) throw new Error("Unable to look up accounts. Try again shortly.");
    const hit = data.users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 500) return null;
  }
  return null;
}

/**
 * Creates (or, for platform administrators, finds) an account and attaches it to one branch with one role.
 * Callers must have authorised the request first; this helper uses the privileged client.
 * A freshly created account is deleted again when a later step fails, so no half-set-up login is left behind.
 */
export async function provisionFacilityAccount(input: ProvisionInput): Promise<{ userId: string; created: boolean }> {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  let userId = input.allowExisting ? await findUserIdByEmail(email) : null;
  let created = false;

  if (!userId) {
    if (!input.password) throw new Error("No account exists for this email. Enter a temporary password to create one.");
    const res = await supabaseAdmin.auth.admin.createUser({
      email, password: input.password, email_confirm: true, user_metadata: { full_name: fullName, [MUST_CHANGE_PASSWORD_KEY]: true },
    });
    if (res.error || !res.data.user) {
      const message = res.error?.message ?? "";
      console.error("[staff-provisioning] createUser failed:", message);
      if (/already|registered|exists/i.test(message)) throw new Error("An account with this email already exists. Ask the platform administrator to assign it to this branch.");
      if (/password/i.test(message)) throw new Error("Temporary password rejected. Use a longer, less common password.");
      throw new Error("The account could not be created. Check the email address and try again.");
    }
    userId = res.data.user.id;
    created = true;
  }

  const fail = async (step: string, detail: string): Promise<never> => {
    console.error(`[staff-provisioning] ${step} failed:`, detail);
    if (created && userId) await supabaseAdmin.auth.admin.deleteUser(userId);
    throw new Error(`The account could not be set up (${step}). Nothing was saved; try again.`);
  };

  if (created) {
    // New sign-ups default to a patient role; a staff account must not carry it.
    const cleared = await supabaseAdmin.from("user_roles").delete().eq("user_id", userId).in("role", ["patient", "athlete"] as never);
    if (cleared.error) await fail("role clean-up", cleared.error.message);
    if (input.role !== "facility_admin") {
      const granted = await supabaseAdmin.from("user_roles").insert({ user_id: userId, role: input.role } as never);
      if (granted.error && granted.error.code !== "23505") await fail("role", granted.error.message);
    }
    let profile = await supabaseAdmin.from("profiles").upsert({ id: userId, full_name: fullName, onboarded: true, onboarded_as: input.role } as never, { onConflict: "id" });
    if (profile.error) profile = await supabaseAdmin.from("profiles").upsert({ id: userId, full_name: fullName } as never, { onConflict: "id" });
    if (profile.error) await fail("profile", profile.error.message);
  } else {
    // Existing account: make sure a base profile exists without overwriting the person's own details.
    const profile = await supabaseAdmin.from("profiles").upsert({ id: userId, full_name: fullName } as never, { onConflict: "id", ignoreDuplicates: true });
    if (profile.error) await fail("profile", profile.error.message);
  }

  const membership = await supabaseAdmin.from("user_facilities").upsert(
    { facility_id: input.facilityId, user_id: userId, role: input.role, ...(created ? { is_primary: true } : {}) } as never,
    { onConflict: "user_id,facility_id" },
  );
  if (membership.error) await fail("branch assignment", membership.error.message);
  return { userId, created };
}

/** Account-wide roles per user, read with the privileged client; callers must have authorised the request. Unknown on failure. */
export async function accountRolesFor(userIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  for (let i = 0; i < userIds.length; i += 200) {
    const { data, error } = await supabaseAdmin.from("user_roles").select("user_id, role").in("user_id", userIds.slice(i, i + 200));
    if (error) { console.error("[staff-provisioning] role lookup failed:", error.message); continue; }
    for (const row of (data ?? []) as { user_id: string; role: string }[]) map.set(row.user_id, [...(map.get(row.user_id) ?? []), row.role]);
  }
  return map;
}

/** Revokes one branch assignment only; the login and its other branches are untouched. Callers must have authorised the request. */
export async function removeBranchMembership(facilityId: string, userId: string): Promise<void> {
  const { error } = await supabaseAdmin.from("user_facilities").delete().eq("facility_id", facilityId).eq("user_id", userId);
  if (error) {
    console.error("[staff-provisioning] branch removal failed:", error.message);
    throw new Error("The staff member could not be removed from this branch. Try again.");
  }
}
