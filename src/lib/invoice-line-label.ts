const KIND_LABEL: Record<string, string> = {
  pharmacy: "Medication", lab: "Laboratory test", imaging: "Imaging study",
  consultation: "Consultation", procedure: "Procedure", mobility: "Transport",
};

/** Never returns a blank label for an invoice line. */
export function invoiceLineLabel(item: { description?: string | null; kind?: string | null }): string {
  const d = (item.description ?? "").trim();
  if (d && d !== "Rx:" && d !== "Rx: ") return d;
  const k = (item.kind ?? "").trim().toLowerCase();
  return KIND_LABEL[k] ?? (k ? k.charAt(0).toUpperCase() + k.slice(1) : "Service item");
}
