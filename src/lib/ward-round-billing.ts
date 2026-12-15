import { supabase } from "@/integrations/supabase/client";
import { WARD_ROUND_LINE, WARD_ROUND_SERVICE_CODE, wardRoundChargeCents } from "./ward-round-rules";

export type WardRoundChargeResult =
  | { status: "posted" | "already" }
  | { status: "no-visit" | "failed"; message: string };

const isMissingFunction = (e: { code?: string | null }) => e.code === "PGRST202" || e.code === "42883";

/**
 * Posts one ward-round line to the visit's open bill. The database function is idempotent per round;
 * where it is not installed the same check runs here, and an unconfirmed check never charges.
 */
export async function postWardRoundCharge(roundId: string, visitId: string | null | undefined): Promise<WardRoundChargeResult> {
  const viaDb = await supabase.rpc("post_ward_round_charge" as never, { _round_id: roundId } as never);
  if (!viaDb.error) return { status: "posted" };
  if (!isMissingFunction(viaDb.error)) return { status: "failed", message: viaDb.error.message };

  if (!visitId) return { status: "no-visit", message: "This admission has no linked visit, so the review charge was not added to a bill." };
  const existing = await supabase.from("invoice_items" as never).select("id").eq("ref_table", "ward_rounds").eq("ref_id", roundId).limit(1);
  if (existing.error) return { status: "failed", message: `Could not confirm whether this review was already charged: ${existing.error.message}` };
  if (((existing.data as unknown as { id: string }[] | null) ?? []).length > 0) return { status: "already" };

  const price = await supabase.from("service_catalog" as never).select("unit_price_cents").eq("code", WARD_ROUND_SERVICE_CODE).eq("active", true).limit(1);
  const catalogCents = ((price.data as unknown as { unit_price_cents: number }[] | null) ?? [])[0]?.unit_price_cents;
  const { error } = await supabase.rpc("add_invoice_line" as never, {
    _visit: visitId, _kind: "consultation", _ref_table: "ward_rounds", _ref_id: roundId,
    _desc: WARD_ROUND_LINE, _qty: 1, _unit: wardRoundChargeCents(catalogCents),
  } as never);
  return error ? { status: "failed", message: error.message } : { status: "posted" };
}
