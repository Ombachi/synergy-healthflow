import { supabase } from "@/integrations/supabase/client";
import { requireFacilityId, encounterFacilityFilter, admissionFacilityFilter, facilityOrLegacyFilter } from "@/lib/facility-filter";
export { requireFacilityId, facilityOrLegacyFilter } from "@/lib/facility-filter";

/**
 * Encounter ownership wins; patient ownership is used only for encounter-less orders.
 * Records (or their owning visit/patient) without a facility are legacy imports and stay visible.
 */
export function operationalScope(table: string, facilityId: string, columns = "*") {
  const id = requireFacilityId(facilityId);
  const legacy = facilityOrLegacyFilter(id);
  if (table === "prescriptions") {
    return supabase.from(table as never).select(`${columns},scope_visit:visits(facility_id)`)
      .or(legacy, { referencedTable: "scope_visit" })
      .or("visit_id.is.null,scope_visit.not.is.null");
  }
  if (table === "admissions") {
    return supabase.from(table as never).select(`${columns},scope_patient:patients(facility_id)`)
      .or(legacy, { referencedTable: "scope_patient" })
      .or(admissionFacilityFilter(id));
  }
  if (["lab_orders", "imaging_orders", "invoices"].includes(table)) {
    return supabase.from(table as never).select(`${columns},scope_visit:visits(facility_id),scope_patient:patients(facility_id)`)
      .or(legacy, { referencedTable: "scope_visit" })
      .or(legacy, { referencedTable: "scope_patient" })
      .or(encounterFacilityFilter());
  }
  if (["admission_requests", "refill_requests"].includes(table)) {
    return supabase.from(table as never).select(`${columns},scope_patient:patients!inner(facility_id)`)
      .or(legacy, { referencedTable: "scope_patient" });
  }
  return supabase.from(table as never).select(columns).or(legacy);
}
