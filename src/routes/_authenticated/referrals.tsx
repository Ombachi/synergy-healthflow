import { createFileRoute } from "@tanstack/react-router";
import { Pager, usePager } from "@/components/pager";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText, Send, Share2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { RoleGate } from "@/components/role-gate";
import { generateReferralLetter } from "@/lib/referral-pdf";
import { useFacility } from "@/components/facility-context";
import { buildReferralAutofill } from "@/lib/referral-autofill";

export const Route = createFileRoute("/_authenticated/referrals")({
  // Opened from a visit, the page arrives with that patient and visit already chosen.
  validateSearch: (search: Record<string, unknown>): { patient?: string; visit?: string } => {
    const patient = search["patient"]; const visit = search["visit"];
    return {
      ...(typeof patient === "string" && patient ? { patient: patient.slice(0, 40) } : {}),
      ...(typeof visit === "string" && visit ? { visit: visit.slice(0, 40) } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Referrals & consults — Litu Vault" },
      { name: "description", content: "Raise consult requests, track responses and print referral letters." },
      { property: "og:title", content: "Referrals & consults — Litu Vault" },
      { property: "og:description", content: "Raise consult requests, track responses and print referral letters." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <RoleGate path="/referrals"><ReferralsPage /></RoleGate>,
});

interface Referral {
  id: string; patient_id: string; visit_id: string | null;
  referred_by: string; referred_to: string | null;
  specialty: string; external_facility: string | null; urgency: string;
  reason: string; clinical_summary: string | null; investigations: string | null;
  current_medications: string | null; status: string; response: string | null;
  responded_at: string | null; created_at: string;
}
interface Patient { id: string; full_name: string; medical_record_number: string | null; date_of_birth: string | null; gender: string | null }
interface StaffUser { id: string; full_name: string; role: string }

const SPECIALTIES = [
  "General Surgery", "Internal Medicine", "Paediatrics", "Obstetrics & Gynaecology",
  "Orthopaedics", "Cardiology", "Neurology", "Nephrology", "Oncology", "ENT",
  "Ophthalmology", "Dermatology", "Psychiatry", "Urology", "Physiotherapy",
  "Nutrition & Dietetics", "Radiology", "Pathology", "Dental",
];

const dmy = (iso: string) => new Date(iso).toLocaleDateString("en-GB");

function age(dob: string | null): string | null {
  if (!dob) return null;
  const d = new Date(dob);
  const years = Math.floor((Date.now() - d.getTime()) / (365.25 * 24 * 3600 * 1000));
  return `${years} yrs`;
}

/** Clinician roles that can receive an internal consult request. */
const CLINICIAN_ROLES = [
  "doctor", "consultant", "specialist", "surgeon", "radiologist",
  "physiotherapist", "nutritionist", "pharmacist", "dentist", "admin",
];

function ReferralsPage() {
  const qc = useQueryClient();
  const { user, profile, hasRole } = useAuth();
  // Nurses may only refer patients under their own care and never see the whole register.
  const nurseScoped = hasRole("nurse") && !hasRole("doctor") && !hasRole("admin");
  const { activeFacility } = useFacility();
  const from = Route.useSearch();
  const [search, setSearch] = useState("");
  const [filling, setFilling] = useState(false);
  const [form, setForm] = useState({
    patient_id: from.patient ?? "", specialty: SPECIALTIES[0], referred_to: "", external_facility: "",
    urgency: "routine", reason: "", clinical_summary: "", investigations: "", current_medications: "",
  });

  const patients = useQuery({
    queryKey: ["ref-patients"],
    queryFn: async () => {
      // patient_directory() excludes staff members who also hold a patient record.
      const { data, error } = await supabase.rpc("patient_directory" as never);
      if (error) throw error;
      return (data as unknown as Patient[]) ?? [];
    },
  });

  /** Patient ids on visits currently assigned to this nurse. */
  const myVisitPatients = useQuery({
    queryKey: ["ref-nurse-visits", user?.id],
    enabled: nurseScoped && !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("visits" as never)
        .select("patient_id").eq("assigned_nurse_id", user!.id);
      if (error) throw error;
      return new Set(((data as unknown as { patient_id: string }[]) ?? []).map((v) => v.patient_id));
    },
  });

  const staff = useQuery({
    queryKey: ["ref-staff"],
    queryFn: async () => {
      const { data } = await supabase.rpc("list_messageable_users" as never);
      return (data as unknown as StaffUser[]) ?? [];
    },
  });

  const referrals = useQuery({
    queryKey: ["referrals"],
    queryFn: async () => {
      const { data, error } = await supabase.from("referrals" as never)
        .select("*").order("created_at", { ascending: false }).limit(300);
      if (error) throw error;
      return (data as unknown as Referral[]) ?? [];
    },
  });

  const referralTargets = useMemo(
    () => (staff.data ?? []).filter((s) => CLINICIAN_ROLES.includes(s.role)),
    [staff.data],
  );

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    let base = patients.data ?? [];
    if (nurseScoped) {
      const allowed = myVisitPatients.data;
      base = allowed ? base.filter((p) => allowed.has(p.id)) : [];
    }
    if (!q) return base.slice(0, 25);
    return base.filter((p) =>
      p.full_name.toLowerCase().includes(q) || String(p.medical_record_number ?? "").toLowerCase().includes(q),
    ).slice(0, 25);
  }, [patients.data, search, nurseScoped, myVisitPatients.data]);


  const patientById = (id: string) => patients.data?.find((p) => p.id === id);
  const staffName = (id: string | null) => (id ? staff.data?.find((s) => s.id === id)?.full_name ?? "—" : null);

  // The visit this referral was opened from, kept only while its own patient stays selected.
  const fromVisitId = from.visit && from.patient === form.patient_id ? from.visit : null;

  /** Drafts the summary, investigations and medicines from the patient's records in this branch. */
  async function autoFill() {
    const patientId = form.patient_id;
    if (!patientId) { toast.error("Select a patient first"); return; }
    setFilling(true);
    try {
      const visitRes = await supabase.from("visits" as never)
        .select("id, facility_id, chief_complaint, reason, notes, opened_at")
        .eq("patient_id", patientId).order("opened_at", { ascending: false }).limit(50);
      if (visitRes.error) throw visitRes.error;
      type V = { id: string; facility_id: string | null; chief_complaint: string | null; reason: string | null; notes: string | null };
      const allVisits = (visitRes.data as unknown as V[]) ?? [];
      const elsewhere = new Set(allVisits.filter((v) => v.facility_id && v.facility_id !== activeFacility.id).map((v) => v.id));
      const visits = allVisits.filter((v) => !elsewhere.has(v.id));
      // The visit the doctor came from leads; otherwise the most recent one.
      const lead = visits.find((v) => v.id === fromVisitId) ?? visits[0];
      const recentIds = [...(lead ? [lead.id] : []), ...visits.filter((v) => v.id !== lead?.id).slice(0, 9).map((v) => v.id)];

      const [dxRes, rxRes, orderRes] = await Promise.all([
        recentIds.length ? supabase.from("visit_diagnoses" as never).select("visit_id, diagnosis, icd_code, is_primary").in("visit_id", recentIds as never) : Promise.resolve({ data: [], error: null }),
        recentIds.length ? supabase.from("prescriptions" as never).select("visit_id, medication, dose, frequency, duration, created_at").in("visit_id", recentIds as never).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
        supabase.from("lab_orders" as never).select("id, test_id, visit_id, created_at").eq("patient_id", patientId).order("created_at", { ascending: false }).limit(40),
      ]);
      if (dxRes.error) throw dxRes.error;
      if (rxRes.error) throw rxRes.error;
      if (orderRes.error) throw orderRes.error;
      type Dx = { visit_id: string; diagnosis: string; icd_code: string | null; is_primary: boolean };
      type Rx = { visit_id: string; medication: string; dose: string | null; frequency: string | null; duration: string | null };
      type Order = { id: string; test_id: string; visit_id: string | null; created_at: string };
      const dx = (dxRes.data as unknown as Dx[]) ?? [];
      const rx = (rxRes.data as unknown as Rx[]) ?? [];
      const orders = ((orderRes.data as unknown as Order[]) ?? []).filter((o) => !o.visit_id || !elsewhere.has(o.visit_id));
      // Diagnoses and medicines come from the latest visit that recorded any.
      const dxVisit = recentIds.find((id) => dx.some((d) => d.visit_id === id));
      const rxVisit = recentIds.find((id) => rx.some((r) => r.visit_id === id));

      let labs: { name: string; value: string | null; units: string | null; flag: string | null; date: string | null }[] = [];
      if (orders.length) {
        const [resultRes, testRes] = await Promise.all([
          supabase.from("lab_results" as never).select("order_id, result_value, units, abnormal_flag, performed_at").in("order_id", orders.map((o) => o.id) as never),
          supabase.from("lab_tests_catalog" as never).select("id, name").in("id", Array.from(new Set(orders.map((o) => o.test_id))) as never),
        ]);
        if (resultRes.error) throw resultRes.error;
        type Res = { order_id: string; result_value: string | null; units: string | null; abnormal_flag: string | null; performed_at: string | null };
        const results = (resultRes.data as unknown as Res[]) ?? [];
        const names = new Map((((testRes.data as unknown as { id: string; name: string }[]) ?? [])).map((t) => [t.id, t.name]));
        labs = orders.flatMap((o) => results.filter((r) => r.order_id === o.id).map((r) => ({
          name: names.get(o.test_id) ?? "Laboratory test", value: r.result_value, units: r.units, flag: r.abnormal_flag, date: r.performed_at ?? o.created_at,
        }))).slice(0, 15);
      }

      const draft = buildReferralAutofill({
        complaint: lead?.chief_complaint ?? lead?.reason ?? null, notes: lead?.notes ?? null,
        diagnoses: dx.filter((d) => d.visit_id === dxVisit), labs, prescriptions: rx.filter((r) => r.visit_id === rxVisit),
      });
      if (!draft.clinical_summary && !draft.investigations && !draft.current_medications) { toast.info("No visit notes, results or prescriptions on file for this patient yet."); return; }
      // Only boxes with something on file are replaced, and only while the same patient is still selected.
      setForm((f) => f.patient_id !== patientId ? f : {
        ...f,
        clinical_summary: draft.clinical_summary || f.clinical_summary,
        investigations: draft.investigations || f.investigations,
        current_medications: draft.current_medications || f.current_medications,
      });
      toast.success("Filled from the patient's records — review before sending");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load the patient's records.");
    } finally { setFilling(false); }
  }

  const create = useMutation({
    mutationFn: async () => {
      if (!form.patient_id) throw new Error("Select a patient");
      if (!form.reason.trim()) throw new Error("A reason for referral is required");
      const { data, error } = await supabase.from("referrals" as never).insert({
        patient_id: form.patient_id,
        specialty: form.specialty,
        referred_to: form.referred_to || null,
        external_facility: form.external_facility || null,
        urgency: form.urgency,
        reason: form.reason,
        clinical_summary: form.clinical_summary || null,
        investigations: form.investigations || null,
        current_medications: form.current_medications || null,
        ...(fromVisitId ? { visit_id: fromVisitId } : {}),
        referred_by: user!.id,
      } as never).select("*").single();
      if (error) throw error;
      return data as unknown as Referral;
    },
    onSuccess: (r) => {
      toast.success("Referral sent — referral letter ready to print");
      if (r) void printLetter(r);
      setForm({ ...form, patient_id: "", reason: "", clinical_summary: "", investigations: "", current_medications: "" });
      qc.invalidateQueries({ queryKey: ["referrals"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const respond = useMutation({
    mutationFn: async ({ id, response, status }: { id: string; response: string; status: string }) => {
      const { error } = await supabase.from("referrals" as never).update({
        response, status, responded_by: user!.id, responded_at: new Date().toISOString(),
      } as never).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Response recorded"); qc.invalidateQueries({ queryKey: ["referrals"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  async function printLetter(r: Referral) {
    const p = patientById(r.patient_id);
    const doc = await generateReferralLetter({
      patientName: p?.full_name ?? "Patient",
      mrn: p?.medical_record_number ?? null,
      age: age(p?.date_of_birth ?? null),
      gender: p?.gender ?? null,
      specialty: r.specialty,
      urgency: r.urgency,
      referredToName: staffName(r.referred_to),
      externalFacility: r.external_facility,
      reason: r.reason,
      clinicalSummary: r.clinical_summary,
      investigations: r.investigations,
      currentMedications: r.current_medications,
      referringClinician: profile?.full_name ?? "Attending clinician",
      date: new Date(r.created_at),
    });
    doc.autoPrint();
    const url = doc.output("bloburl");
    const w = window.open(url, "_blank");
    if (!w) doc.save(`referral-${(p?.full_name ?? "patient").replace(/\s+/g, "-").toLowerCase()}.pdf`);
  }

  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  const allPager = usePager(referrals.data ?? [], 20);
  const incoming = (referrals.data ?? []).filter((r) => r.referred_to === user?.id);
  const outgoing = (referrals.data ?? []).filter((r) => r.referred_by === user?.id);

  const card = (r: Referral, mode: "in" | "out") => {
    const p = patientById(r.patient_id);
    return (
      <div key={r.id} className="space-y-2 rounded-lg border bg-card p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-medium">{p?.full_name ?? "Patient"} <span className="text-xs text-muted-foreground">{p?.medical_record_number ?? ""}</span></div>
            <div className="text-xs text-muted-foreground">
              {r.specialty} · {staffName(r.referred_to) ?? r.external_facility ?? "Unassigned"} · {dmy(r.created_at)}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`rounded px-2 py-0.5 text-xs capitalize ${
              r.urgency === "emergency" ? "bg-destructive/10 text-destructive"
                : r.urgency === "urgent" ? "bg-amber-500/10 text-amber-700" : "bg-muted"
            }`}>{r.urgency}</span>
            <span className={`rounded px-2 py-0.5 text-xs capitalize ${
              r.status === "accepted" ? "bg-green-500/10 text-green-700"
                : r.status === "declined" ? "bg-destructive/10 text-destructive"
                : r.status === "completed" ? "bg-blue-500/10 text-blue-700" : "bg-muted"
            }`}>{r.status}</span>
            <Button size="sm" variant="outline" onClick={() => printLetter(r)}>
              <FileText className="h-3.5 w-3.5" /> Letter
            </Button>
          </div>
        </div>
        <div className="text-xs"><span className="font-medium">Reason: </span>{r.reason}</div>
        {r.clinical_summary && <div className="text-xs text-muted-foreground">{r.clinical_summary}</div>}
        {r.response && (
          <div className="rounded border bg-muted/30 p-2 text-xs">
            <span className="font-medium">Consultant response: </span>{r.response}
            {r.responded_at && <span className="text-muted-foreground"> · {dmy(r.responded_at)}</span>}
          </div>
        )}
        {mode === "in" && r.status === "pending" && (
          <div className="space-y-2">
            <Textarea rows={2} placeholder="Your opinion and recommendations…"
              value={replyDraft[r.id] ?? ""}
              onChange={(e) => setReplyDraft({ ...replyDraft, [r.id]: e.target.value })} />
            <div className="flex gap-2">
              <Button size="sm" onClick={() => respond.mutate({ id: r.id, response: replyDraft[r.id] ?? "", status: "accepted" })}>
                Accept & reply
              </Button>
              <Button size="sm" variant="outline"
                onClick={() => respond.mutate({ id: r.id, response: replyDraft[r.id] ?? "", status: "completed" })}>
                Mark reviewed
              </Button>
              <Button size="sm" variant="ghost"
                onClick={() => respond.mutate({ id: r.id, response: replyDraft[r.id] ?? "", status: "declined" })}>
                Decline
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <Share2 className="h-6 w-6 text-primary" /> Referrals & consult requests
        </h1>
      </div>

      <Tabs defaultValue="new">
        <TabsList>
          <TabsTrigger value="new">New referral</TabsTrigger>
          <TabsTrigger value="incoming">Incoming ({incoming.length})</TabsTrigger>
          <TabsTrigger value="outgoing">Sent ({outgoing.length})</TabsTrigger>
          {!nurseScoped && <TabsTrigger value="all">All ({referrals.data?.length ?? 0})</TabsTrigger>}
        </TabsList>

        <TabsContent value="new" className="mt-4">
          <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
            <div className="space-y-2 rounded-lg border bg-card p-4">
              <Label>Patient</Label>
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or MRN…" />
              <div className="max-h-64 divide-y overflow-auto rounded border">
                {filteredPatients.map((p) => (
                  <button key={p.id} onClick={() => setForm({ ...form, patient_id: p.id })}
                    className={`block w-full px-2 py-1.5 text-left text-sm hover:bg-muted ${form.patient_id === p.id ? "bg-primary/10" : ""}`}>
                    <div className="font-medium">{p.full_name}</div>
                    <div className="text-xs text-muted-foreground">{p.medical_record_number ?? "—"}</div>
                  </button>
                ))}
                {filteredPatients.length === 0 && <div className="p-2 text-xs text-muted-foreground">No matches.</div>}
              </div>
            </div>

            <div className="space-y-3 rounded-lg border bg-card p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Specialty</Label>
                  <select value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                    className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm">
                    {SPECIALTIES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <Label>Urgency</Label>
                  <select value={form.urgency} onChange={(e) => setForm({ ...form, urgency: e.target.value })}
                    className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm">
                    <option value="routine">Routine</option>
                    <option value="urgent">Urgent</option>
                    <option value="emergency">Emergency</option>
                  </select>
                </div>
                <div>
                  <Label>Refer to (internal)</Label>
                  <select value={form.referred_to} onChange={(e) => setForm({ ...form, referred_to: e.target.value })}
                    className="mt-1 w-full rounded border bg-background px-2 py-1.5 text-sm">
                    <option value="">— external / unassigned —</option>
                    {referralTargets.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.role})</option>)}
                  </select>
                </div>
                <div>
                  <Label>External facility</Label>
                  <Input value={form.external_facility} onChange={(e) => setForm({ ...form, external_facility: e.target.value })}
                    placeholder="e.g. Kenyatta National Hospital" />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed p-2">
                <Button type="button" variant="outline" size="sm" disabled={!form.patient_id || filling} onClick={() => void autoFill()}>
                  <Sparkles className="h-4 w-4" /> {filling ? "Loading records…" : "Auto-fill from recent visit & lab assays"}
                </Button>
                <span className="text-xs text-muted-foreground">{form.patient_id ? `For ${patientById(form.patient_id)?.full_name ?? "the selected patient"}. You can edit everything before sending.` : "Select a patient to use this."}</span>
              </div>
              <div><Label>Reason for referral</Label><Textarea rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></div>
              <div><Label>Clinical summary</Label><Textarea rows={4} value={form.clinical_summary} onChange={(e) => setForm({ ...form, clinical_summary: e.target.value })} /></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><Label>Investigations to date</Label><Textarea rows={3} value={form.investigations} onChange={(e) => setForm({ ...form, investigations: e.target.value })} /></div>
                <div><Label>Current medications</Label><Textarea rows={3} value={form.current_medications} onChange={(e) => setForm({ ...form, current_medications: e.target.value })} /></div>
              </div>
              <Button onClick={() => create.mutate()} disabled={create.isPending}>
                <Send className="h-4 w-4" /> Send referral
              </Button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="incoming" className="mt-4 space-y-3">
          {incoming.length === 0 && <div className="rounded border p-4 text-sm text-muted-foreground">No consult requests addressed to you.</div>}
          {incoming.map((r) => card(r, "in"))}
        </TabsContent>
        <TabsContent value="outgoing" className="mt-4 space-y-3">
          {outgoing.length === 0 && <div className="rounded border p-4 text-sm text-muted-foreground">You have not sent any referrals yet.</div>}
          {outgoing.map((r) => card(r, "out"))}
        </TabsContent>
        {!nurseScoped && (
          <TabsContent value="all" className="mt-4 space-y-3">
            {allPager.slice.map((r) => card(r, "out"))}
            <Pager {...allPager} label="referrals" />
          </TabsContent>
        )}

      </Tabs>
    </div>
  );
}
