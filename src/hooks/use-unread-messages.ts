import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { unreadByThread } from "@/lib/message-display";

export const UNREAD_MESSAGES_KEY = "unread-messages";

interface ReadRow { thread_id: string; last_read_at: string | null }
interface IncomingRow { thread_id: string; sender_id: string; created_at: string }

/** Unread incoming chat messages for the signed-in user, per conversation thread and in total. */
export function useUnreadMessages() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const meId = user?.id ?? "";

  const query = useQuery({
    queryKey: [UNREAD_MESSAGES_KEY, meId],
    enabled: !!meId,
    refetchInterval: 30000,
    queryFn: async () => {
      const { data: readRows, error } = await supabase.from("thread_participants" as never)
        .select("thread_id, last_read_at").eq("user_id", meId);
      if (error) throw error;
      const reads = (readRows as unknown as ReadRow[]) ?? [];
      if (reads.length === 0) return {} as Record<string, number>;
      let request = supabase.from("messages" as never)
        .select("thread_id, sender_id, created_at")
        .in("thread_id", reads.map((r) => r.thread_id) as never)
        .neq("sender_id", meId);
      // Nothing older than the earliest read time can be unread.
      const earliest = reads.every((r) => r.last_read_at) ? reads.map((r) => r.last_read_at as string).sort()[0] : undefined;
      if (earliest) request = request.gt("created_at", earliest);
      const { data, error: mErr } = await request.order("created_at", { ascending: false }).limit(500);
      if (mErr) throw mErr;
      return unreadByThread((data as unknown as IncomingRow[]) ?? [], reads, meId);
    },
  });

  useEffect(() => {
    if (!meId) return;
    const ch = supabase.channel(`unread-${meId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => {
        void qc.invalidateQueries({ queryKey: [UNREAD_MESSAGES_KEY] });
      })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [meId, qc]);

  const byThread = query.data ?? {};
  const total = Object.values(byThread).reduce((sum, n) => sum + n, 0);
  return { byThread, total };
}
