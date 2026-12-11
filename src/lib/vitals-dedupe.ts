/** Vital-sign fields compared when deciding whether a reading repeats the previous one. */
export const VITAL_FIELDS = [
  "temperature_c", "heart_rate", "respiratory_rate", "systolic_bp", "diastolic_bp",
  "oxygen_saturation", "weight_kg", "height_cm", "pain_level",
] as const;

export type VitalReading = Partial<Record<(typeof VITAL_FIELDS)[number], number | string | null>> & {
  notes?: string | null;
  captured_at?: string | null;
};

/** Window in which an identical reading counts as an accidental double save. */
export const DUPLICATE_VITALS_WINDOW_MS = 60_000;

function same(a: unknown, b: unknown): boolean {
  const blank = (v: unknown) => v === null || v === undefined || v === "";
  if (blank(a) && blank(b)) return true;
  if (blank(a) || blank(b)) return false;
  return Number(a) === Number(b);
}

/** Two readings hold the same values (notes included). */
export function sameVitals(a: VitalReading, b: VitalReading): boolean {
  return VITAL_FIELDS.every((f) => same(a[f], b[f])) && (a.notes ?? "").trim() === (b.notes ?? "").trim();
}

/** True when `next` repeats `previous` and `previous` was saved within the last minute. */
export function isDuplicateVitals(next: VitalReading, previous: VitalReading | null | undefined, nowMs: number): boolean {
  if (!previous?.captured_at) return false;
  const age = nowMs - new Date(previous.captured_at).getTime();
  if (!Number.isFinite(age) || age < 0 || age > DUPLICATE_VITALS_WINDOW_MS) return false;
  return sameVitals(next, previous);
}
