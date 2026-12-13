/** Amounts are stored as whole cents; people only ever see and type Kenyan Shillings. */

/** "1,500" or "1500.50" typed in KES -> stored cents. Returns null when the text is not a valid, non-negative amount. */
export function kesToCents(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  const text = typeof input === "number" ? String(input) : input.replace(/[,\s]/g, "").replace(/^kes/i, "");
  if (text === "") return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

/** Stored cents -> the plain KES number shown in an input, e.g. 150000 -> "1500". */
export function centsToKesInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return "";
  return String(cents / 100);
}

/** Stored cents -> "KES 1,500.00". */
export function formatKes(cents: number | null | undefined): string {
  const value = (cents ?? 0) / 100;
  return `KES ${value.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
