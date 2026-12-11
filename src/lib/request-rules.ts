import type { AppRole } from "@/hooks/use-auth";

export const REQUEST_CATEGORIES = ["equipment", "it_support", "hr", "procurement", "maintenance"] as const;
export type RequestCategory = (typeof REQUEST_CATEGORIES)[number];

/** Staffing matters stay with HR; everything else is handled by the Central Store. */
export const STORE_REQUEST_CATEGORIES: readonly RequestCategory[] = ["equipment", "it_support", "procurement", "maintenance"];

const STORE_APPROVERS: readonly AppRole[] = ["store_keeper", "facility_admin", "admin"];
const HR_APPROVERS: readonly AppRole[] = ["hr_officer", "hr_manager"];

/** Who decides a request: Storekeeper and Facility Admin for store categories, HR for HR requests. */
export function canDecideRequest(roles: readonly AppRole[], category: string): boolean {
  if (category === "hr") return roles.some((r) => HR_APPROVERS.includes(r));
  if (roles.some((r) => STORE_APPROVERS.includes(r))) return true;
  return category === "procurement" && roles.includes("procurement");
}

export function isRequestApprover(roles: readonly AppRole[]): boolean {
  return REQUEST_CATEGORIES.some((c) => canDecideRequest(roles, c));
}

/** A request still waiting for a decision. */
export function isOpenRequest(status: string): boolean {
  return ["submitted", "in_review", "clarification"].includes(status);
}
