import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useFacility } from "@/components/facility-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { canDecideRequest, isOpenRequest, STORE_REQUEST_CATEGORIES } from "@/lib/request-rules";

export interface StaffRequest {
  id: string; requester_id: string; category: string; title: string; description: string | null;
  priority: string; status: string; decision_notes: string | null; created_at: string;
}

/** Names of the people who raised the requests, for approvers. */
export function useRequesterNames(ids: string[]) {
  const key = [...new Set(ids)].sort();
  return useQuery({
    queryKey: ["request-requesters", key.join(",")],
    enabled: key.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles" as never).select("id, full_name").in("id", key as never);
      if (error) throw error;
      return new Map(((data ?? []) as unknown as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name ?? ""]));
    },
  });
}

/** Records a decision. Reports failure when the database refuses or changes nothing. */
export async function decideStaffRequest(id: string, status: string, userId: string | undefined): Promise<boolean> {
  const notes = window.prompt(`Notes for ${status} (optional)`);
  if (notes === null) return false;
  const { data, error } = await supabase.from("internal_requests" as never).update({
    status, decision_notes: notes || null, decided_by: userId, decided_at: new Date().toISOString(),
  } as never).eq("id", id).select("id");
  if (error) { toast.error(error.message); return false; }
  if (!data?.length) { toast.error("The request was not updated. Your account is not yet allowed to decide it."); return false; }
  toast.success("Request updated");
  return true;
}

export function RequestDecisionButtons({ onDecide }: { onDecide: (status: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2 pt-2">
      <Button size="sm" onClick={() => onDecide("approved")}>Approve</Button>
      <Button size="sm" variant="outline" onClick={() => onDecide("clarification")}>Need info</Button>
      <Button size="sm" variant="destructive" onClick={() => onDecide("rejected")}>Reject</Button>
      <Button size="sm" variant="secondary" onClick={() => onDecide("fulfilled")}>Fulfilled</Button>
    </div>
  );
}

/** Central Store view of open equipment, IT, procurement and maintenance requests from staff. */
export function StaffRequestTickets() {
  const { user } = useAuth();
  const { roles } = useFacility();
  const qc = useQueryClient();
  const allowed = STORE_REQUEST_CATEGORIES.some((c) => canDecideRequest(roles, c));

  const q = useQuery({
    queryKey: ["internal-requests", "store"],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await supabase.from("internal_requests" as never).select("*")
        .in("category", STORE_REQUEST_CATEGORIES as never).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return ((data as unknown as StaffRequest[]) ?? []).filter((r) => isOpenRequest(r.status));
    },
  });
  const rows = q.data ?? [];
  const names = useRequesterNames(rows.map((r) => r.requester_id));

  if (!allowed) return null;

  async function decide(id: string, status: string) {
    if (await decideStaffRequest(id, status, user?.id)) void qc.invalidateQueries({ queryKey: ["internal-requests"] });
  }

  return (
    <Card>
      <CardHeader><CardTitle>Staff requests ({rows.length})</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        <p className="text-xs text-muted-foreground">Equipment, IT, procurement and maintenance requests waiting for the store.</p>
        {q.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading requests…</p>
          : q.isError ? <div role="alert" className="space-y-2"><p className="text-sm text-destructive">Staff requests could not be loaded.</p><Button size="sm" variant="outline" onClick={() => void q.refetch()}>Retry</Button></div>
          : rows.length === 0 ? <p className="text-sm text-muted-foreground">No open staff requests.</p>
          : rows.map((r) => (
            <div key={r.id} className="rounded border p-3 text-sm">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{r.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {names.data?.get(r.requester_id) || "Staff member"} • {r.category.replace("_", " ")} • {r.priority} • {new Date(r.created_at).toLocaleString("en-GB")}
                  </div>
                </div>
                <span className="shrink-0 rounded bg-primary/10 px-2 py-0.5 text-xs text-primary">{r.status.replace("_", " ")}</span>
              </div>
              {r.description && <p className="pt-1">{r.description}</p>}
              <RequestDecisionButtons onDecide={(status) => void decide(r.id, status)} />
            </div>
          ))}
      </CardContent>
    </Card>
  );
}
