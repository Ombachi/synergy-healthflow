// Kenyan identity document checks used at patient registration.
// Browser-safe and pure so the rules can be tested without a database.

export type IdType = "national_id" | "alien_id" | "passport" | "birth_certificate" | "military_id" | "none" | string;

/** Returns a message when the number does not fit the chosen document, otherwise null. */
export function identityProblem(idType: IdType, raw: string | null | undefined): string | null {
  const value = String(raw ?? "").trim();
  if (!value) return null; // the number itself stays optional
  if (idType === "national_id") {
    return /^\d{7,8}$/.test(value) ? null : "A Kenyan National ID number has 7 or 8 digits.";
  }
  if (idType === "alien_id") {
    return /^\d{6,9}$/.test(value) ? null : "An Alien ID number has 6 to 9 digits.";
  }
  if (idType === "none") return "Choose the document type for this number.";
  return null;
}

/** Trims and removes spaces inside digit-only identifiers. */
export function normalizeIdNumber(idType: IdType, raw: string | null | undefined): string | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  return idType === "national_id" || idType === "alien_id" ? value.replace(/[\s-]/g, "") : value;
}
