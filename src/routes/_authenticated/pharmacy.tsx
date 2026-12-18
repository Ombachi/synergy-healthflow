import { useFacility } from "@/components/facility-context";
import { isMedicationCategory } from "@/lib/stock-category";
import { operationalScope, facilityOrLegacyFilter, fetchInChunks } from "@/lib/facility-scope";
import { showPrescriptionOnWorklist } from "@/lib/worklist-rules";
import { createFileRoute } from "@tanstack/react-router";
import { Pager, usePager } from "@/components/pager";
import { useState, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pill, AlertTriangle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { RoleGate } from "@/components/role-gate";
// Stock requests moved to global navigation under Orders (/orders/stock-requests).
import { WorkflowChip } from "@/components/workflow-chip";
import { isInpatientRow } from "@/lib/encounter-type";
import { useEncounterMap, encounterCounts, type EncounterFilter } from "@/hooks/use-encounter";
import { EncounterTabs } from "@/components/encounter-tabs";
import { RefillQueue } from "@/components/chronic/refill-queue";
import { isSearching, startOfTodayISO } from "@/lib/today-scope";

export const Route = createFileRoute("/_authenticated/pharmacy")({ head: () => ({ meta: [{ title: "Pharmacy | Litu Vault" }, { name: "description", content: "Pharmacy workspace for the selected healthcare facility." }, { property: "og:title", content: "Pharmacy | Litu Vault" }, { property: "og:description", content: "Pharmacy workspace for the selected healthcare facility." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }), component: () => <RoleGate path="/pharmacy"><PharmacyPortal /></RoleGate> });

interface Rx { id: string; visit_id: string; medication: string; dose: string | null; frequency: string | null; duration: string | null; instructions: string | null; created_at: string }
interface Dispense { id: string; prescription_id: string; quantity: number; status: string; dispensed_at: string; inventory_item_id: string | null }
interface InvItem { id: string; name: string; sku: string | null; quantity: number; reorder_threshold: number; category: string | null }

function PharmacyPortal() {
  const { activeFacility } = useFacility();
  const facilityId = activeFacility.id;
  const qc = useQueryClient();
  const { user, hasAnyRole } = useAuth();
  const canDispense = hasAnyRole(["pharmacist", "admin"]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "dispensed">("pending");
  const [encFilter, setEncFilter] = useState<EncounterFilter>("all");
  const [search, setSearch] = useState("");
  const encMap = useEncounterMap();

  const term = search.trim();
  const searching = isSearching(term);
  // Default: every prescription still waiting to be dispensed, whatever its date, plus today's
  // dispensed ones. Older dispensed history is reachable via search (patient name / MRN / medication).
  const rx = useQuery({ queryKey: ["pharm-rx", facilityId, searching ? term.toLowerCase() : "today"], queryFn: async () => {
    if (searching) {
      const like = `%${term}%`;
      const { data: pts } = await supabase.from("patients" as never).select("id").or(facilityOrLegacyFilter(facilityId))
        .or(`full_name.ilike.${like},medical_record_number.ilike.${like}`).limit(50);
      const pids = ((pts as unknown as { id: string }[]) ?? []).map((p) => p.id);
      let vids: string[] = [];
      if (pids.length) {
        const { data: vs } = await supabase.from("visits" as never).select("id").or(facilityOrLegacyFilter(facilityId)).in("patient_id", pids as never).limit(500);
        vids = ((vs as unknown as { id: string }[]) ?? []).map((v) => v.id);
      }
      const byMed = await operationalScope("prescriptions", facilityId).ilike("medication", like).order("created_at", { ascending: false }).limit(100);
      if (byMed.error) throw byMed.error;
      let byPatient: Rx[] = [];
      if (vids.length) {
        const r = await operationalScope("prescriptions", facilityId).in("visit_id", vids as never).order("created_at", { ascending: false }).limit(200);
        if (r.error) throw r.error;
        byPatient = (r.data as unknown as Rx[]) ?? [];
      }
      const map = new Map<string, Rx>();
      [...byPatient, ...((byMed.data as unknown as Rx[]) ?? [])].forEach((r) => map.set(r.id, r));
      return Array.from(map.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
    const { data, error } = await operationalScope("prescriptions", facilityId).order("created_at", { ascending: false }).limit(500);
    if (error) throw error; return (data as unknown as Rx[]) ?? [];
  }});
  const rxIds = (rx.data ?? []).map((r) => r.id);
  const dispenses = useQuery({ queryKey: ["pharm-disp", facilityId, rxIds.join(",")], enabled: rxIds.length > 0, queryFn: async () => {
    const rows = await fetchInChunks<Dispense>("pharmacy_dispenses", "prescription_id", rxIds);
    return rows.sort((a, b) => String(b.dispensed_at).localeCompare(String(a.dispensed_at)));
  }});
  const inv = useQuery({ queryKey: ["pharm-inv", facilityId], queryFn: async () => {
    const { data, error } = await operationalScope("inventory_items", facilityId).order("name");
    if (error) throw error; return (data as unknown as InvItem[]) ?? [];
  }});

  // Pharmacy works with medicines only; gloves, linen, reagents and other stock stay out of the dispense list.
  const meds = (inv.data ?? []).filter((i) => isMedicationCategory(i.category));

  const visitIds = Array.from(new Set((rx.data ?? []).map((r) => r.visit_id).filter(Boolean)));
  const visitPatients = useQuery({
    queryKey: ["pharm-visit-patients", facilityId, visitIds.join(",")], enabled: visitIds.length > 0,
    queryFn: async () => {
      const vs = await fetchInChunks<{ id: string; patient_id: string }>("visits", "id", visitIds, "id, patient_id");
      const pids = Array.from(new Set(vs.map((v) => v.patient_id).filter(Boolean)));
      const names: Record<string, { name: string; mrn: string | null }> = {};
      if (pids.length) {
        (await fetchInChunks<{ id: string; full_name: string; medical_record_number: string | null }>("patients", "id", pids, "id, full_name, medical_record_number"))
          .forEach((p) => { names[p.id] = { name: p.full_name, mrn: p.medical_record_number }; });
      }
      return vs.map((v) => ({ ...v, patient: names[v.patient_id] ?? null }));
    },
  });
  const patientFor = (visitId: string) => visitPatients.data?.find((v) => v.id === visitId)?.patient_id;
  const patientInfo = (visitId: string) => visitPatients.data?.find((v) => v.id === visitId)?.patient ?? null;

  const [dispOpen, setDispOpen] = useState<Rx | null>(null);
  const [form, setForm] = useState({ inventory_item_id: "", quantity: 0, instructions: "" });
  const [invSearch, setInvSearch] = useState("");

  /** Estimate dispense quantity from a text frequency like "TDS", "BD", "QID", "Q6H"
   * over the duration ("5 days", "1 week"). Fallback to 1 when it can't tell. */
  function estimateQty(rx: Rx): number {
    const freq = String(rx.frequency ?? "").toLowerCase();
    const dur = String(rx.duration ?? "").toLowerCase();
    const perDay =
      /qid|q6h|4\s*times?/.test(freq) ? 4 :
      /tds|tid|8h|3\s*times?/.test(freq) ? 3 :
      /bd|bid|12h|2\s*times?/.test(freq) ? 2 :
      /od|qd|nocte|mane|once/.test(freq) ? 1 : 1;
    const num = Number(dur.match(/\d+/)?.[0] ?? 0);
    const days = /week/.test(dur) ? num * 7 : /month/.test(dur) ? num * 30 : num || 1;
    return Math.max(1, perDay * days);
  }

  /** Fuzzy-match an inventory item to a medication string (first significant token). */
  function suggestInventoryId(medication: string): string {
    const items = meds;
    if (!items.length) return "";
    const med = medication.toLowerCase();
    // exact substring match on medication name first
    const exact = items.find((i) => med.includes(i.name.toLowerCase()) || i.name.toLowerCase().includes(med.split(/\s+/)[0]));
    if (exact) return exact.id;
    return "";
  }

  function openDispense(rx: Rx) {
    setDispOpen(rx);
    setInvSearch("");
    setForm({
      inventory_item_id: suggestInventoryId(rx.medication),
      quantity: estimateQty(rx),
      instructions: rx.instructions ?? "",
    });
  }

  const dispense = useMutation({
    mutationFn: async () => {
      if (!dispOpen) return;
      const qty = Number(form.quantity);
      if (!qty || qty <= 0) throw new Error("Quantity required");
      const item = inv.data?.find((i) => i.id === form.inventory_item_id);
      if (form.inventory_item_id && item && item.quantity < qty) throw new Error(`Only ${item.quantity} in stock`);
      const { error: e1 } = await supabase.from("pharmacy_dispenses" as never).insert({
        prescription_id: dispOpen.id, inventory_item_id: form.inventory_item_id || null,
        quantity: qty, instructions: form.instructions || dispOpen.instructions, dispensed_by: user!.id, status: "dispensed",
      } as never);
      if (e1) throw e1;
      if (form.inventory_item_id && item) {
        await supabase.from("inventory_items" as never).update({ quantity: item.quantity - qty } as never).eq("id", item.id);
        await supabase.from("inventory_movements" as never).insert({
          inventory_item_id: item.id, change: -qty, reason: `Dispense for ${dispOpen.medication}`,
          prescription_id: dispOpen.id, by_user: user!.id,
        } as never);
      }
    },
    onSuccess: () => {
      setDispOpen(null); setForm({ inventory_item_id: "", quantity: 0, instructions: "" });
      qc.invalidateQueries({ queryKey: ["pharm-disp"] });
      qc.invalidateQueries({ queryKey: ["pharm-inv"] });
      toast.success("Dispensed");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const lowStock = meds.filter((i) => i.quantity <= i.reorder_threshold);

  const statusOf = (r: Rx) => dispenses.data?.find((d) => d.prescription_id === r.id) ? "dispensed" : "pending";
  // Worklist rows: all undispensed prescriptions plus today's dispensed ones; a search shows everything it finds.
  const worklist = useMemo(() => {
    const rows = rx.data ?? [];
    if (searching) return rows;
    const today = startOfTodayISO();
    return rows.filter((r) => showPrescriptionOnWorklist(r, dispenses.data?.find((d) => d.prescription_id === r.id)?.dispensed_at, today));
  }, [rx.data, dispenses.data, searching]);
  const encCounts = useMemo(
    () => encounterCounts(worklist.map((r) => ({ ...r, patient_id: patientFor(r.visit_id) ?? null })), encMap.data),
    [worklist, encMap.data, visitPatients.data], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const filtered = useMemo(() => {
    return worklist.filter((r) => {
      const s = statusOf(r);
      if (filter !== "all" && s !== filter) return false;
      if (encFilter !== "all") {
        const isInp = isInpatientRow({ visit_id: r.visit_id, patient_id: patientFor(r.visit_id) ?? null }, encMap.data);
        if (encFilter === "inpatient" && !isInp) return false;
        if (encFilter === "outpatient" && isInp) return false;
      }
      return true;
    });
  }, [worklist, dispenses.data, filter, encFilter, search, encMap.data, visitPatients.data]); // eslint-disable-line

  const pager = usePager(filtered, 20);
  const selected = filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? null;
  const selDispense = selected && dispenses.data?.find((d) => d.prescription_id === selected.id);
  const selPid = selected && patientFor(selected.visit_id);

  return (
    <div className="flex flex-col gap-4">
      {/* TOP: alerts, refills, then filters across the page with the queue beneath */}
      <div className="flex flex-col gap-3">
        {lowStock.length > 0 && (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs">
            <div className="flex items-center gap-1 font-medium"><AlertTriangle className="h-3 w-3 text-amber-600" /> {lowStock.length} low-stock alerts</div>
          </div>
        )}
        {/* Stock requests now live in the global Orders area */}
        <RefillQueue />

        <div className="rounded-lg border bg-card">
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <div className="flex items-center gap-2 font-semibold"><Pill className="h-4 w-4 text-rose-500" /> Prescription queue</div>
            <div className="w-full sm:w-80">
              <EncounterTabs value={encFilter} onChange={setEncFilter} counts={encCounts} />
            </div>
            <div className="relative min-w-48 flex-1">
              <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient, MRN or drug (older records)" className="h-8 pl-7 text-xs" />
            </div>
            <div className="flex w-full gap-1 text-xs sm:w-64">
              {(["pending","dispensed","all"] as const).map((f) => (
                <button key={f} onClick={() => setFilter(f)}
                  className={`flex-1 rounded px-2 py-1 capitalize transition ${filter===f ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/70"}`}>{f}</button>
              ))}
            </div>
          </div>
          <div className="grid max-h-72 gap-2 overflow-auto p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {pager.total === 0 && <div className="col-span-full p-1 text-xs text-muted-foreground">{searching ? "No matching prescriptions." : "No prescriptions waiting. Search to find older dispensed ones."}</div>}
            {pager.slice.map((r) => {
              const active = r.id === selected?.id;
              const s = statusOf(r);
              return (
                <button key={r.id} onClick={() => setSelectedId(r.id)}
                  className={`flex w-full min-w-0 flex-col gap-0.5 rounded-md border border-l-4 p-3 text-left text-xs transition ${
                    active ? "bg-accent border-l-primary" : "hover:bg-accent/40"
                  }`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-sm">{r.medication}</span>
                    <WorkflowChip status={s} />
                  </div>
                  <span className="font-medium text-foreground">{patientInfo(r.visit_id)?.name ?? "Unknown patient"}{patientInfo(r.visit_id)?.mrn ? ` · ${patientInfo(r.visit_id)?.mrn}` : ""}</span>
                  <span className="text-muted-foreground">{[r.dose, r.frequency, r.duration].filter(Boolean).join(" · ") || "—"}</span>
                </button>
              );
            })}
          </div>
          <Pager {...pager} label="prescriptions" />
        </div>
      </div>

      {/* BELOW: selected prescription, full width */}
      <div className="flex min-h-64 flex-col rounded-lg border bg-card">
        {!selected ? (
          <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Select a prescription.</div>
        ) : (
          <div className="flex flex-1 flex-col overflow-auto">
            <div className="flex items-center justify-between border-b bg-muted/30 p-4">
              <div>
                <div className="text-lg font-semibold">{selected.medication}</div>
                <div className="text-xs text-muted-foreground">{patientInfo(selected.visit_id)?.name ?? "Unknown patient"}{patientInfo(selected.visit_id)?.mrn ? ` · ${patientInfo(selected.visit_id)?.mrn}` : ""} · {new Date(selected.created_at).toLocaleString("en-GB")}</div>
              </div>
              <WorkflowChip status={selDispense ? "dispensed" : "pending"} />
            </div>

            <div className="space-y-4 p-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-3">
                <Detail label="Dose" value={selected.dose ?? "—"} />
                <Detail label="Frequency" value={selected.frequency ?? "—"} />
                <Detail label="Duration" value={selected.duration ?? "—"} />
              </div>
              {selected.instructions && (
                <div className="rounded border bg-muted/30 p-3 text-xs">
                  <div className="font-medium">Instructions</div>
                  <div className="text-muted-foreground">{selected.instructions}</div>
                </div>
              )}
              {selDispense && (
                <div className="rounded border border-emerald-500/40 bg-emerald-500/5 p-3 text-xs">
                  <div className="font-medium">Dispensed</div>
                  <div className="text-muted-foreground">Qty {selDispense.quantity} · {new Date(selDispense.dispensed_at).toLocaleString("en-GB")}</div>
                </div>
              )}
              {canDispense && !selDispense && (
                <Button onClick={() => openDispense(selected)}><Pill className="h-4 w-4" /> Dispense</Button>
              )}
            </div>
          </div>
        )}
      </div>

      <Dialog open={!!dispOpen} onOpenChange={(v) => !v && setDispOpen(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Dispense: {dispOpen?.medication}</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <div>
              <Label>Search medicines in stock</Label>
              <div className="relative">
                <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input className="h-8 pl-7 text-xs" placeholder="Filter medicines…" value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)} />
              </div>
            </div>
            <div>
              <Label>Link to inventory item</Label>
              <select className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm"
                value={form.inventory_item_id} onChange={(e) => setForm({ ...form, inventory_item_id: e.target.value })}>
                <option value="">— none —</option>
                {meds
                  .filter((i) => !invSearch.trim() ? true : i.name.toLowerCase().includes(invSearch.toLowerCase()))
                  .map((i) => <option key={i.id} value={i.id}>{i.name} (qty {i.quantity}){i.category ? ` — ${i.category}` : ""}</option>)}
              </select>
              <div className="mt-1 text-[11px] text-muted-foreground">{meds.length === 0 ? "No stock is categorised as Pharmaceutical yet. Set the category on each medicine in Inventory, or dispense without linking stock." : "Only stock categorised as Pharmaceutical is listed. Auto-matched by medication name; refine with search if needed."}</div>
            </div>
            <div><Label>Quantity to dispense</Label><Input type="number" value={form.quantity || ""} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} /></div>
            <div><Label>Instructions to patient</Label><Textarea rows={2} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={() => dispense.mutate()} disabled={dispense.isPending}>Dispense & deduct stock</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border bg-background p-2">
      <div className="text-[10px] uppercase text-muted-foreground">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}
