/** Which discharge screen a visit shows. */
export type DischargeView = "inpatient-active" | "inpatient-completed" | "outpatient";

/**
 * A visit with an admission is an inpatient stay for good: once the patient is discharged it shows
 * the completed inpatient discharge, never the outpatient form.
 */
export function dischargeView(admission: { discharged_at: string | null } | null | undefined): DischargeView {
  if (!admission) return "outpatient";
  return admission.discharged_at ? "inpatient-completed" : "inpatient-active";
}

/** Splits a patient's orders into those of the open visit and everything ordered before it. */
export function splitByVisit<T extends { visit_id: string | null }>(orders: T[], visitId: string): { current: T[]; past: T[] } {
  const current: T[] = [];
  const past: T[] = [];
  for (const order of orders) (order.visit_id === visitId ? current : past).push(order);
  return { current, past };
}
