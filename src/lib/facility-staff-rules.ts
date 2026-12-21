import { z } from "zod";

export const DEPARTMENT_ROLES = [
  "doctor", "nurse", "lab_tech", "pharmacist", "radiologist", "receptionist",
  "cashier", "billing_officer", "insurance_officer", "physio", "nutritionist",
  "store_keeper", "procurement", "hr_officer", "hr_manager", "dept_manager",
  "admissions_officer", "fleet_manager", "driver",
] as const;

export const PROTECTED_STAFF_ROLES = ["superadmin", "facility_admin", "admin", "patient", "athlete"];

export function canEditDepartmentRole(role: string | null): boolean {
  return !PROTECTED_STAFF_ROLES.includes(role ?? "");
}

/** Accounts that are not staff of a branch: they never appear on the branch staff list. */
export const NON_STAFF_ROLES = ["patient", "athlete", "superadmin"];

export function isBranchStaffRole(role: string | null | undefined): boolean {
  return !NON_STAFF_ROLES.includes(String(role ?? ""));
}

/** With no branch role set, the account's own roles decide: purely patient/athlete/platform accounts are not staff. */
export function isStaffAccount(branchRole: string | null | undefined, accountRoles: string[]): boolean {
  if (!isBranchStaffRole(branchRole)) return false;
  if (branchRole) return true;
  return accountRoles.length === 0 || accountRoles.some((r) => !NON_STAFF_ROLES.includes(r));
}

/** A branch administrator may remove departmental staff, never themselves or another administrator. */
export function canRemoveFromBranch(role: string | null | undefined, isSelf: boolean): boolean {
  return !isSelf && !["superadmin", "facility_admin", "admin"].includes(String(role ?? ""));
}

export function roleLabel(role: string | null): string {
  return role ? role.replaceAll("_", " ") : "Unassigned";
}
export const MIN_TEMP_PASSWORD_LENGTH = 12;

/** New staff accounts take a departmental role only; administrator roles are never granted from this form. */
export const newStaffSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(255),
  fullName: z.string().trim().min(2, "Enter the staff member's full name.").max(120),
  role: z.enum(DEPARTMENT_ROLES, { message: "Select a departmental role." }),
  password: z.string().min(MIN_TEMP_PASSWORD_LENGTH, `Temporary password must be at least ${MIN_TEMP_PASSWORD_LENGTH} characters.`).max(72),
});

/** Readable temporary password built from caller-supplied random bytes (no look-alike characters). */
export function temporaryPasswordFrom(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(bytes, (b) => alphabet[b % alphabet.length] ?? "x").join("");
}

/** Plain-text welcome note a branch administrator sends to a new staff member. */
export function onboardingMessage(i: { fullName: string; email: string; password: string; role: string; facilityName: string; signInUrl: string }): string {
  return [
    `Hello ${i.fullName.trim()},`,
    "",
    `Your Litu Vault account for ${i.facilityName} is ready (${roleLabel(i.role)}).`,
    "",
    `Sign in: ${i.signInUrl}`,
    `Email: ${i.email}`,
    `Temporary password: ${i.password}`,
    "",
    "Please change this password after your first sign-in and do not share it with anyone.",
  ].join("\n");
}

/** Account marker set when a login is created with a temporary password; cleared once the person sets their own. */
export const MUST_CHANGE_PASSWORD_KEY = "must_change_password";

/** Why a first-sign-in password is refused, or null when it can be saved. */
export function newPasswordProblem(password: string, confirm: string): string | null {
  if (password.length < MIN_TEMP_PASSWORD_LENGTH) return `Use at least ${MIN_TEMP_PASSWORD_LENGTH} characters.`;
  if (password.length > 72) return "Use at most 72 characters.";
  if (password !== confirm) return "The two passwords do not match.";
  return null;
}

/** True while a login still carries the temporary password it was created with. */
export function mustChangePassword(metadata: Record<string, unknown> | null | undefined): boolean {
  return metadata?.[MUST_CHANGE_PASSWORD_KEY] === true;
}
