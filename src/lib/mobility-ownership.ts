/** A patient-facing booking belongs to the user when they requested it or it is for their patient record. */
export function isOwnMobilityRequest(
  r: { patient_id?: string | null; requester_id?: string | null },
  userId: string | null | undefined,
  myPatientId: string | null | undefined,
): boolean {
  if (userId && r.requester_id === userId) return true;
  return !!myPatientId && r.patient_id === myPatientId;
}
