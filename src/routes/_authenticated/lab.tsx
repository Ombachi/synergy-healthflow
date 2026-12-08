import { useFacility } from "@/components/facility-context";
import { operationalScope, facilityOrLegacyFilter, fetchInChunks } from "@/lib/facility-scope";
import { LAB_DONE, openOrTodayFilter } from "@/lib/worklist-rules";
import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FlaskConical, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { RoleGate } from "@/components/role-gate";
import { WorkflowChip } from "@/components/workflow-chip";
import { useEncounterMap, encounterCounts, type EncounterFilter } from "@/hooks/use-encounter";
import { EncounterTabs } from "@/components/encounter-tabs";
import { isSearching, startOfTodayISO } from "@/lib/today-scope";
import { isInpatientRow, catalogTestMatches, safeSearchTerm } from "@/lib/encounter-type";
import { DEFAULT_PANIC_RANGES, panicFlag, type PanicRange } from "@/lib/lab-panic";

function PanicBadge() {
  return <span className="ml-1 inline-flex animate-pulse items-center rounded bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-destructive-foreground">🚨 CRITICAL PANIC</span>;
}

export const Route = createFileRoute("/_authenticated/lab")({ head: () => ({ meta: [{ title: "Lab | Litu Vault" }, { name: "description", content: "Lab workspace for the selected healthcare facility." }, { property: "og:title", content: "Lab | Litu Vault" }, { property: "og:description", content: "Lab workspace for the selected healthcare facility." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }), component: () => <RoleGate path="/lab"><LabPortal /></RoleGate> });

interface Test { id: string; code: string; name: string; specimen: string | null; container: string | null; units: string | null; reference_range: string | null }
interface Order { id: string; visit_id: string | null; patient_id: string; test_id: string; status: string; priority: string; clinical_notes: string | null; created_at: string }
interface Patient { id: string; full_name: string }
interface Sample { id: string; order_id: string; sample_code: string | null; condition: string | null; collected_at: string | null }
interface Tmpl { id: string; test_id: string; parameter_name: string; units: string | null; reference_range: string | null; reference_low: number | null; reference_high: number | null; input_type: string; select_options: string | null; display_order: number; gender: string | null; age_group: string | null; auto_formula: string | null }
interface ValueRow { id: string; order_id: string; template_id: string | null; parameter_name: string; value_text: string | null; value_numeric: number | null; units: string | null; reference_range: string | null; abnormal_flag: string | null }

function LabPortal() {
  const { activeFacility } = useFacility();
  const facilityId = activeFacility.id;
  const qc = useQueryClient();
  const { user, hasAnyRole } = useAuth();
  const canWork = hasAnyRole(["lab_tech", "admin"]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "collected" | "resulted">("pending");
  const [encFilter, setEncFilter] = useState<EncounterFilter>("all");
  const [search, setSearch] = useState("");
  const encMap = useEncounterMap();

  const term = search.trim();
  const searching = isSearching(term);
  // Default: every order still waiting, whatever its date, plus today's finished ones; older finished work via search.
  const orders = useQuery({ queryKey: ["lab-orders", facilityId, searching ? term.toLowerCase() : "today"], queryFn: async () => {
    if (searching) {
      const safe = safeSearchTerm(term);
      if (!safe) return [];
      const like = `%${safe}%`;
      const { data: pts } = await supabase.from("patients" as never).select("id").or(facilityOrLegacyFilter(facilityId))
        .or(`full_name.ilike.${like},medical_record_number.ilike.${like}`).limit(50);
      const pids = ((pts as unknown as { id: string }[]) ?? []).map((p) => p.id);
      // Match tests by name, code or short name, whichever columns this database has.
      const { data: cat } = await supabase.from("lab_tests_catalog" as never).select("*").limit(5000);
      const tids = ((cat as unknown as ({ id: string } & Record<string, unknown>)[]) ?? [])
        .filter((t) => catalogTestMatches(t, safe)).map((t) => t.id).slice(0, 100);
      const found = new Map<string, Order>();
      const keep = (rows: unknown) => ((rows as Order[] | null) ?? []).forEach((r) => found.set(r.id, r));
      const ors = [pids.length ? `patient_id.in.(${pids.join(",")})` : "", tids.length ? `test_id.in.(${tids.join(",")})` : ""].filter(Boolean);
      if (ors.length) {
        const { data, error } = await operationalScope("lab_orders", facilityId).or(ors.join(",")).order("created_at", { ascending: false }).limit(200);
        if (error) throw error;
        keep(data);
      }
      // Free text written on the order itself; a column this database lacks is simply skipped.
      const byText = await Promise.all(["clinical_notes", "notes", "custom_test_name"].map((col) =>
        operationalScope("lab_orders", facilityId).ilike(col, like).order("created_at", { ascending: false }).limit(200)));
      byText.forEach((res) => { if (!res.error) keep(res.data); });
      return [...found.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
    const { data, error } = await operationalScope("lab_orders", facilityId).or(openOrTodayFilter(LAB_DONE, startOfTodayISO())).order("created_at", { ascending: false }).limit(500);
    if (error) throw error; return (data as unknown as Order[]) ?? [];
  }});
  const tests = useQuery({ queryKey: ["lab-tests", facilityId], queryFn: async () => {
    const { data, error } = await supabase.from("lab_tests_catalog" as never).select("*").order("name");
    if (error) throw error; return (data as unknown as Test[]) ?? [];
  }});
  const orderPids = Array.from(new Set((orders.data ?? []).map((o) => o.patient_id).filter(Boolean)));
  const patients = useQuery({ queryKey: ["lab-patients", facilityId, orderPids.join(",")], enabled: orderPids.length > 0, queryFn: async () => {
    return fetchInChunks<Patient>("patients", "id", orderPids, "id, full_name");
  }});
  const orderIds = (orders.data ?? []).map((o) => o.id);
  const samples = useQuery({ queryKey: ["lab-samples-all", facilityId, orderIds.join(",")], enabled: orderIds.length > 0, queryFn: async () => {
    return fetchInChunks<Sample>("lab_samples", "order_id", orderIds);
  }});
  const allValues = useQuery({ queryKey: ["lab-values-all", facilityId, orderIds.join(",")], enabled: orderIds.length > 0, queryFn: async () => {
    return fetchInChunks<ValueRow>("lab_result_values", "order_id", orderIds);
  }});

  const testName = (id: string) => tests.data?.find((t) => t.id === id)?.name ?? "—";
  const testInfo = (id: string) => tests.data?.find((t) => t.id === id);
  const patientName = (id: string) => patients.data?.find((p) => p.id === id)?.full_name ?? "—";

  const encCounts = useMemo(
    () => encounterCounts(orders.data ?? [], encMap.data),
    [orders.data, encMap.data],
  );

  const filtered = useMemo(() => {
    return (orders.data ?? []).filter((o) => {
      if (filter !== "all") {
        if (filter === "pending") {
          if (o.status !== "pending" && o.status !== "ordered") return false;
        } else if (o.status !== filter) return false;
      }
      if (encFilter !== "all") {
        const isInp = isInpatientRow(o, encMap.data);
        if (encFilter === "inpatient" && !isInp) return false;
        if (encFilter === "outpatient" && isInp) return false;
      }
      return true;
    });
  }, [orders.data, filter, encFilter, search, tests.data, patients.data, encMap.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = filtered.find((o) => o.id === selectedId) ?? filtered[0] ?? null;
  const selSample = selected && samples.data?.find((s) => s.order_id === selected.id);
  const selTest = selected && testInfo(selected.test_id);
  const selValues = (allValues.data ?? []).filter((v) => v.order_id === selected?.id);

  // Per-test template
  const template = useQuery({
    queryKey: ["lab-tpl", facilityId, selected?.test_id],
    enabled: !!selected?.test_id,
    queryFn: async () => {
      const { data, error } = await supabase.from("lab_result_templates" as never)
        .select("*").eq("test_id", selected!.test_id).order("display_order");
      if (error) throw error; return (data as unknown as Tmpl[]) ?? [];
    },
  });

  // Patient of selected order (for gender/age-dependent reference ranges)
  const selPatient = useQuery({
    queryKey: ["lab-patient-full", facilityId, selected?.patient_id],
    enabled: !!selected?.patient_id,
    queryFn: async () => {
      const { data } = await supabase.from("patients" as never)
        .select("id, gender, date_of_birth").eq("id", selected!.patient_id).maybeSingle();
      return data as unknown as { id: string; gender: string | null; date_of_birth: string | null } | null;
    },
  });

  // Filter template rows to the patient's dimensions (gender + adult/child).
  // A template row with gender=null/age_group=null applies to any patient.
  const filteredTemplate = useMemo(() => {
    const rows = template.data ?? [];
    if (rows.length === 0) return rows;
    const pg = String(selPatient.data?.gender ?? "").toLowerCase();
    const dob = selPatient.data?.date_of_birth;
    const ageYears = dob ? (Date.now() - new Date(dob).getTime()) / (365.25 * 86400000) : null;
    const ageGroup = ageYears == null ? null : (ageYears < 12 ? "child" : "adult");
    // Group by parameter_name — pick the best-fitting variant.
    const byName = new Map<string, Tmpl[]>();
    for (const r of rows) {
      const arr = byName.get(r.parameter_name) ?? [];
      arr.push(r); byName.set(r.parameter_name, arr);
    }
    const score = (t: Tmpl) => {
      let s = 0;
      if (t.gender && t.gender.toLowerCase() === pg) s += 2;
      else if (t.gender) s -= 5;
      if (t.age_group && t.age_group === ageGroup) s += 2;
      else if (t.age_group) s -= 5;
      return s;
    };
    const out: Tmpl[] = [];
    for (const [, arr] of byName) {
      arr.sort((a, b) => score(b) - score(a));
      out.push(arr[0]);
    }
    return out.sort((a, b) => a.display_order - b.display_order);
  }, [template.data, selPatient.data]);


  const collect = useMutation({
    mutationFn: async (orderId: string) => {
      const { error: e1 } = await supabase.from("lab_samples" as never).insert({
        order_id: orderId, sample_code: `S-${Math.random().toString(36).slice(2,8).toUpperCase()}`,
        collected_by: user!.id, condition: "good",
      } as never);
      if (e1) throw e1;
      const { error: e2 } = await supabase.from("lab_orders" as never).update({ status: "collected" } as never).eq("id", orderId);
      if (e2) throw e2;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["lab-orders"] }); qc.invalidateQueries({ queryKey: ["lab-samples-all"] }); toast.success("Sample collected"); },
    onError: (e: Error) => toast.error(e.message),
  });

  // Shared danger limits (database list when available, built-in defaults otherwise)
  const panicRanges = useQuery({
    queryKey: ["lab-critical-ranges"],
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<PanicRange[]> => {
      const { data, error } = await supabase.from("lab_critical_ranges" as never).select("*");
      if (error || !data) return DEFAULT_PANIC_RANGES;
      const rows = (data as unknown as Array<Record<string, unknown>>).map((r) => ({
        parameter: String(r["parameter_name"] ?? r["test_name"] ?? r["parameter"] ?? "").toLowerCase(),
        units: String(r["units"] ?? ""),
        critical_low: r["critical_low"] == null ? null : Number(r["critical_low"]),
        critical_high: r["critical_high"] == null ? null : Number(r["critical_high"]),
      })).filter((r) => r.parameter);
      return [...rows, ...DEFAULT_PANIC_RANGES];
    },
  });
  const ranges = panicRanges.data ?? DEFAULT_PANIC_RANGES;

  // Template-driven result entry
  const [entryOpen, setEntryOpen] = useState(false);
  const [entryValues, setEntryValues] = useState<Record<string, string>>({});
  const [entryComments, setEntryComments] = useState("");

  function openEntry() {
    if (!selected) return;
    const init: Record<string, string> = {};
    template.data?.forEach((t) => { init[t.id] = ""; });
    setEntryValues(init);
    setEntryComments("");
    setEntryOpen(true);
  }

  const submitTemplate = useMutation({
    mutationFn: async () => {
      if (!selected) return;
      const rows = (template.data ?? [])
        .filter((t) => (entryValues[t.id] ?? "").trim() !== "")
        .map((t) => {
          const raw = entryValues[t.id].trim();
          const num = t.input_type === "numeric" ? Number(raw) : null;
          return {
            order_id: selected.id,
            template_id: t.id,
            parameter_name: t.parameter_name,
            value_text: raw,
            value_numeric: Number.isFinite(num) ? num : null,
            units: t.units,
            reference_range: t.reference_range,
            performed_by: user!.id,
          };
        });
      if (rows.length === 0) throw new Error("Enter at least one parameter value");
      const flagged = rows.map((r) => {
        const f = panicFlag(r.parameter_name, r.value_numeric, ranges);
        return f ? { ...r, abnormal_flag: f } : r;
      });
      const criticalRows = flagged.filter((r) => "abnormal_flag" in r);
      const { error: e1 } = await supabase.from("lab_result_values" as never).insert(flagged as never);
      if (e1) throw e1;
      // also keep a one-line summary in lab_results for compatibility
      const summary = rows.map((r) => `${r.parameter_name}: ${r.value_text}${r.units ? " "+r.units : ""}`).join("; ");
      await supabase.from("lab_results" as never).insert({
        order_id: selected.id, result_value: summary, comments: entryComments || null, performed_by: user!.id,
        ...(criticalRows.length > 0 ? { abnormal_flag: "CRITICAL" } : {}),
      } as never);
      if (criticalRows.length > 0) {
        const { data: ord } = await supabase.from("lab_orders" as never).select("ordered_by").eq("id", selected.id).maybeSingle();
        const doctorId = (ord as unknown as { ordered_by?: string | null } | null)?.ordered_by;
        if (doctorId) {
          const list = criticalRows.map((r) => `${r.parameter_name} ${r.value_text}${r.units ? " " + r.units : ""}`).join(", ");
          await supabase.from("notifications" as never).insert({
            recipient_id: doctorId, type: "critical_result", entity_type: "lab_order", entity_id: selected.id, title: "🚨 Critical lab result",
            body: `${patientName(selected.patient_id)}: ${list}. Review immediately.`,
            link: "/critical-results",
          } as never);
        }
      }
      const { error: e3 } = await supabase.from("lab_orders" as never).update({ status: "resulted" } as never).eq("id", selected.id);
      if (e3) throw e3;
      return criticalRows.length;
    },
    onSuccess: (critical) => {
      setEntryOpen(false);
      if (critical) toast.error(`${critical} critical panic value(s) — ordering doctor alerted`);
      qc.invalidateQueries({ queryKey: ["lab-orders"] });
      qc.invalidateQueries({ queryKey: ["lab-values-all"] });
      toast.success("Results saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="rounded-lg border bg-card">
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <div className="flex items-center gap-2 font-semibold"><FlaskConical className="h-4 w-4 text-emerald-600" /> Lab queue</div>
            <div className="w-full sm:w-80">
              <EncounterTabs value={encFilter} onChange={setEncFilter} counts={encCounts} />
            </div>
            <div className="relative min-w-48 flex-1">
              <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input placeholder="Search test or patient (older records)..." value={search} onChange={(e)=>setSearch(e.target.value)} className="h-8 pl-7 text-xs" />
            </div>
            <div className="flex w-full gap-1 text-xs sm:w-80">
              {(["pending","collected","resulted","all"] as const).map((f) => (
                <button key={f} onClick={() => setFilter(f)}
                  className={`flex-1 rounded px-2 py-1 capitalize transition ${filter===f ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/70"}`}>{f}</button>
              ))}
            </div>
          </div>
          <div className="grid max-h-72 gap-2 overflow-auto p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.length === 0 && <div className="col-span-full p-1 text-xs text-muted-foreground">{searching ? "No matching orders." : "No lab orders waiting. Search to find older results."}</div>}
            {filtered.map((o) => {
              const active = o.id === selected?.id;
              return (
                <button key={o.id} onClick={() => setSelectedId(o.id)}
                  className={`flex w-full min-w-0 flex-col gap-0.5 rounded-md border border-l-4 p-3 text-left text-xs transition ${
                    active ? "bg-accent border-l-primary" : "hover:bg-accent/40"
                  }`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-sm">{testName(o.test_id)}</span>
                    <WorkflowChip status={o.status} />
                  </div>
                  <span className="text-muted-foreground">{patientName(o.patient_id)} · {o.priority}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex min-h-64 flex-col rounded-lg border bg-card">
        {!selected ? (
          <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Select a lab order.</div>
        ) : (
          <div className="flex flex-1 flex-col overflow-auto">
            <div className="flex items-center justify-between border-b bg-muted/30 p-4">
              <div>
                <div className="text-lg font-semibold">{testName(selected.test_id)}</div>
                <div className="text-xs text-muted-foreground">Patient: {patientName(selected.patient_id)} · {new Date(selected.created_at).toLocaleString("en-GB")}</div>
              </div>
              <WorkflowChip status={selected.status} />
            </div>

            <div className="space-y-4 p-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <Detail label="Specimen" value={selTest?.specimen ?? "—"} />
                <Detail label="Container" value={selTest?.container ?? "—"} />
              </div>

              {selected.clinical_notes && (
                <div className="rounded border bg-muted/30 p-3 text-xs">
                  <div className="font-medium">Clinical notes</div>
                  <div className="text-muted-foreground">{selected.clinical_notes}</div>
                </div>
              )}

              {selSample && (
                <div className="rounded border p-3 text-xs">
                  <div className="font-medium">Sample</div>
                  <div className="text-muted-foreground">{selSample.sample_code} · {selSample.condition}</div>
                </div>
              )}

              {/* Template-loaded parameter table */}
              <div className="rounded border">
                <div className="border-b p-2 text-xs font-medium">Parameters {template.data ? `(${template.data.length})` : ""}</div>
                {(template.data?.length ?? 0) === 0 ? (
                  <div className="p-3 text-xs text-muted-foreground">
                    No template defined for this test. Ask an administrator to set parameters at <span className="font-mono">/lab-templates</span>.
                  </div>
                ) : (
                  <table className="w-full text-xs">
                    <thead className="bg-muted/30">
                      <tr><th className="p-2 text-left">Parameter</th><th className="p-2 text-left">Result</th><th className="p-2 text-left">Units</th><th className="p-2 text-left">Reference</th><th className="p-2 text-left">Flag</th></tr>
                    </thead>
                    <tbody>
                      {filteredTemplate.map((t) => {
                        const v = selValues.find((x) => x.template_id === t.id);
                        return (
                          <tr key={t.id} className="border-t">
                            <td className="p-2 font-medium">{t.parameter_name}</td>
                            <td className="p-2">{v?.value_text ?? "—"}{(v?.abnormal_flag?.startsWith("critical") || panicFlag(t.parameter_name, v?.value_numeric ?? null, ranges)) && <PanicBadge />}</td>
                            <td className="p-2">{t.units ?? "—"}</td>
                            <td className="p-2 text-muted-foreground">{t.reference_range ?? (t.reference_low != null || t.reference_high != null ? `${t.reference_low ?? ""}–${t.reference_high ?? ""}` : "—")}</td>
                            <td className="p-2">{v?.abnormal_flag && <span className={v.abnormal_flag === "normal" ? "text-emerald-600" : "text-destructive"}>{v.abnormal_flag}</span>}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {canWork && (
                <div className="flex gap-2">
                  {!selSample && <Button onClick={() => collect.mutate(selected.id)}>Collect sample</Button>}
                  {selSample && selValues.length === 0 && (template.data?.length ?? 0) > 0 && (
                    <Button onClick={openEntry}>Enter results</Button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <Dialog open={entryOpen} onOpenChange={setEntryOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Enter results — {selected && testName(selected.test_id)}</DialogTitle></DialogHeader>
          <div className="max-h-[60vh] space-y-2 overflow-auto">
            {filteredTemplate.map((t) => {
              const isAuto = !!t.auto_formula;
              function handleChange(val: string) {
                const next = { ...entryValues, [t.id]: val };
                // Auto-calc IFCC / eAG when HbA1c% is entered
                if (t.parameter_name === "HbA1c") {
                  const n = Number(val);
                  if (Number.isFinite(n)) {
                    for (const other of filteredTemplate) {
                      if (other.auto_formula === "ifcc_from_hba1c") {
                        next[other.id] = ((n - 2.15) * 10.929).toFixed(1);
                      } else if (other.auto_formula === "eag_from_hba1c") {
                        next[other.id] = (28.7 * n - 46.7).toFixed(0);
                      }
                    }
                  }
                }
                setEntryValues(next);
              }
              const rawEntry = (entryValues[t.id] ?? "").trim();
              const live = t.input_type === "numeric" && rawEntry !== "" ? panicFlag(t.parameter_name, Number(rawEntry), ranges) : null;
              return (
                <div key={t.id} className={`grid grid-cols-12 items-center gap-2 rounded ${live ? "bg-destructive/10 ring-1 ring-destructive" : ""}`}>
                  <Label className="col-span-4 text-xs">
                    {t.parameter_name}{t.units ? ` (${t.units})` : ""}
                    {isAuto && <span className="ml-1 rounded bg-primary/10 px-1 text-[9px] text-primary">auto</span>}
                  </Label>
                  {t.input_type === "select" ? (
                    <select className="col-span-5 h-9 rounded border bg-background px-2 text-sm"
                      value={entryValues[t.id] ?? ""}
                      onChange={(e) => handleChange(e.target.value)}>
                      <option value="">—</option>
                      {(t.select_options ?? "").split(",").map((s) => s.trim()).filter(Boolean).map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : (
                    <Input className="col-span-5" type={t.input_type === "numeric" ? "number" : "text"}
                      value={entryValues[t.id] ?? ""} readOnly={isAuto}
                      onChange={(e) => handleChange(e.target.value)} />
                  )}
                  <span className="col-span-3 text-[10px] text-muted-foreground">
                    Ref {t.reference_range ?? `${t.reference_low ?? ""}–${t.reference_high ?? ""}`}
                    {live && <PanicBadge />}
                  </span>
                </div>
              );
            })}

            <div className="pt-2">
              <Label className="text-xs">Comments</Label>
              <Textarea rows={2} value={entryComments} onChange={(e) => setEntryComments(e.target.value)} />
            </div>
          </div>
          <DialogFooter><Button onClick={() => submitTemplate.mutate()} disabled={submitTemplate.isPending}>Save results</Button></DialogFooter>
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
