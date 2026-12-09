import { supabase } from "@/integrations/supabase/client";
import {
  requireFacilityId, facilityOrLegacyFilter, rowInFacility, isMissingFacilityColumn, chunkIds,
  type OwnerLookup, type ScopedRow,
} from "@/lib/facility-filter";
export { requireFacilityId, facilityOrLegacyFilter } from "@/lib/facility-filter";
import { NEW_ORDER_STATUS } from "@/lib/worklist-rules";

/** Which parent records decide the branch of a row that carries no branch of its own. */
const OWNERS: Record<string, { visit: boolean; patient: boolean }> = {
  prescriptions: { visit: true, patient: false },
  lab_orders: { visit: true, patient: true },
  imaging_orders: { visit: true, patient: true },
  invoices: { visit: true, patient: true },
  admissions: { visit: false, patient: true },
  admission_requests: { visit: false, patient: true },
  refill_requests: { visit: false, patient: true },
};

/** Loads rows whose `column` is one of `ids`, in batches small enough for a request URL. */
export async function fetchInChunks<T>(table: string, column: string, ids: string[], columns = "*"): Promise<T[]> {
  const out: T[] = [];
  for (const part of chunkIds(ids)) {
    const { data, error } = await supabase.from(table as never).select(columns).in(column, part as never);
    if (error) throw error;
    out.push(...((data as unknown as T[]) ?? []));
  }
  return out;
}

async function ownerFacilities(table: "visits" | "patients", ids: string[]): Promise<OwnerLookup> {
  const map = new Map<string, string | null>();
  if (!ids.length) return map;
  try {
    const rows = await fetchInChunks<{ id: string; facility_id: string | null }>(table, "id", ids, "id, facility_id");
    rows.forEach((r) => map.set(r.id, r.facility_id ?? null));
  } catch {
    // An unreadable owner is treated as unknown; the database's own access rules still apply to the row.
  }
  return map;
}

async function keepInFacility(rows: ScopedRow[], facilityId: string, owners: { visit: boolean; patient: boolean }): Promise<ScopedRow[]> {
  const untagged = rows.filter((r) => !r.facility_id);
  const visitIds = owners.visit ? [...new Set(untagged.map((r) => r.visit_id).filter((v): v is string => !!v))] : [];
  const visits = await ownerFacilities("visits", visitIds);
  const patientIds = owners.patient
    ? [...new Set(untagged.filter((r) => !r.visit_id || !visits.has(r.visit_id)).map((r) => r.patient_id).filter((p): p is string => !!p))]
    : [];
  const patients = await ownerFacilities("patients", patientIds);
  return rows.filter((r) => rowInFacility(r, facilityId, visits, patients));
}

interface QueryResult { data: unknown; error: unknown }

/** Keeps the query chainable while narrowing its rows to the branch once it resolves. */
function scoped<T extends object>(builder: T, keep: (rows: ScopedRow[]) => Promise<ScopedRow[]>): T {
  return new Proxy(builder, {
    get(target, prop) {
      if (prop === "then") {
        return (resolve?: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          (target as unknown as PromiseLike<QueryResult>).then(async (res) => {
            if (res.error || res.data == null) return res;
            if (Array.isArray(res.data)) return { ...res, data: await keep(res.data as ScopedRow[]) };
            const kept = await keep([res.data as ScopedRow]);
            return { ...res, data: kept[0] ?? null };
          }).then(resolve, reject);
      }
      const value = Reflect.get(target, prop, target) as unknown;
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        const out = (value as (...a: unknown[]) => unknown).apply(target, args) as unknown;
        const chainable = !!out && typeof out === "object" && typeof (out as { then?: unknown }).then === "function";
        return chainable ? scoped(out as T, keep) : out;
      };
    },
  });
}

function withColumns(columns: string, needed: string[]): string {
  if (columns.trim() === "*") return columns;
  const have = new Set(columns.split(",").map((c) => c.trim()));
  return [columns, ...needed.filter((c) => !have.has(c))].join(", ");
}

/**
 * A record belongs to the branch it is tagged with; untagged records follow their visit, then their patient.
 * Records whose owner has no branch are legacy imports and stay visible.
 * Ownership is resolved with plain lookups after the rows load, so the request itself only uses simple filters.
 */
export function operationalScope(table: string, facilityId: string, columns = "*") {
  const id = requireFacilityId(facilityId);
  const owners = OWNERS[table];
  if (!owners) return supabase.from(table as never).select(columns).or(facilityOrLegacyFilter(id));
  const needed = [
    ...(table === "admissions" ? ["facility_id"] : []),
    ...(owners.visit ? ["visit_id"] : []),
    ...(owners.patient ? ["patient_id"] : []),
  ];
  return scoped(supabase.from(table as never).select(withColumns(columns, needed)), (rows) => keepInFacility(rows, id, owners));
}

/**
 * Saves a new record tagged with its branch. Databases that have no branch column on this table yet
 * still accept the record untagged, so ordering never fails because of the tag.
 */
export async function insertWithFacility(table: string, row: Record<string, unknown>, facilityId: string | null | undefined) {
  let tag: string | null = null;
  try { tag = facilityId ? requireFacilityId(facilityId) : null; } catch { tag = null; }
  if (!tag) return supabase.from(table as never).insert(row as never);
  const first = await supabase.from(table as never).insert({ ...row, facility_id: tag } as never);
  if (first.error && isMissingFacilityColumn(first.error)) return supabase.from(table as never).insert(row as never);
  return first;
}


/**
 * Saves a lab or imaging order with an explicit waiting status, so it never depends on a database default.
 * If this database refuses that status value, the order is saved with the database's own default instead.
 */
export async function insertOrderWithFacility(table: string, row: Record<string, unknown>, facilityId: string | null | undefined) {
  const first = await insertWithFacility(table, { status: NEW_ORDER_STATUS, ...row }, facilityId);
  if (first.error && (first.error as { code?: string }).code === "23514") return insertWithFacility(table, row, facilityId);
  return first;
}
