/** PostgREST category filter shared by departmental stock request pickers. */
export function stockCategoryFilter(categoryHint: string): string {
  const category = categoryHint.trim().toLowerCase();
  if (category === "pharmacy" || category === "pharmaceutical") {
    return "category.ilike.%pharmacy%,category.ilike.%pharmaceutical%";
  }
  return `category.ilike.%${category}%`;
}
/** Categories offered when stock is created or received. Medicines must be "Pharmaceutical" to appear in Pharmacy. */
export const STOCK_CATEGORIES = ["Pharmaceutical", "Medical consumables", "Laboratory reagents", "Radiology supplies", "Linen", "Cleaning", "Stationery", "Equipment", "Other"];

/** True for stock a pharmacist can dispense: a category naming pharmacy or pharmaceutical. */
export function isMedicationCategory(category: string | null | undefined): boolean {
  const c = (category ?? "").toLowerCase();
  return c.includes("pharmacy") || c.includes("pharmaceutical");
}
