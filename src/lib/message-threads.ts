export interface ThreadRow { id: string; subject: string; updated_at: string }
export interface ParticipantRow { thread_id: string; user_id: string }
export interface Conversation {
  /** Stable key: the other person for a 1-on-1, the thread for a group. */
  key: string;
  kind: "direct" | "group";
  contactIds: string[];
  /** Every thread shared with this person, newest first; replies go to the first. */
  threadIds: string[];
  updated_at: string;
  subject: string;
}

/** Folds every 1-on-1 thread with the same person into one conversation; group threads stay separate. */
export function groupThreadsByContact(threads: ThreadRow[], participants: ParticipantRow[], meId: string): Conversation[] {
  const others = new Map<string, string[]>();
  for (const p of participants) {
    if (p.user_id === meId) continue;
    const list = others.get(p.thread_id) ?? [];
    if (!list.includes(p.user_id)) list.push(p.user_id);
    others.set(p.thread_id, list);
  }
  const byKey = new Map<string, Conversation>();
  const sorted = [...threads].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  for (const t of sorted) {
    const contactIds = others.get(t.id) ?? [];
    const direct = contactIds.length === 1;
    const key = direct ? `user:${contactIds[0]}` : `thread:${t.id}`;
    const existing = byKey.get(key);
    if (existing) existing.threadIds.push(t.id);
    else byKey.set(key, { key, kind: direct ? "direct" : "group", contactIds, threadIds: [t.id], updated_at: t.updated_at, subject: t.subject });
  }
  return [...byKey.values()];
}
