import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_SIGN_IN_HOME, signInHome } from "@/lib/sign-in-destination";

/** Reads the signed-in person's roles and branch assignments and returns the page they should open on. */
export async function lookupSignInHome(userId: string): Promise<string> {
  try {
    const [roles, memberships, profile] = await Promise.all([
      supabase.from("user_roles" as never).select("role").eq("user_id", userId),
      supabase.from("user_facilities").select("role, is_primary").eq("user_id", userId),
      supabase.from("profiles" as never).select("onboarded_as").eq("id", userId).maybeSingle(),
    ]);
    if (roles.error) return DEFAULT_SIGN_IN_HOME;
    return signInHome({
      accountRoles: ((roles.data as unknown as { role: string }[] | null) ?? []).map((r) => r.role),
      memberships: memberships.error ? [] : (memberships.data ?? []),
      onboardedAs: (profile.data as unknown as { onboarded_as: string | null } | null)?.onboarded_as ?? null,
    });
  } catch {
    return DEFAULT_SIGN_IN_HOME;
  }
}
