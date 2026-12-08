import { useFacility } from "@/components/facility-context";
import { operationalScope } from "@/lib/facility-scope";
import { useQuery } from "@tanstack/react-query";
import { isActiveAdmission } from "@/lib/facility-filter";
import { isInpatientRow, type InpatientSets } from "@/lib/encounter-type";

/**
 * Encounter-type map: tells which orders are inpatient vs outpatient. An order is
 * inpatient when its visit belongs to an active admission or its patient is
 * currently admitted, so admissions saved without a visit still count.
 *
 * Used to power Outpatient | Inpatient | All tabs on Lab, Pharmacy, Radiology,
 * and Nurse queues before the encounter_id/encounter_type migration lands.
 */
export type EncounterType = "outpatient" | "inpatient";

export function useEncounterMap() {
  const { activeFacility } = useFacility();
  return useQuery({
    queryKey: ["encounter-map", activeFacility.id],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await operationalScope("admissions", activeFacility.id, "visit_id, patient_id, discharged_at, status")
        .is("discharged_at", null);
      if (error) throw error;
      const inpatient = new Set<string>();
      const admitted = new Set<string>();
      ((data as unknown as { visit_id: string | null; patient_id: string | null; status: string | null; discharged_at: string | null }[]) ?? []).filter(isActiveAdmission).forEach((row) => {
        if (row.visit_id) inpatient.add(row.visit_id);
        if (row.patient_id) admitted.add(row.patient_id);
      });
      return {
        inpatientVisitIds: inpatient,
        inpatientPatientIds: admitted,
        typeOf(visitId: string | null | undefined, patientId?: string | null): EncounterType {
          return isInpatientRow({ visit_id: visitId ?? null, patient_id: patientId ?? null }, { inpatientVisitIds: inpatient, inpatientPatientIds: admitted }) ? "inpatient" : "outpatient";
        },
      };
    },
  });
}

export type EncounterFilter = "all" | EncounterType;

/**
 * UI helper: renders a small tri-tab filter with counts.
 * Kept dumb — parent owns the state.
 */
export function encounterCounts<T extends { visit_id: string | null; patient_id?: string | null }>(
  rows: T[],
  sets: InpatientSets | undefined,
) {
  const inp = rows.filter((r) => isInpatientRow(r, sets)).length;
  return { all: rows.length, inpatient: inp, outpatient: rows.length - inp };
}
