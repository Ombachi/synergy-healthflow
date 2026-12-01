/** Any prescribed medication can be enrolled; no drug-specific list gates chronic care. */
export interface ChronicEnrollmentInput {
  id: string;
  patientId: string;
  visitId: string;
  prescriberId: string | null;
  medication: string;
  dose: string | null;
  frequency: string | null;
  condition: string;
  refillsAllowed: string;
  refillThresholdDays: string;
  quantity: string;
  startDate: string;
}

export function buildChronicEnrollment(input: ChronicEnrollmentInput): Record<string, unknown> {
  const refills = Number(input.refillsAllowed);
  const threshold = Number(input.refillThresholdDays);
  const quantity = input.quantity.trim() === "" ? null : Number(input.quantity);
  if (!input.medication.trim()) throw new Error("Pick a medication");
  if (!Number.isInteger(refills) || refills < 0) throw new Error("Refills allowed must be a whole number of 0 or more");
  if (!Number.isInteger(threshold) || threshold < 1) throw new Error("Refill reminder must be at least 1 day");
  if (quantity !== null && (!Number.isFinite(quantity) || quantity <= 0)) throw new Error("Quantity per refill must be more than 0");
  return {
    id: input.id,
    patient_id: input.patientId,
    encounter_id: input.visitId,
    encounter_type: "outpatient",
    medication: input.medication.trim(),
    dose: input.dose,
    frequency: input.frequency,
    condition: input.condition.trim() || null,
    quantity,
    refills_allowed: refills,
    refill_threshold_days: threshold,
    prescriber: input.prescriberId,
    start_date: input.startDate,
    status: "active",
  };
}
