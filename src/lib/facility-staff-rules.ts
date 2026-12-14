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
