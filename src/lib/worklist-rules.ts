/** Department worklists: every order still waiting, whatever its date, plus work finished today. */
export const LAB_DONE = ["resulted", "completed", "cancelled"] as const;
export const IMAGING_DONE = ["reported", "completed", "cancelled"] as const;

/**
 * PostgREST `or` filter for a worklist: not finished, no status at all, or created today.
 * A missing status must be named explicitly, because the database never matches it with "not in".
 */
export function openOrTodayFilter(done: readonly string[], todayISO: string): string {
  return `status.not.in.(${done.join(",")}),status.is.null,created_at.gte.${todayISO}`;
}

/**
 * PostgREST `or` filter counting only work still to do: unfinished or without a status.
 * Finished and cancelled orders never count as pending.
 */
export function activeOrderFilter(done: readonly string[]): string {
  return `status.is.null,status.not.in.(${done.join(",")})`;
}

/** Status given to a new lab or imaging order. */
export const NEW_ORDER_STATUS = "pending";

/** An order nobody has started yet: older rows say "ordered", some have no status at all. */
export function isAwaitingOrder(status: string | null | undefined): boolean {
  const s = (status ?? "").trim().toLowerCase();
  return s === "" || s === "pending" || s === "ordered";
}

/** A prescription stays on the pharmacy list until dispensed; dispensed ones remain only for today. */
export function showPrescriptionOnWorklist(
  rx: { created_at: string },
  dispensedAt: string | null | undefined,
  todayISO: string,
): boolean {
  if (!dispensedAt) return true;
  const today = new Date(todayISO).getTime();
  return new Date(dispensedAt).getTime() >= today || new Date(rx.created_at).getTime() >= today;
}

type TripBucket = "active" | "upcoming" | "history";
const TRIP_ENDED = ["COMPLETED", "CANCELLED", "REJECTED", "EXPIRED", "NO_SHOW", "UNABLE_TO_COMPLETE"];

/**
 * The trip's own status is the latest truth; the booking's status is used only before a trip exists.
 * A finished trip therefore moves to history even when its booking was never updated.
 */
export function tripBucket(requestStatus: string, tripStatus: string | null | undefined, scheduleMode: string | null | undefined): TripBucket {
  const status = tripStatus ?? requestStatus;
  if (TRIP_ENDED.includes(status)) return "history";
  return scheduleMode === "later" && status === "REQUESTED" ? "upcoming" : "active";
}
