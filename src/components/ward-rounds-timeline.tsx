import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ClipboardList, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useSessionDraft } from "@/hooks/use-session-draft";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { postWardRoundCharge } from "@/lib/ward-round-billing";
import { WARD_ROUND_LINE, isBillableWardRound } from "@/lib/ward-round-rules";

interface Round {
  id: string; admission_id: string; round_at: string; round_type: string | null; performed_by: string | null;
  subjective: string | null; objective: string | null; assessment: string | null; plan: string | null;
}
const EMPTY = { round_type: "consultant", subjective: "", objective: "", assessment: "", plan: "" };
const TYPE_LABELS: Record<string, string> = { consultant: "Consultant review", review: "Consultant review", registrar: "Registrar / medical officer", nurse: "Nursing", allied: "Allied health" };
const SOAP = [
  ["subjective", "Subjective — how the patient feels"], ["objective", "Objective — findings today"],
  ["assessment", "Assessment"], ["plan", "Plan"],
] as const;

/** Daily review drafter and round history for one admission; a saved consultant review is charged to the visit's bill once. */
export function WardRoundsTimeline({ admissionId, visitId, canWrite }: { admissionId: string; visitId: string | null; canWrite: boolean }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  // The unsaved review survives tab switches and a reload.
  const [form, setForm, draft] = useSessionDraft(`draft:ward-round:${admissionId}`, EMPTY);

  const rounds = useQuery({
    queryKey: ["ward-rounds", admissionId],
    queryFn: async () => {
      const { data, error } = await supabase.from("ward_rounds" as never).select("*").eq("admission_id", admissionId).order("round_at", { ascending: false });
      if (error) throw error;
      return (data as unknown as Round[]) ?? [];
    },
  });
  const authorIds = Array.from(new Set((rounds.data ?? []).map((r) => r.performed_by).filter((x): x is string => !!x))).sort();
  const authors = useQuery({
    queryKey: ["ward-round-authors", authorIds.join(",")], enabled: authorIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("profiles" as never).select("id, full_name").in("id", authorIds as never);
      return (data as unknown as { id: string; full_name: string | null }[]) ?? [];
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      if (![form.subjective, form.objective, form.assessment, form.plan].some((t) => t.trim())) throw new Error("Write at least one part of the review before saving.");
      const { data, error } = await supabase.from("ward_rounds" as never).insert({
        admission_id: admissionId, performed_by: user?.id, round_type: form.round_type,
        subjective: form.subjective.trim() || null, objective: form.objective.trim() || null,
        assessment: form.assessment.trim() || null, plan: form.plan.trim() || null,
      } as never).select("id").single();
      if (error) throw error;
      if (!isBillableWardRound(form.round_type)) return null;
      return postWardRoundCharge((data as { id: string }).id, visitId);
    },
    onSuccess: (charge) => {
      draft.clear(); setForm(EMPTY);
      void qc.invalidateQueries({ queryKey: ["ward-rounds", admissionId] });
      void qc.invalidateQueries({ queryKey: ["disc-clinical", admissionId] });
      void qc.invalidateQueries({ queryKey: ["invoices"] });
      void qc.invalidateQueries({ queryKey: ["disc-invoices"] });
      if (!charge) toast.success("Review saved");
      else if (charge.status === "posted") toast.success(`Review saved and "${WARD_ROUND_LINE}" added to the bill`);
      else if (charge.status === "already") toast.success("Review saved; it was already on the bill");
      else toast.warning(`Review saved, but the charge was not added to the bill: ${charge.message}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const list = rounds.data ?? [];
  return (
    <>
      {canWrite && (
        <div className="rounded-lg border bg-card p-5">
          <h2 className="flex items-center gap-2 font-medium"><ClipboardList className="h-4 w-4 text-primary" /> Daily review</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div className="md:col-span-2 md:max-w-xs">
              <Label htmlFor="ward-round-type">Review by</Label>
              <select id="ward-round-type" className="mt-1 w-full rounded-md border border-input bg-background p-2 text-sm" value={form.round_type} onChange={(e) => setForm({ ...form, round_type: e.target.value })}>
                <option value="consultant">Consultant review</option>
                <option value="registrar">Registrar / medical officer</option>
              </select>
            </div>
            {SOAP.map(([key, label]) => (
              <div key={key}><Label htmlFor={`ward-round-${key}`}>{label}</Label><Textarea id={`ward-round-${key}`} rows={3} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{isBillableWardRound(form.round_type) ? `Saving adds one "${WARD_ROUND_LINE}" charge to the patient's bill.` : "This review is not charged."}</p>
            <Button onClick={() => save.mutate()} disabled={save.isPending}><Plus className="h-4 w-4" /> {save.isPending ? "Saving…" : "Save review"}</Button>
          </div>
        </div>
      )}
      <div className="rounded-lg border bg-card p-5">
        <h2 className="font-medium">Ward rounds timeline</h2>
        {rounds.isPending ? <p className="mt-3 text-sm text-muted-foreground">Loading reviews…</p>
          : rounds.isError ? <p role="alert" className="mt-3 text-sm text-destructive">Reviews could not be loaded: {rounds.error.message}</p>
          : list.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No reviews recorded for this admission yet.</p>
          : (
            <ol className="mt-3 space-y-3 border-l pl-4">
              {list.map((r) => (
                <li key={r.id} className="relative rounded border p-3 text-sm">
                  <span className="absolute -left-[21px] top-4 h-2.5 w-2.5 rounded-full bg-primary" aria-hidden />
                  <div className="mb-1 flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{TYPE_LABELS[String(r.round_type ?? "consultant")] ?? r.round_type}{r.performed_by && ` · ${authors.data?.find((a) => a.id === r.performed_by)?.full_name ?? "Clinician"}`}</span>
                    <span>{new Date(r.round_at).toLocaleString("en-GB")}</span>
                  </div>
                  {r.subjective && <p className="whitespace-pre-wrap"><b>S:</b> {r.subjective}</p>}
                  {r.objective && <p className="whitespace-pre-wrap"><b>O:</b> {r.objective}</p>}
                  {r.assessment && <p className="whitespace-pre-wrap"><b>A:</b> {r.assessment}</p>}
                  {r.plan && <p className="whitespace-pre-wrap"><b>P:</b> {r.plan}</p>}
                </li>
              ))}
            </ol>
          )}
      </div>
    </>
  );
}
