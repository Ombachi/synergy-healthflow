/** Department worklists: every order still waiting, whatever its date, plus work finished today. */
export const LAB_DONE = ["resulted", "completed", "cancelled"] as const;
export const IMAGING_DONE = ["reported", "completed", "cancelled"] as const;

/** PostgREST `or` filter for a worklist: not finished, or created today. */
export function openOrTodayFilter(done: readonly string[], todayISO: string): string {
  return `status.not.in.(${done.join(",")}),created_at.gte.${todayISO}`;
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
