/** Visit stages/statuses that mean the encounter is over and must leave clinician queues. */
const FINISHED = new Set(["closed", "completed", "discharged", "cancelled"]);

export function isVisitFinished(v: { status?: string | null; current_stage?: string | null }): boolean {
  return FINISHED.has(String(v.status ?? "").toLowerCase()) || FINISHED.has(String(v.current_stage ?? "").toLowerCase());
}
