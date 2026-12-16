import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LogOut, Sparkles, FileText, ShieldCheck, Receipt } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { ActiveAdmission } from "@/components/admission-picker";
import { useBedRates } from "@/hooks/use-bed-accrual-data";
import { closeDoctorQueueForAdmission } from "@/lib/visit-queue";
import { DEFAULT_DIET, DEFAULT_RED_FLAGS, aggregateFinalBill, composeDischargeDiagnosis, type ClearanceState, type RecordedDiagnosis } from "@/lib/discharge-rules";
import { exportTakeHomePDF } from "@/lib/take-home-pdf";
import { formatKes } from "@/lib/money";

const clearanceKey = (id: string) => `litu-vault:discharge-clearance:${id}`;

interface Invoice { id: string; visit_id: string | null; status: string; total_cents: number; paid_cents: number; patient_id: string; notes?: string | null }
interface WardRound { round_at: string; round_type: string | null; subjective: string | null; objective: string | null; assessment: string | null; plan: string | null }
interface CarePlan { id: string; plan_type: string; title: string; problem: string | null; status: string }
interface CarePlanGoal { care_plan_id: string; goal: string; intervention: string | null; status: string }
interface MedOrder { id: string; medication: string; dose: string | null; route: string | null; frequency: string | null; indication: string | null; status: string; stop_at: string | null }
interface MarRow { medication_order_id: string; administered_at: string; status: string; dose_given: string | null }

/**
 * Inpatient discharge for one admission: compiles the hospital course from ward rounds, care plans and
 * the medication chart, posts the final bill, prints the take-home pack and releases the bed.
 * Used by the Discharge planning page and by the doctor's Discharge tab. Mount with key={admission.id}.
 */
export function InpatientDischargeSuite({ admission: sel, recordedDiagnoses, onDischarged }: { admission: ActiveAdmission; recordedDiagnoses?: RecordedDiagnosis[]; onDischarged?: () => void }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [expected, setExpected] = useState("");
  const [summary, setSummary] = useState({ diagnosis: "", course: "", medications: "", follow_up: "" });
  // Recorded ICD-11 diagnoses (primary first) plus the admitting diagnosis fill the field until the doctor edits it.
  const recordedDx = composeDischargeDiagnosis(sel.primary_diagnosis, recordedDiagnoses ?? []);
  const [dxEdited, setDxEdited] = useState(false);
  useEffect(() => {
    if (!dxEdited && recordedDx) setSummary((s) => (s.diagnosis === recordedDx ? s : { ...s, diagnosis: recordedDx }));
  }, [recordedDx, dxEdited]);
  const [clearance, setClearance] = useState<ClearanceState>({});
  const [ttoDone, setTtoDone] = useState<string[]>([]);
  const [sponsorSigned, setSponsorSigned] = useState(false);
  // The bed rate comes from the patient's own ward, so this screen and the billing page agree.
  const [bedRate, setBedRate] = useState("");
  const selBedId = sel.bed_id ?? null;
  const bedRates = useBedRates(selBedId ? [selBedId] : []);
  const wardRateCents = (() => {
    if (!selBedId || !bedRates.data) return null;
    const wardId = bedRates.data.beds.find((b) => b.id === selBedId)?.ward_id;
    const rate = bedRates.data.wards.find((w) => w.id === wardId)?.daily_bed_rate_cents;
    return typeof rate === "number" && rate > 0 ? rate : null;
  })();
  useEffect(() => {
    setBedRate(wardRateCents != null ? String(wardRateCents / 100) : "");
  }, [wardRateCents]);
  const [pack, setPack] = useState({ diet: DEFAULT_DIET, red_flags: DEFAULT_RED_FLAGS.join("\n"), sick_off_days: "0" });

  useEffect(() => {
    try {
      const raw = JSON.parse(window.localStorage.getItem(clearanceKey(sel.id)) ?? "{}");
      setClearance(raw.clearance ?? {}); setTtoDone(raw.ttoDone ?? []); setSponsorSigned(!!raw.sponsorSigned);
    } catch { setClearance({}); setTtoDone([]); setSponsorSigned(false); }
  }, [sel.id]);

  const invoices = useQuery({
    queryKey: ["disc-invoices", sel.patient_id],
    queryFn: async () => {
      const { data, error } = await supabase.from("invoices" as never).select("*").eq("patient_id", sel.patient_id);
      if (error) throw error;
      return (data as unknown as Invoice[]) ?? [];
    },
  });

  const clinicalData = useQuery({
    queryKey: ["disc-clinical", sel.id],
    queryFn: async () => {
      const [roundsR, plansR, medsR] = await Promise.all([
        supabase.from("ward_rounds" as never).select("*").eq("admission_id", sel.id).order("round_at", { ascending: true }),
        supabase.from("care_plans" as never).select("*").eq("admission_id", sel.id),
        supabase.from("medication_orders" as never).select("*").eq("admission_id", sel.id),
      ]);
      const plans = (plansR.data as unknown as CarePlan[] | null) ?? [];
      const meds = (medsR.data as unknown as MedOrder[] | null) ?? [];
      const goalsR = plans.length > 0
        ? await supabase.from("care_plan_goals" as never).select("*").in("care_plan_id", plans.map((p) => p.id) as never)
        : { data: [] };
      const marR = meds.length > 0
        ? await supabase.from("mar_administrations" as never).select("*").in("medication_order_id", meds.map((m) => m.id) as never)
        : { data: [] };
      return {
        rounds: (roundsR.data as unknown as WardRound[] | null) ?? [],
        plans,
        goals: (goalsR.data as unknown as CarePlanGoal[] | null) ?? [],
        meds,
        mar: (marR.data as unknown as MarRow[] | null) ?? [],
      };
    },
  });

  function generate() {
    if (!clinicalData.data) return;
    const { rounds, plans, goals, meds, mar } = clinicalData.data;

    const primary = recordedDx || rounds[rounds.length - 1]?.assessment || "";
    const admitDate = new Date(sel.admitted_at).toLocaleDateString("en-GB");

    const courseLines: string[] = [
      `Patient admitted on ${admitDate} to ${sel.ward_name ?? "the ward"} bed ${sel.bed_code ?? "—"}.`,
      sel.admission_reason ? `Reason for admission: ${sel.admission_reason}.` : "",
    ].filter(Boolean);

    if (rounds.length > 0) {
      courseLines.push("", "Clinical course from ward rounds:");
      rounds.slice(-6).forEach((r) => {
        const d = new Date(r.round_at).toLocaleDateString("en-GB");
        const parts = [r.assessment, r.plan].filter(Boolean).join(" — ");
        if (parts) courseLines.push(`• ${d}: ${parts}`);
      });
    }

    if (plans.length > 0) {
      const activeGoals = goals.filter((g) => plans.some((p) => p.id === g.care_plan_id));
      const met = activeGoals.filter((g) => g.status === "met" || g.status === "resolved").length;
      courseLines.push("", `Nursing care plans: ${plans.length} plan(s), ${met}/${activeGoals.length} goals resolved.`);
      plans.forEach((p) => courseLines.push(`• ${p.title}${p.problem ? ` (${p.problem})` : ""}`));
    }

    const givenIds = new Set(mar.filter((m) => m.status === "given").map((m) => m.medication_order_id));
    const activeMeds = meds.filter((m) => m.status === "active" && !m.stop_at);
    const medLines = activeMeds.map((m) => {
      const timesGiven = mar.filter((x) => x.medication_order_id === m.id && x.status === "given").length;
      return `• ${m.medication} ${m.dose ?? ""} ${m.route ?? ""} ${m.frequency ?? ""}${m.indication ? ` — for ${m.indication}` : ""} (${timesGiven} doses administered)`;
    }).join("\n");

    const reconciled = `Discharge medications (reconciled from active inpatient orders):\n${medLines || "None."}\n\nAdministered ${givenIds.size} distinct medications during admission.`;

    setSummary({
      diagnosis: primary,
      course: courseLines.join("\n"),
      medications: reconciled,
      follow_up: "Review in outpatient clinic in 2 weeks. Return earlier if worsening symptoms.",
    });
    toast.success("Draft generated from clinical records");
  }

  const setExpectedDate = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("admissions" as never).update({ expected_discharge_date: expected || null } as never).eq("id", sel.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Updated"); qc.invalidateQueries({ queryKey: ["haims-active-admissions"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const patientInvoices = invoices.data ?? [];
  const outstanding = patientInvoices.filter((i) => !["paid", "void"].includes(i.status));
  const finalBill = aggregateFinalBill({
    admittedAt: sel.admitted_at, bedDailyRateCents: Math.round((Number(bedRate) || 0) * 100), unbilled: [],
    invoices: patientInvoices,
  });
  const bedLine = finalBill.lines[0];
  const ttoMeds = (clinicalData.data?.meds ?? []).filter((m) => m.status === "active" && !m.stop_at);
  const bedAlreadyBilled = patientInvoices.some((i) => i.status !== "void" && i.notes?.startsWith("Inpatient final bill"));
  const balanceCents = bedAlreadyBilled ? finalBill.priorBilled - finalBill.paid : finalBill.balance;

  const triggerBilling = useMutation({
    mutationFn: async () => {
      if (bedAlreadyBilled) throw new Error("Final bill already posted for this admission");
      if (!bedLine) throw new Error("No bed charge to post");
      const { data, error } = await supabase.from("invoices" as never).insert({
        patient_id: sel.patient_id, visit_id: null,
        total_cents: bedLine.amount_cents, paid_cents: 0, status: "issued",
        notes: `Inpatient final bill — ${finalBill.days} day(s) inpatient stay`,
        created_by: user?.id,
      } as never).select("id").single();
      if (error) throw error;
      const id = (data as { id: string }).id;
      await supabase.from("invoice_items" as never).insert({ invoice_id: id, kind: "bed", description: bedLine.description, qty: bedLine.qty, unit_price_cents: bedLine.unit_price_cents, amount_cents: bedLine.amount_cents } as never);
      return id;
    },
    onSuccess: (id) => { toast.success(`Final bill #${id.slice(0, 8)} posted`); qc.invalidateQueries({ queryKey: ["disc-invoices"] }); qc.invalidateQueries({ queryKey: ["invoices"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  function printPack() {
    exportTakeHomePDF({
      patient_name: sel.patient_name ?? "Patient", mrn: null, admitted_at: sel.admitted_at, discharged_at: new Date().toISOString(),
      diagnosis: summary.diagnosis,
      medicines: ttoMeds.map((m) => ({ name: `${m.medication} ${m.dose ?? ""}`.trim(), how: [m.route, m.frequency, m.indication ? `for ${m.indication}` : ""].filter(Boolean).join(", ") || "As directed" })),
      diet: pack.diet, red_flags: pack.red_flags.split("\n").map((l) => l.trim()).filter(Boolean),
      follow_up: summary.follow_up || "As advised by your doctor.", sick_off_days: Math.max(0, Math.floor(Number(pack.sick_off_days) || 0)),
    });
  }

  const triggerInsurance = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from("preauth_requests" as never).insert({
        patient_id: sel.patient_id,
        procedure_name: `Inpatient discharge clearance — ${sel.primary_diagnosis ?? "admission"}`,
        clinical_justification: `Inpatient admission from ${new Date(sel.admitted_at).toLocaleDateString("en-GB")}. Awaiting insurer sign-off for discharge.`,
        status: "pending",
        requested_by: user?.id,
      } as never).select("id").single();
      if (error) throw error;
      return (data as { id: string }).id;
    },
    onSuccess: (id) => toast.success(`Insurance clearance request #${id.slice(0, 8)} submitted`),
    onError: (e: Error) => toast.error(e.message),
  });

  const discharge = useMutation({
    mutationFn: async () => {
      if (!summary.diagnosis.trim() || !summary.course.trim()) throw new Error("Enter the diagnosis and hospital course before discharging.");
      const { error: sErr } = await supabase.from("discharge_summaries" as never).insert({
        visit_id: null, patient_id: sel.patient_id, admission_id: sel.id,
        diagnosis: summary.diagnosis, hospital_course: summary.course,
        discharge_medications: summary.medications, follow_up: summary.follow_up,
        summary: summary.course, treatment_plan: summary.medications,
        discharged_by: user?.id, discharged_at: new Date().toISOString(),
        clearance_status: "cleared",
        source_data: { ...clinicalData.data, clearance, tto_dispensed: ttoDone, sponsor_claim_signed: sponsorSigned, final_bill: finalBill } as never,
      } as never);
      if (sErr) throw sErr;
      const { error } = await supabase.from("admissions" as never)
        .update({ status: "discharged", discharged_at: new Date().toISOString(), discharged_by: user?.id } as never)
        .eq("id", sel.id);
      if (error) throw error;
      // Release the bed so the ward can use it again; a failure here must not undo the discharge.
      if (sel.bed_id) {
        const { error: bedErr } = await supabase.from("beds" as never).update({ status: "free" } as never).eq("id", sel.bed_id);
        if (bedErr) toast.warning(`Patient discharged, but the bed could not be freed automatically: ${bedErr.message}`);
      }
      await closeDoctorQueueForAdmission(sel.id, user?.id);
    },
    onSuccess: () => {
      window.localStorage.removeItem(clearanceKey(sel.id));
      printPack();
      toast.success("Discharged; bed released. Take-home pack downloaded.");
      qc.invalidateQueries({ queryKey: ["haims-active-admissions"] });
      qc.invalidateQueries({ queryKey: ["visit-admission"] });
      qc.invalidateQueries({ queryKey: ["beds"] });
      onDischarged?.();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <CardTitle className="text-base">{sel.patient_name} · inpatient discharge</CardTitle>
        <Button size="sm" variant="secondary" onClick={generate} disabled={!clinicalData.data}>
          <Sparkles className="mr-1 h-4 w-4" /> Compile from ward rounds &amp; medication chart
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="grid gap-2 md:grid-cols-2">
          <div>
            <Label>Expected discharge</Label>
            <div className="flex gap-2">
              <Input type="date" value={expected} onChange={(e) => setExpected(e.target.value)} />
              <Button variant="outline" onClick={() => setExpectedDate.mutate()}>Save</Button>
            </div>
          </div>
          <div>
            <Label>Source data available</Label>
            <div className="mt-1 flex flex-wrap gap-1 text-xs">
              <Badge variant="outline">{clinicalData.data?.rounds.length ?? 0} rounds</Badge>
              <Badge variant="outline">{clinicalData.data?.plans.length ?? 0} care plans</Badge>
              <Badge variant="outline">{clinicalData.data?.meds.length ?? 0} meds</Badge>
              <Badge variant="outline">{clinicalData.data?.mar.length ?? 0} MAR entries</Badge>
            </div>
          </div>
        </div>

        <div className="space-y-3 rounded-md border p-3">
          <div className="flex items-center gap-2 font-medium"><Receipt className="h-4 w-4" /> Final bill</div>
          <div className="flex flex-wrap items-end gap-2">
            <div><Label>Bed rate per day (KES)</Label><Input className="w-32" inputMode="decimal" value={bedRate} onChange={(e) => setBedRate(e.target.value)} disabled={bedAlreadyBilled} /></div>
            <Button size="sm" variant="outline" onClick={() => triggerBilling.mutate()} disabled={triggerBilling.isPending || bedAlreadyBilled}>
              {bedAlreadyBilled ? "Final bill posted" : "Post final bill"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => triggerInsurance.mutate()} disabled={triggerInsurance.isPending}>
              <ShieldCheck className="mr-1 h-3.5 w-3.5" /> Request insurer clearance
            </Button>
          </div>
          <div className="grid gap-1 text-xs">
            {!bedAlreadyBilled && bedLine && <div className="flex justify-between"><span>{bedLine.description}</span><span>{formatKes(bedLine.amount_cents)}</span></div>}
            <div className="flex justify-between"><span>Already billed (pharmacy, lab, procedures, earlier invoices)</span><span>{formatKes(finalBill.priorBilled)}</span></div>
            <div className="flex justify-between"><span>Paid</span><span>{formatKes(finalBill.paid)}</span></div>
            <div className="flex justify-between border-t pt-1 font-semibold"><span>Balance</span><span>{formatKes(balanceCents)}</span></div>
          </div>
          {outstanding.length > 0 && (
            <div className="space-y-1">
              {outstanding.map((i) => (
                <div key={i.id} className="rounded bg-muted px-2 py-1 text-xs">
                  Invoice #{i.id.slice(0, 8)} — <Badge variant="outline" className="capitalize">{i.status}</Badge> · {formatKes(i.total_cents - i.paid_cents)} outstanding
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2 rounded-md border p-3">
          <div className="flex items-center gap-2 font-medium"><FileText className="h-4 w-4" /> Take-home care instructions</div>
          <div><Label>Food and drink advice</Label><Textarea rows={2} value={pack.diet} onChange={(e) => setPack((p) => ({ ...p, diet: e.target.value }))} /></div>
          <div><Label>Return immediately if (one per line)</Label><Textarea rows={4} value={pack.red_flags} onChange={(e) => setPack((p) => ({ ...p, red_flags: e.target.value }))} /></div>
          <div className="flex items-end gap-2">
            <div><Label>Sick-off days after discharge</Label><Input className="w-24" inputMode="numeric" value={pack.sick_off_days} onChange={(e) => setPack((p) => ({ ...p, sick_off_days: e.target.value }))} /></div>
            <Button size="sm" variant="secondary" onClick={printPack}>Preview take-home pack</Button>
          </div>
        </div>

        <div className="border-t pt-3">
          <div className="mb-2 flex items-center gap-2 font-medium"><FileText className="h-4 w-4" /> Discharge summary</div>
          <div className="grid gap-2">
            <div><Label>Diagnosis</Label><Input value={summary.diagnosis} onChange={(e) => { setDxEdited(true); setSummary((s) => ({ ...s, diagnosis: e.target.value })); }} /></div>
            <div><Label>Hospital course</Label><Textarea rows={6} value={summary.course} onChange={(e) => setSummary((s) => ({ ...s, course: e.target.value }))} /></div>
            <div><Label>Discharge prescriptions (reconciled)</Label><Textarea rows={5} value={summary.medications} onChange={(e) => setSummary((s) => ({ ...s, medications: e.target.value }))} /></div>
            <div><Label>Follow-up</Label><Textarea rows={2} value={summary.follow_up} onChange={(e) => setSummary((s) => ({ ...s, follow_up: e.target.value }))} /></div>
          </div>
        </div>

        <Button className="w-full" disabled={discharge.isPending} onClick={() => discharge.mutate()}>
          <LogOut className="mr-2 h-4 w-4" />Complete discharge &amp; release bed
        </Button>
      </CardContent>
    </Card>
  );
}
