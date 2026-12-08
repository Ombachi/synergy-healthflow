/** Browser-safe rules for telling inpatient work from outpatient work and for matching lab searches. */
export interface InpatientSets {
  inpatientVisitIds?: Set<string> | undefined;
  inpatientPatientIds?: Set<string> | undefined;
}

/** An order is inpatient when its visit is an admission visit, or its patient is currently admitted. */
export function isInpatientRow(
  row: { visit_id?: string | null; patient_id?: string | null },
  sets: InpatientSets | undefined,
): boolean {
  if (row.visit_id && sets?.inpatientVisitIds?.has(row.visit_id)) return true;
  return !!(row.patient_id && sets?.inpatientPatientIds?.has(row.patient_id));
}

/** A catalog test matches when the term appears in its name, code or short name (whichever this database has). */
export function catalogTestMatches(test: Record<string, unknown>, term: string): boolean {
  const q = term.trim().toLowerCase();
  if (!q) return false;
  return ["name", "code", "short_name"].some((k) => String(test[k] ?? "").toLowerCase().includes(q));
}

/** Strips characters that would break a server-side text filter. */
export function safeSearchTerm(term: string): string {
  return term.replace(/[,()*%\\"]/g, " ").replace(/\s+/g, " ").trim();
}
