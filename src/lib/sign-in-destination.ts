import { ROLE_HOME } from "@/lib/role-permissions";
import type { AppRole } from "@/hooks/use-auth";

export interface SignInFacts {
  /** Account-wide roles. */
  accountRoles: string[];
  /** Branch assignments, each with the role held at that branch. */
  memberships: { role: string | null; is_primary: boolean | null }[];
  onboardedAs: string | null;
}

/** Used when the roles cannot be read; that page then routes the person itself. */
export const DEFAULT_SIGN_IN_HOME = "/dashboard";

const NON_STAFF = ["patient", "athlete"];
const FRONT_LINE = ["doctor", "nurse", "receptionist"];

/** The page a person lands on straight after signing in, so no intermediate page is shown first. */
export function signInHome(facts: SignInFacts): string {
  const roles = facts.accountRoles;
  if (roles.includes("superadmin")) return "/admin/facilities";
  if (roles.length > 0 && roles.every((r) => NON_STAFF.includes(r))) return "/me";

  const branch = [...facts.memberships].sort((a, b) => Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary)))[0];
  if (branch?.role === "facility_admin") return DEFAULT_SIGN_IN_HOME;
  if (roles.includes("admin")) return DEFAULT_SIGN_IN_HOME;
  if (roles.some((r) => FRONT_LINE.includes(r))) return DEFAULT_SIGN_IN_HOME;

  // Without account-wide roles, the role held at the person's branch decides.
  const primary = roles.length > 0 ? (facts.onboardedAs ?? roles[0]) : branch?.role;
  const home = primary ? ROLE_HOME[primary as AppRole] : undefined;
  return home ?? DEFAULT_SIGN_IN_HOME;
}
