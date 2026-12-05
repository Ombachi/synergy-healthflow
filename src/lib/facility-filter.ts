export function requireFacilityId(id: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("Select a saved facility before loading records.");
  }
  return id;
}

/** Older admission imports may omit status; a discharge timestamp always closes a stay. */
export function isActiveAdmission(row: { status: string | null; discharged_at: string | null }): boolean {
  return row.discharged_at === null && (row.status === null || row.status === "active" || row.status === "admitted");
}
/** Legacy rows imported before branch scoping have no facility yet; they stay visible until backfilled. */
export function facilityOrLegacyFilter(facilityId: string): string {
  return `facility_id.eq.${requireFacilityId(facilityId)},facility_id.is.null`;
}

export interface ScopedRow { facility_id?: string | null; visit_id?: string | null; patient_id?: string | null }
/** Branch of each owning visit or patient; a null value is an owner that has no branch yet. */
export type OwnerLookup = ReadonlyMap<string, string | null>;

/**
 * A record's own branch wins. Without one it follows its visit, and without a known visit its patient.
 * Records whose owner is unknown or has no branch are legacy and stay visible.
 */
export function rowInFacility(row: ScopedRow, facilityId: string, visits: OwnerLookup, patients: OwnerLookup): boolean {
  if (row.facility_id) return row.facility_id === facilityId;
  let owner: string | null | undefined;
  if (row.visit_id && visits.has(row.visit_id)) owner = visits.get(row.visit_id);
  else if (row.patient_id) owner = patients.get(row.patient_id);
  return owner == null || owner === facilityId;
}

/** True when a save failed only because this table has no branch column yet. */
export function isMissingFacilityColumn(error: { code?: string | null; message?: string | null }): boolean {
  const mentions = String(error.message ?? "").includes("facility_id");
  return mentions && (error.code === "PGRST204" || error.code === "42703");
}

/** Splits a long id list so each lookup stays within request-size limits. */
export function chunkIds(ids: string[], size = 100): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}
