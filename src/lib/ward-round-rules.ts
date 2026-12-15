/** Daily consultant reviews are charged once each; nursing and allied-health notes are not. */
export const WARD_ROUND_SERVICE_CODE = "WARD_ROUND_CON";
export const WARD_ROUND_LINE = "Inpatient Consultant Ward Round / Review";
export const WARD_ROUND_FALLBACK_CENTS = 150000;

export function isBillableWardRound(roundType: string | null | undefined): boolean {
  const t = String(roundType ?? "").trim().toLowerCase();
  return t === "" || t === "consultant" || t === "review";
}

/** The catalogue price when one is set, otherwise the standard KES 1,500. */
export function wardRoundChargeCents(catalogCents: number | null | undefined): number {
  return typeof catalogCents === "number" && Number.isFinite(catalogCents) && catalogCents > 0 ? Math.round(catalogCents) : WARD_ROUND_FALLBACK_CENTS;
}
