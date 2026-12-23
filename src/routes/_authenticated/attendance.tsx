import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { Pager, usePager } from "@/components/pager";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useFacility } from "@/components/facility-context";
import { hrFacilityScope } from "@/lib/hr-facility-rules";
import { summariseTeamAttendance } from "@/lib/attendance-summary";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/attendance")({
  validateSearch: (search: Record<string, unknown>): { view?: string } => {
    const view = search["view"];
    return typeof view === "string" && view ? { view: view.slice(0, 20) } : {};
  },
  head: () => ({ meta: [{ title: "Attendance — Litu Vault" }, { name: "description", content: "Attendance workspace in Litu Vault, scoped to your active facility." }, { property: "og:title", content: "Attendance — Litu Vault" }, { property: "og:description", content: "Attendance workspace in Litu Vault, scoped to your active facility." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
component: AttendancePage });

interface Att { id: string; user_id: string | null; clock_in: string | null; clock_out: string | null; department: string | null; notes: string | null }

const TEAM_ROLES = ["admin", "hr_officer", "hr_manager", "dept_manager"];

/** Two separate screens share this address: a person's own clock, and the team view opened from HR management. */
function AttendancePage() {
  const { roles, loading, error, refresh } = useFacility();
  const search = Route.useSearch();
  if (loading) return <p role="status">Loading your facility…</p>;
  if (error) return <div role="alert" className="space-y-3"><p>{error}</p><Button onClick={refresh}>Retry</Button></div>;
  const team = search.view === "team" && roles.some((role) => TEAM_ROLES.includes(role));
  return team ? <TeamAttendance /> : <MyAttendance />;
}

function MyAttendance() {
  const { user } = useAuth();
  const { activeFacility } = useFacility();
  const qc = useQueryClient();

  const mine = useQuery({
    queryKey: ["att-mine", activeFacility.id, user?.id],
    queryFn: async () => {
      const scope = hrFacilityScope(activeFacility.id, user?.id ?? "", false);
      const { data, error } = await supabase.from("attendance" as never).select("*")
        .eq("facility_id", scope.facilityId).eq("user_id", user?.id ?? "").order("clock_in", { ascending: false }).limit(30);
      if (error) throw error;
      return (data as unknown as Att[]) ?? [];
    },
    enabled: !!user,
  });

  const minePager = usePager(mine.data ?? [], 10);
  const open = (mine.data ?? []).find((a) => a.clock_in && !a.clock_out);

  async function clockIn() {
    if (!user || mine.isPending || mine.isError || open) return;
    const { error } = await supabase.from("attendance" as never).insert({
      facility_id: activeFacility.id, user_id: user.id, clock_in: new Date().toISOString(),
    } as never);
    if (error) return toast.error(error.message);
    toast.success("Clocked in");
    qc.invalidateQueries({ queryKey: ["att-mine"] });
  }
  async function clockOut() {
    if (!open || !user || mine.isPending || mine.isError) return;
    const { data, error } = await supabase.from("attendance" as never).update({
      clock_out: new Date().toISOString(),
    } as never).eq("id", open.id).eq("user_id", user.id).eq("facility_id", activeFacility.id).select("id");
    if (error) return toast.error(error.message);
    if (!data?.length) return toast.error("Attendance was not updated in this facility.");
    toast.success("Clocked out");
    qc.invalidateQueries({ queryKey: ["att-mine"] });
  }

  const totalHours = (mine.data ?? []).reduce((acc, a) => {
    if (!a.clock_in || !a.clock_out) return acc;
    return acc + (new Date(a.clock_out).getTime() - new Date(a.clock_in).getTime()) / 3600000;
  }, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">My attendance</h1>
          <p className="text-sm text-muted-foreground">Clock in and out, and see your recent shifts.</p>
        </div>
        {open ? <Button disabled={mine.isPending || mine.isError} onClick={clockOut} variant="destructive">Clock out</Button>
              : <Button disabled={mine.isPending || mine.isError} onClick={clockIn}>Clock in</Button>}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card><CardHeader><CardTitle className="text-sm">Status</CardTitle></CardHeader>
          <CardContent className="text-2xl font-semibold">{open ? "On shift" : "Off"}</CardContent></Card>
        <Card><CardHeader><CardTitle className="text-sm">Last 30 entries — hours</CardTitle></CardHeader>
          <CardContent className="text-2xl font-semibold">{totalHours.toFixed(1)}</CardContent></Card>
        <Card><CardHeader><CardTitle className="text-sm">Entries</CardTitle></CardHeader>
          <CardContent className="text-2xl font-semibold">{mine.data?.length ?? 0}</CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle>My recent attendance</CardTitle></CardHeader>
        <CardContent>
          {mine.isPending ? <p role="status">Loading attendance…</p> : mine.isError ? <div role="alert"><p className="text-destructive">Attendance is unavailable. Check the branch setup and connection.</p><Button variant="outline" onClick={() => void mine.refetch()}>Retry</Button></div> : (mine.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No records yet.</p> : (
            <div className="space-y-1 text-sm">
              {minePager.slice.map((a) => (
                <div key={a.id} className="flex justify-between rounded border p-2">
                  <span>{a.clock_in ? new Date(a.clock_in).toLocaleString("en-GB") : "—"}</span>
                  <span>{a.clock_out ? new Date(a.clock_out).toLocaleString("en-GB") : "in progress"}</span>
                </div>
              ))}
              <Pager {...minePager} label="entries" />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Management view: who is on shift, hours worked and the clock log. No personal clock here. */
function TeamAttendance() {
  const { user } = useAuth();
  const { activeFacility } = useFacility();

  const all = useQuery({
    queryKey: ["att-all", activeFacility.id, user?.id],
    queryFn: async () => {
      const scope = hrFacilityScope(activeFacility.id, user?.id ?? "", true);
      const since = new Date(Date.now() - 7 * 86400000).toISOString();
      const { data, error } = await supabase.from("attendance" as never).select("*")
        .eq("facility_id", scope.facilityId).gte("clock_in", since).order("clock_in", { ascending: false }).limit(1000);
      if (error) throw error;
      return (data as unknown as Att[]) ?? [];
    },
    enabled: !!user,
  });

  // Names come from the branch's employee records; a login HR has not onboarded yet shows a short reference.
  const staff = useQuery({
    queryKey: ["att-staff-names", activeFacility.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("employees" as never).select("id, full_name").eq("facility_id", activeFacility.id);
      if (error) throw error;
      return (data as unknown as { id: string; full_name: string }[]) ?? [];
    },
    enabled: !!user,
  });
  const nameOf = (id: string | null) => (id ? staff.data?.find((s) => s.id === id)?.full_name ?? `Staff ${id.slice(0, 8)}` : "—");

  const summary = useMemo(() => summariseTeamAttendance(all.data ?? []), [all.data]);
  const onShift = summary.filter((s) => s.onShift).length;
  const hours = summary.reduce((sum, s) => sum + s.hours, 0);
  const logPager = usePager(all.data ?? [], 20);
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) : "—");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Team attendance</h1>
        <p className="text-sm text-muted-foreground">{activeFacility.name} · last 7 days</p>
      </div>

      {all.isPending ? <p role="status">Loading team attendance…</p> : all.isError ? <div role="alert" className="space-y-2"><p className="text-destructive">Team attendance is unavailable for this facility.</p><Button variant="outline" onClick={() => void all.refetch()}>Retry</Button></div> : <>
        <div className="grid gap-4 md:grid-cols-3">
          <Card><CardHeader><CardTitle className="text-sm">On shift now</CardTitle></CardHeader>
            <CardContent className="text-2xl font-semibold">{onShift}</CardContent></Card>
          <Card><CardHeader><CardTitle className="text-sm">Staff who clocked in</CardTitle></CardHeader>
            <CardContent className="text-2xl font-semibold">{summary.length}</CardContent></Card>
          <Card><CardHeader><CardTitle className="text-sm">Hours worked</CardTitle></CardHeader>
            <CardContent className="text-2xl font-semibold">{hours.toFixed(1)}</CardContent></Card>
        </div>

        <Card>
          <CardHeader><CardTitle>Staff status</CardTitle></CardHeader>
          <CardContent>
            {summary.length === 0 ? <p className="text-sm text-muted-foreground">Nobody has clocked in during the last 7 days.</p> : (
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead className="border-b text-left text-muted-foreground"><tr><th className="p-2">Staff member</th><th className="p-2">Department</th><th className="p-2">Status</th><th className="p-2">Last clock-in</th><th className="p-2 text-right">Shifts</th><th className="p-2 text-right">Hours</th></tr></thead>
                <tbody>{summary.map((s) => (
                  <tr key={s.userId} className="border-b">
                    <td className="p-2 font-medium">{nameOf(s.userId)}</td>
                    <td className="p-2">{s.department ?? "—"}</td>
                    <td className="p-2"><Badge variant={s.onShift ? "default" : "outline"}>{s.onShift ? "On shift" : "Clocked out"}</Badge></td>
                    <td className="p-2">{when(s.lastClockIn)}</td>
                    <td className="p-2 text-right">{s.entries}</td>
                    <td className="p-2 text-right">{s.hours.toFixed(1)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Clock log</CardTitle></CardHeader>
          <CardContent>
            {(all.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No records.</p> : (
              <div className="space-y-1 text-sm">
                {logPager.slice.map((a) => (
                  <div key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded border p-2">
                    <span className="min-w-0 truncate"><span className="font-medium">{nameOf(a.user_id)}</span>{a.department ? <span className="text-muted-foreground"> · {a.department}</span> : null}</span>
                    <span className="shrink-0 text-muted-foreground">{when(a.clock_in)} → {a.clock_out ? when(a.clock_out) : "still on shift"}</span>
                  </div>
                ))}
                <Pager {...logPager} label="entries" />
              </div>
            )}
          </CardContent>
        </Card>
      </>}
    </div>
  );
}
