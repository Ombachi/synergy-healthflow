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

/** People offered when starting a conversation: one row each, never yourself and never a platform administrator. */
export function pickableContacts<T extends { id: string; role: string }>(directory: T[], meId: string | null | undefined): T[] {
  const platform = new Set(directory.filter((d) => d.role === "superadmin").map((d) => d.id));
  const seen = new Set<string>();
  return directory.filter((d) => {
    if (d.id === meId || platform.has(d.id) || seen.has(d.id)) return false;
    seen.add(d.id);
    return true;
  });
}

/** Shortens camera-style file names (long unbroken hashes) for display, keeping the ending and extension. */
export function displayFileName(name: string, max = 36): string {
  const clean = name.trim();
  if (clean.length <= max) return clean;
  const tail = clean.slice(-12);
  return `${clean.slice(0, max - tail.length - 1)}…${tail}`;
}

/** Messages from other people that arrived after the reader last opened each conversation. */
export function unreadByThread(
  messages: readonly { thread_id: string; sender_id: string; created_at: string }[],
  reads: readonly { thread_id: string; last_read_at: string | null }[],
  meId: string,
): Record<string, number> {
  const lastRead = new Map(reads.map((r) => [r.thread_id, r.last_read_at ? Date.parse(r.last_read_at) : 0]));
  const counts: Record<string, number> = {};
  for (const m of messages) {
    const seen = lastRead.get(m.thread_id);
    if (seen === undefined || m.sender_id === meId) continue;
    if (Date.parse(m.created_at) > seen) counts[m.thread_id] = (counts[m.thread_id] ?? 0) + 1;
  }
  return counts;
}
