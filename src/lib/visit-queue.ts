import { supabase } from "@/integrations/supabase/client";

/** Marks any waiting doctor-queue entries for a finished visit as served so it leaves the doctor dashboard. */
export async function closeDoctorQueue(visitId: string, userId: string | undefined) {
  const { error } = await supabase.from("visit_queue" as never)
    .update({ served_at: new Date().toISOString(), ...(userId ? { served_by: userId } : {}) } as never)
    .eq("visit_id", visitId).eq("queue_type", "doctor").is("served_at", null);
  return error;
}

/** Same as closeDoctorQueue, resolving the encounter linked to an admission first. */
export async function closeDoctorQueueForAdmission(admissionId: string, userId: string | undefined) {
  const { data } = await supabase.from("admissions" as never).select("visit_id").eq("id", admissionId).maybeSingle();
  const visitId = (data as { visit_id: string | null } | null)?.visit_id;
  return visitId ? closeDoctorQueue(visitId, userId) : null;
}
