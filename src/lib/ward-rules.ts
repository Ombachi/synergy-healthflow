/** A ward can be deleted only when none of its beds holds a patient. Returns the reason it cannot, or null. */
export function wardDeleteBlocker(beds: { id: string; status: string | null }[], activeAdmissionBedIds: (string | null)[]): string | null {
  const inUse = new Set(activeAdmissionBedIds.filter(Boolean) as string[]);
  const occupied = beds.filter((b) => String(b.status ?? "").toLowerCase() === "occupied" || inUse.has(b.id)).length;
  if (occupied === 0) return null;
  return `${occupied} bed${occupied === 1 ? " is" : "s are"} occupied. Discharge or transfer the patient${occupied === 1 ? "" : "s"} first.`;
}
