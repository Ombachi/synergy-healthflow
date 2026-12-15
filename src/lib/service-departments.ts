/** Departments a billable service belongs to; `value` is what the catalogue stores as its category. */
export const SERVICE_DEPARTMENTS = [
  { value: "consultation", label: "Consultation" },
  { value: "lab", label: "Laboratory" },
  { value: "imaging", label: "Radiology" },
  { value: "pharmacy", label: "Pharmacy" },
  { value: "procedure", label: "Nursing & Procedures" },
  { value: "inpatient", label: "Inpatient Wards" },
  { value: "theatre", label: "Theatre" },
] as const;

const ALIASES: Record<string, string> = {
  consult: "consultation", doctor: "consultation", laboratory: "lab", radiology: "imaging",
  nursing: "procedure", procedures: "procedure", ward: "inpatient", wards: "inpatient", bed: "inpatient", surgery: "theatre",
};

/** Maps older category spellings onto a department; unknown categories are kept as they are. */
export function departmentOf(category: string | null | undefined): string {
  const c = String(category ?? "").trim().toLowerCase();
  if (SERVICE_DEPARTMENTS.some((d) => d.value === c)) return c;
  return ALIASES[c] ?? (c || "general");
}

export function departmentLabel(category: string | null | undefined): string {
  const key = departmentOf(category);
  const known = SERVICE_DEPARTMENTS.find((d) => d.value === key);
  if (known) return known.label;
  return key === "general" ? "Other services" : key.charAt(0).toUpperCase() + key.slice(1);
}
