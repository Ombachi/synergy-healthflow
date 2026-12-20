import { useQuery } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

interface SummaryRow {
  diagnosis?: string | null;
  hospital_course?: string | null;
  summary?: string | null;
  discharge_medications?: string | null;
  treatment_plan?: string | null;
  follow_up?: string | null;
}

interface DischargedAdmission {
  id: string;
  admitted_at: string;
  discharged_at: string | null;
  admission_reason: string | null;
  primary_diagnosis: string | null;
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—");

function Section({ title, text }: { title: string; text: string | null | undefined }) {
  return (
    <div>
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</div>
      <p className="mt-1 whitespace-pre-wrap text-sm">{text?.trim() ? text : "Not recorded"}</p>
    </div>
  );
}

/** Read-only record of a finished inpatient stay, shown on the visit once the patient has been discharged. */
export function InpatientDischargeCompleted({ admission }: { admission: DischargedAdmission }) {
  const summary = useQuery({
    queryKey: ["inpatient-discharge-summary", admission.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("discharge_summaries" as never).select("*").eq("admission_id", admission.id).limit(1);
      if (error) throw error;
      return ((data as unknown as SummaryRow[] | null) ?? [])[0] ?? null;
    },
  });
  const s = summary.data;

  return (
    <div className="rounded-lg border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-medium"><CheckCircle2 className="h-4 w-4 text-primary" /> Inpatient discharge completed</h2>
        <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Discharged</span>
      </div>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">Admitted</dt><dd>{when(admission.admitted_at)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Discharged</dt><dd>{when(admission.discharged_at)}</dd></div>
        {admission.admission_reason && (
          <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Reason for admission</dt><dd>{admission.admission_reason}</dd></div>
        )}
      </dl>
      <div className="mt-4 space-y-4 border-t pt-4">
        {summary.isPending ? (
          <p className="text-sm text-muted-foreground">Loading discharge summary...</p>
        ) : summary.isError ? (
          <p className="text-sm text-destructive">The discharge summary could not be loaded: {summary.error.message}</p>
        ) : !s ? (
          <>
            <Section title="Diagnosis" text={admission.primary_diagnosis} />
            <p className="text-sm text-muted-foreground">No discharge summary was saved for this admission.</p>
          </>
        ) : (
          <>
            <Section title="Diagnosis" text={s.diagnosis ?? admission.primary_diagnosis} />
            <Section title="Hospital course" text={s.hospital_course ?? s.summary} />
            <Section title="Discharge medications" text={s.discharge_medications ?? s.treatment_plan} />
            <Section title="Follow-up" text={s.follow_up} />
          </>
        )}
      </div>
    </div>
  );
}
