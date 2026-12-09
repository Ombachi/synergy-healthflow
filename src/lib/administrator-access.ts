import type { AppRole } from "@/hooks/use-auth";

export function isPlatformAdministrator(roles: readonly AppRole[]): boolean {
  return roles.includes("superadmin");
}

/** The branch's own administrator; platform administrators are deliberately not included. */
export function isBranchAdministrator(roles: readonly AppRole[]): boolean {
  return roles.includes("facility_admin") || roles.includes("admin");
}

export function resolveWorkspaceRoles(globalRoles: AppRole[], memberships: { facility_id: string; role: AppRole | null }[], facilityId: string): AppRole[] {
  if (isPlatformAdministrator(globalRoles)) return ["superadmin"];
  // Patients are linked through their patient record, not staff memberships.
  if (globalRoles.length > 0 && globalRoles.every(role => role === "patient" || role === "athlete")) return globalRoles;
  const own = memberships.filter((m) => m.facility_id === facilityId);
  return [...new Set(own.flatMap((m) => m.role ? [m.role] : globalRoles.filter((r) => r !== "superadmin" && r !== "facility_admin")))];
}