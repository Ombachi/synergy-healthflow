/** Human label for a departmental role code such as "lab_tech" → "Lab tech". */
export function formatRoleLabel(role: string | null | undefined): string {
  const r = String(role ?? "").trim();
  if (!r) return "";
  const s = r.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Images get inline previews; older rows may lack a MIME type, so the file extension also counts. */
export function isImageAttachment(a: { mime_type: string | null; file_name: string | null }): boolean {
  if (String(a.mime_type ?? "").toLowerCase().startsWith("image/")) return true;
  return /\.(png|jpe?g|gif|webp)$/i.test(String(a.file_name ?? ""));
}

/** PDFs open in the in-app viewer; older rows may lack a MIME type, so the extension also counts. */
export function isPdfAttachment(a: { mime_type: string | null; file_name: string | null }): boolean {
  return String(a.mime_type ?? "").toLowerCase() === "application/pdf" || /\.pdf$/i.test(String(a.file_name ?? ""));
}
