/** Which discharge screen a visit shows. */
export type DischargeView = "inpatient-active" | "inpatient-completed" | "transitioned" | "outpatient";

/**
 * A visit with an admission is an inpatient stay for good: once the patient is discharged it shows
 * the completed inpatient discharge, never the outpatient form.
 */
export function dischargeView(admission: { discharged_at: string | null } | null | undefined, transitionedTo?: string | null): DischargeView {
  // An outpatient visit that ended in an admission points to the inpatient encounter instead of its own form.
  if (!admission) return transitionedTo ? "transitioned" : "outpatient";
  return admission.discharged_at ? "inpatient-completed" : "inpatient-active";
}

/** Splits a patient's orders into those of the open visit and everything ordered before it. */
export function splitByVisit<T extends { visit_id: string | null }>(orders: T[], visitId: string): { current: T[]; past: T[] } {
  const current: T[] = [];
  const past: T[] = [];
  for (const order of orders) (order.visit_id === visitId ? current : past).push(order);
  return { current, past };
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** Short reference staff see for an inpatient encounter. */
export function inpatientEncounterLabel(visitId: string): string {
  return `IP-${visitId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

/** The line added to an outpatient visit when its patient is admitted. */
export function admissionTransitionNote(inpatientVisitId: string): string {
  return `Admitted to inpatient — Encounter #${inpatientEncounterLabel(inpatientVisitId)} (${inpatientVisitId})`;
}

/** Reads the inpatient encounter back out of a visit's notes; null when the visit never became an admission. */
export function transitionedEncounterId(notes: string | null | undefined): string | null {
  for (const line of (notes ?? "").split("\n")) {
    if (!/admitted to inpatient/i.test(line)) continue;
    const id = UUID.exec(line)?.[0];
    if (id) return id.toLowerCase();
  }
  return null;
}

/** What closing an outpatient visit on admission writes; null when the visit is already closed. */
export function admissionClosePatch(visit: { notes: string | null; closed_at: string | null }, inpatientVisitId: string, nowIso: string) {
  if (visit.closed_at) return null;
  const note = admissionTransitionNote(inpatientVisitId);
  return { status: "completed", current_stage: "admitted", closed_at: nowIso, notes: visit.notes?.trim() ? `${visit.notes.trim()}\n${note}` : note };
}
