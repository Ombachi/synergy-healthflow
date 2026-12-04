import { accruedBedCharge } from "@/lib/discharge-rules";

export interface AccrualAdmission {
  id: string;
  visit_id: string | null;
  patient_id: string;
  admitted_at: string;
  discharged_at: string | null;
  status: string | null;
  bed_id: string | null;
}
export interface AccrualBed { id: string; ward_id: string | null }
export interface AccrualWard { id: string; daily_bed_rate_cents: number | null }
export interface AccrualInvoice { id: string; visit_id: string | null; patient_id?: string | null; status: string }
export interface AccrualItem { invoice_id: string; kind: string; amount_cents: number }

export interface RunningBedCharge { nights: number; rateCents: number; amountCents: number; outstandingCents: number; admittedAt: string }

const ENDED = new Set(["discharged", "cancelled", "canceled", "transferred_out", "deceased"]);

/** The admission is still occupying a bed, so nights keep accruing. */
export function isStillAdmitted(a: Pick<AccrualAdmission, "status" | "discharged_at">): boolean {
  return !a.discharged_at && !ENDED.has(String(a.status ?? "").toLowerCase());
}

/**
 * Bed nights accrued on an open bill while the patient is still admitted.
 * The amount is display-only until the final bill posts the bed line, and
 * bed lines already on the invoice are subtracted so nothing shows twice.
 */
export function runningBedCharge(
  invoice: AccrualInvoice,
  ctx: { admissions: AccrualAdmission[]; beds: AccrualBed[]; wards: AccrualWard[]; items: AccrualItem[]; now?: string },
): RunningBedCharge | null {
  if (invoice.status === "paid" || invoice.status === "void") return null;
  const live = ctx.admissions.filter(isStillAdmitted);
  const admission = invoice.visit_id
    ? live.find((a) => a.visit_id === invoice.visit_id)
    : live.find((a) => !a.visit_id && !!invoice.patient_id && a.patient_id === invoice.patient_id);
  if (!admission) return null;
  const bed = ctx.beds.find((b) => b.id === admission.bed_id);
  const ward = ctx.wards.find((w) => w.id === bed?.ward_id);
  const billedBedCents = ctx.items
    .filter((it) => it.invoice_id === invoice.id && String(it.kind ?? "").toLowerCase() === "bed")
    .reduce((s, it) => s + it.amount_cents, 0);
  const accrual = accruedBedCharge({
    admittedAt: admission.admitted_at,
    dailyRateCents: Number(ward?.daily_bed_rate_cents ?? 0),
    billedBedCents,
    ...(ctx.now ? { now: ctx.now } : {}),
  });
  return accrual ? { ...accrual, admittedAt: admission.admitted_at } : null;
}
