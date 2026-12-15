/** Share of beds holding a patient, 0-100; null when the branch has no beds. */
export function occupancyPercent(beds: { status: string | null }[]): number | null {
  if (beds.length === 0) return null;
  const occupied = beds.filter((b) => String(b.status ?? "").toLowerCase() === "occupied").length;
  return Math.round((occupied / beds.length) * 100);
}

/** Average length of stay in days over completed admissions; null when there are none. */
export function averageLengthOfStayDays(stays: { admitted_at: string | null; discharged_at: string | null }[]): number | null {
  const days = stays.flatMap((s) => {
    if (!s.admitted_at || !s.discharged_at) return [];
    const ms = new Date(s.discharged_at).getTime() - new Date(s.admitted_at).getTime();
    return Number.isFinite(ms) && ms >= 0 ? [ms / 86_400_000] : [];
  });
  if (days.length === 0) return null;
  return Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10;
}

/** Average hours from request to result; pairs with a missing or earlier end are ignored. */
export function averageTurnaroundHours(pairs: { start: string | null; end: string | null }[]): number | null {
  const hours = pairs.flatMap((p) => {
    if (!p.start || !p.end) return [];
    const ms = new Date(p.end).getTime() - new Date(p.start).getTime();
    return Number.isFinite(ms) && ms >= 0 ? [ms / 3_600_000] : [];
  });
  if (hours.length === 0) return null;
  return Math.round((hours.reduce((a, b) => a + b, 0) / hours.length) * 10) / 10;
}
