export interface AutofillDiagnosis { diagnosis: string; icd_code: string | null; is_primary: boolean }
export interface AutofillLab { name: string; value: string | null; units: string | null; flag: string | null; date: string | null }
export interface AutofillRx { medication: string; dose: string | null; frequency: string | null; duration: string | null }
export interface AutofillInput {
  complaint: string | null; notes: string | null;
  diagnoses: readonly AutofillDiagnosis[]; labs: readonly AutofillLab[]; prescriptions: readonly AutofillRx[];
}

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB") : null);
const NORMAL_FLAGS = ["", "normal", "n"];

/** Drafts the three referral text boxes from the patient's records; an empty string means nothing was found. */
export function buildReferralAutofill(input: AutofillInput) {
  const diagnoses = [...input.diagnoses].sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
  const summary: string[] = [];
  if (input.complaint?.trim()) summary.push(`Presenting complaint: ${input.complaint.trim()}`);
  if (diagnoses.length) summary.push(`Diagnosis: ${diagnoses.map((d) => `${d.diagnosis}${d.icd_code ? ` (ICD-11 ${d.icd_code})` : ""}${d.is_primary ? " — primary" : ""}`).join("; ")}`);
  if (input.notes?.trim()) summary.push(`Clinical notes: ${input.notes.trim()}`);

  const investigations = input.labs.filter((l) => l.value?.trim()).map((l) => {
    const flag = l.flag && !NORMAL_FLAGS.includes(l.flag.trim().toLowerCase()) ? ` [${l.flag.trim()}]` : "";
    const date = day(l.date);
    return `${l.name}${date ? ` (${date})` : ""}: ${l.value?.trim()}${l.units ? ` ${l.units}` : ""}${flag}`;
  });

  const seen = new Set<string>();
  const medications: string[] = [];
  for (const rx of input.prescriptions) {
    const key = rx.medication.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    medications.push([rx.medication.trim(), rx.dose, rx.frequency, rx.duration].filter((part) => part?.trim()).join(" · "));
  }

  return { clinical_summary: summary.join("\n"), investigations: investigations.join("\n"), current_medications: medications.join("\n") };
}
