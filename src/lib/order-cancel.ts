import { supabase } from "@/integrations/supabase/client";
import { isAwaitingOrder } from "@/lib/worklist-rules";

export type CancellableOrderTable = "lab_orders" | "imaging_orders" | "procedure_orders";

/** An order can be removed only while nobody has started working on it. */
export function canRemoveOrder(status: string | null | undefined): boolean {
  return isAwaitingOrder(status);
}

/** Cancelled orders never show on active clinical lists. */
export function isCancelledOrder(status: string | null | undefined): boolean {
  const s = (status ?? "").trim().toLowerCase();
  return s === "cancelled" || s === "canceled";
}

/** PostgREST filter that keeps untagged rows: a plain `neq` would silently drop rows with no status. */
export const NOT_CANCELLED_FILTER = "status.is.null,status.neq.cancelled";

/**
 * Cancels a pending order and takes its charge off any bill that is not yet settled.
 * Returns a warning when the order was cancelled but the charge could not be removed.
 */
export async function cancelPendingOrder(table: CancellableOrderTable, id: string, visitId: string): Promise<string | null> {
  const { data: row, error: readErr } = await supabase.from(table as never).select("status").eq("id", id).maybeSingle();
  if (readErr) throw readErr;
  const status = (row as { status?: string | null } | null)?.status;
  if (!canRemoveOrder(status)) throw new Error("This order is already being worked on and can no longer be removed.");

  const { error } = await supabase.from(table as never).update({ status: "cancelled" } as never).eq("id", id);
  if (error) throw error;

  if (table === "procedure_orders") {
    // Clear the nursing queue ticket when no other procedure is still waiting for this visit.
    const { data: rest } = await supabase.from("procedure_orders" as never).select("id, status").eq("visit_id", visitId);
    const waiting = ((rest as unknown as { id: string; status: string | null }[]) ?? []).some((r) => r.id !== id && canRemoveOrder(r.status));
    if (!waiting) {
      await supabase.from("visit_queue" as never).delete().eq("visit_id", visitId).eq("queue_type", "procedure").is("served_at", null);
    }
  }

  // Remove the matching charge, but never touch a bill that is already paid or void.
  const { data: items, error: itemErr } = await supabase.from("invoice_items" as never)
    .select("id, invoice_id").eq("ref_table", table).eq("ref_id", id);
  if (itemErr) return "Order removed, but its charge could not be checked. Ask billing to remove it from the bill.";
  const lines = (items as unknown as { id: string; invoice_id: string }[]) ?? [];
  let warning: string | null = null;
  for (const line of lines) {
    const { data: inv } = await supabase.from("invoices" as never).select("id, status").eq("id", line.invoice_id).maybeSingle();
    const invStatus = (inv as { status?: string } | null)?.status ?? "";
    if (invStatus === "paid" || invStatus === "void") {
      warning = "Order removed. Its charge is on a settled bill, so billing must issue a credit note.";
      continue;
    }
    const { error: delErr } = await supabase.from("invoice_items" as never).delete().eq("id", line.id);
    if (delErr) { warning = "Order removed, but its charge is still on the bill. Ask billing to remove it."; continue; }
    const { data: remaining } = await supabase.from("invoice_items" as never).select("amount_cents").eq("invoice_id", line.invoice_id);
    const total = ((remaining as unknown as { amount_cents: number | null }[]) ?? []).reduce((sum, r) => sum + (r.amount_cents ?? 0), 0);
    await supabase.from("invoices" as never).update({ total_cents: total } as never).eq("id", line.invoice_id);
  }
  return warning;
}
