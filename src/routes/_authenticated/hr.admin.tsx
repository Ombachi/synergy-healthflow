import { createFileRoute } from "@tanstack/react-router";
import { useSessionTab } from "@/hooks/use-session-tab";
import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { useFacility } from "@/components/facility-context";
import { EmployeeOnboarding } from "@/components/employee-onboarding";
import { LicenseRegister } from "@/components/license-register";
import { hrStaffOptions } from "@/lib/hr.functions";
import { RoleGate } from "@/components/role-gate";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/hr/admin")({
  head: () => ({ meta: [{ title: "HR Administration — Litu Vault" }, { name: "description", content: "Staff onboarding, departments and leave balances for your selected branch." }, { property: "og:title", content: "HR Administration — Litu Vault" }, { property: "og:description", content: "Manage staff onboarding and leave balances." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => (
    <RoleGate path="/hr/admin">
      <HrAdminPage />
    </RoleGate>
  ),
});

type Dept = { id: string; name: string };
type Emp = {
  id: string; full_name: string; employee_no: string | null; position: string | null;
  department_id: string | null; supervisor_id: string | null; employment_status: string;
  contract_type: string | null; job_grade: string | null; date_hired: string | null;
  national_id?: string | null; kra_pin?: string | null; nssf_no?: string | null; sha_no?: string | null;
  bank_name?: string | null; bank_branch?: string | null; bank_account?: string | null;
  phone?: string | null; date_of_birth?: string | null; gender?: string | null;
};
/** Statutory numbers some databases do not hold yet; saving continues without them and says so. */
const OPTIONAL_STATUTORY_FIELDS = ["nssf_no", "sha_no"] as const;
type Lt = { id: string; name: string; default_days_per_year: number };
type Lb = { id: string; employee_id: string; leave_type_id: string; balance_days: number; used_days: number; year: number };

const StaffIds = createContext<string[]>([]);
function HrAdminPage() {
  const { activeFacility } = useFacility();
  const loadStaff = useServerFn(hrStaffOptions);
  const [ids, setIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let cancelled = false; setLoading(true); setError(""); setIds([]);
    void loadStaff({ data: { facilityId: activeFacility.id } }).then(rows => { if (!cancelled) setIds(rows.map(r => r.id)); })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : "Unable to load staff."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [activeFacility.id, revision, loadStaff]);
  const [tab, setTab] = useSessionTab("hr-admin", "overview");

  if (loading) return <p role="status">Loading branch staff…</p>;
  if (error) return <div className="space-y-3"><h1 className="text-2xl font-bold">HR administration</h1><p role="alert" className="text-destructive">{error}</p><Button onClick={() => setRevision(r => r + 1)}>Retry</Button></div>;
  return (
    <StaffIds.Provider value={ids}><div key={`${activeFacility.id}-${revision}`} className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">HR administration</h1>
        <p className="text-sm text-muted-foreground">Manage staff records, departments, and annual leave balances.</p>
      </div>

      <EmployeeOnboarding onSaved={() => setRevision(r => r + 1)} />
      <KPIBlock />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="employees">Employees</TabsTrigger>
          <TabsTrigger value="departments">Departments</TabsTrigger>
          <TabsTrigger value="balances">Leave balances</TabsTrigger>
          <TabsTrigger value="licenses">Licences</TabsTrigger>
        </TabsList>
        <TabsContent value="overview"><OverviewPanel /></TabsContent>
        <TabsContent value="employees"><EmployeesPanel /></TabsContent>
        <TabsContent value="departments"><DepartmentsPanel /></TabsContent>
        <TabsContent value="balances"><BalancesPanel /></TabsContent>
        <TabsContent value="licenses"><LicenseRegister staffIds={ids} /></TabsContent>
      </Tabs>
    </div></StaffIds.Provider>
  );
}

function KPIBlock() {
  const ids = useContext(StaffIds);
  const [stats, setStats] = useState({ total: 0, active: 0, onLeave: 0, pending: 0 });
  useEffect(() => {
    void (async () => {
      const today = new Date().toISOString().slice(0, 10);
      const [a, b, c, d] = await Promise.all([
        supabase.from("employees" as never).select("*", { count: "exact", head: true }).in("id", ids),
        supabase.from("employees" as never).select("*", { count: "exact", head: true }).in("id", ids).eq("employment_status", "active"),
        supabase.from("leave_requests" as never).select("*", { count: "exact", head: true })
          .in("employee_id", ids).eq("status", "approved").lte("start_date", today).gte("end_date", today),
        supabase.from("leave_requests" as never).select("*", { count: "exact", head: true }).in("employee_id", ids).eq("status", "submitted"),
      ]);
      setStats({ total: a.count ?? 0, active: b.count ?? 0, onLeave: c.count ?? 0, pending: d.count ?? 0 });
    })();
  }, [ids]);
  return (
    <div className="grid gap-4 md:grid-cols-4">
      <KPI label="Total employees" value={stats.total} />
      <KPI label="Active" value={stats.active} />
      <KPI label="On leave today" value={stats.onLeave} />
      <KPI label="Pending leave approvals" value={stats.pending} />
    </div>
  );
}

function KPI({ label, value }: { label: string; value: number }) {
  return (
    <Card><CardContent className="p-4">
      <div className="text-xs uppercase text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
    </CardContent></Card>
  );
}

function OverviewPanel() {
  const ids = useContext(StaffIds);
  const [latestHires, setLatestHires] = useState<Emp[]>([]);
  const [perDept, setPerDept] = useState<Array<{ dept: string; count: number }>>([]);
  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from("employees" as never)
        .select("id,full_name,employee_no,position,date_hired").in("id", ids).order("date_hired", { ascending: false, nullsFirst: false }).limit(8);
      setLatestHires((data ?? []) as Emp[]);
      const { data: all } = await supabase.from("employees" as never)
        .select("department_id, hr_departments(name)").in("id", ids);
      const map = new Map<string, number>();
      ((all ?? []) as Array<{ hr_departments: { name: string } | null }>).forEach((r) => {
        const k = r.hr_departments?.name ?? "Unassigned";
        map.set(k, (map.get(k) ?? 0) + 1);
      });
      setPerDept(Array.from(map.entries()).map(([dept, count]) => ({ dept, count })).sort((a, b) => b.count - a.count));
    })();
  }, [ids]);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>Headcount by department</CardTitle></CardHeader>
        <CardContent>
          {perDept.length === 0 ? <p className="text-sm text-muted-foreground">No data.</p> : (
            <div className="space-y-2">
              {perDept.map((r) => {
                const max = perDept[0].count || 1;
                const pct = (r.count / max) * 100;
                return (
                  <div key={r.dept}>
                    <div className="flex justify-between text-xs"><span>{r.dept}</span><span className="font-medium">{r.count}</span></div>
                    <div className="h-2 rounded bg-muted overflow-hidden"><div className="h-full bg-primary" style={{ width: `${pct}%` }} /></div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Recent hires</CardTitle></CardHeader>
        <CardContent>
          {latestHires.length === 0 ? <p className="text-sm text-muted-foreground">No employees yet.</p> : (
            <ul className="space-y-2 text-sm">
              {latestHires.map((e) => (
                <li key={e.id} className="flex justify-between border-b last:border-0 py-1">
                  <span>{e.full_name} <span className="text-xs text-muted-foreground">{e.position ?? ""}</span></span>
                  <span className="text-xs text-muted-foreground">{e.date_hired ?? "—"}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function EmployeesPanel() {
  const ids = useContext(StaffIds);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [depts, setDepts] = useState<Dept[]>([]);
  const [query, setQuery] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<Emp | null>(null);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from("employees" as never)
        .select("*")
        .in("id", ids).order("full_name").limit(500);
      setEmps((data ?? []) as Emp[]);
      const { data: d } = await supabase.from("hr_departments" as never).select("id,name").order("name");
      setDepts((d ?? []) as Dept[]);
    })();
  }, [refresh, ids]);

  const filtered = emps.filter((e) =>
    !query || `${e.full_name} ${e.employee_no ?? ""} ${e.position ?? ""}`.toLowerCase().includes(query.toLowerCase())
  );

  async function save() {
    if (!editing) return;
    const text = (v: string | null | undefined) => v?.trim() || null;
    const base = {
      position: editing.position, department_id: editing.department_id, supervisor_id: editing.supervisor_id,
      employment_status: editing.employment_status, contract_type: editing.contract_type,
      job_grade: editing.job_grade, date_hired: editing.date_hired || null,
      national_id: text(editing.national_id), kra_pin: text(editing.kra_pin)?.toUpperCase() ?? null,
      bank_name: text(editing.bank_name), bank_branch: text(editing.bank_branch), bank_account: text(editing.bank_account),
      phone: text(editing.phone), date_of_birth: editing.date_of_birth || null, gender: text(editing.gender),
    };
    const statutory = { nssf_no: text(editing.nssf_no), sha_no: text(editing.sha_no) };
    const write = (values: Record<string, unknown>) =>
      supabase.from("employees" as never).update(values as never).eq("id", editing.id).in("id", ids).select("id");
    let res = await write({ ...base, ...statutory });
    let skipped = false;
    // The NSSF and SHA columns arrive with a database update; never pretend they were saved without it.
    if (res.error && (res.error.code === "PGRST204" || res.error.code === "42703") && OPTIONAL_STATUTORY_FIELDS.some((f) => res.error?.message.includes(f))) {
      res = await write(base); skipped = true;
    }
    if (res.error) { toast.error(res.error.message); return; }
    if (!res.data?.length) { toast.error("Employee was not updated. Check your HR access for this branch."); return; }
    if (skipped && (statutory.nssf_no || statutory.sha_no)) toast.warning("Saved, except the NSSF and SHA numbers: the database update for those two fields has not been run yet.");
    else toast.success("Employee updated");
    setEditing(null); setRefresh((x) => x + 1);
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Employees ({filtered.length})</CardTitle>
          <Input className="w-64" placeholder="Search name, no., position" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th className="text-left p-2">Name</th>
              <th className="text-left p-2">Emp No</th>
              <th className="text-left p-2">Position</th>
              <th className="text-left p-2">Department</th>
              <th className="text-left p-2">Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((e) => (
              <tr key={e.id} className="border-t">
                <td className="p-2">{e.full_name}</td>
                <td className="p-2">{e.employee_no ?? "—"}</td>
                <td className="p-2">{e.position ?? "—"}</td>
                <td className="p-2">{depts.find((d) => d.id === e.department_id)?.name ?? "—"}</td>
                <td className="p-2"><Badge variant="outline">{e.employment_status}</Badge></td>
                <td className="p-2 text-right"><Button size="sm" variant="outline" onClick={() => setEditing(e)}>Edit</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Edit employee</DialogTitle></DialogHeader>
          {editing && (
            <Tabs defaultValue="employment">
              <TabsList className="h-auto flex-wrap justify-start">
                <TabsTrigger value="employment">Employment</TabsTrigger>
                <TabsTrigger value="statutory">Personal &amp; Statutory Details</TabsTrigger>
              </TabsList>
              <TabsContent value="employment">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1"><Label>Name</Label><Input value={editing.full_name} readOnly /></div>
              <div className="space-y-1"><Label>Position</Label><Input value={editing.position ?? ""} onChange={(ev) => setEditing({ ...editing, position: ev.target.value })} /></div>
              <div className="space-y-1">
                <Label>Department</Label>
                <Select value={editing.department_id ?? ""} onValueChange={(v) => setEditing({ ...editing, department_id: v || null })}>
                  <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                  <SelectContent>{depts.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Supervisor</Label>
                <Select value={editing.supervisor_id ?? ""} onValueChange={(v) => setEditing({ ...editing, supervisor_id: v || null })}>
                  <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                  <SelectContent>{emps.filter((x) => x.id !== editing.id).map((x) => <SelectItem key={x.id} value={x.id}>{x.full_name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Status</Label>
                <Select value={editing.employment_status} onValueChange={(v) => setEditing({ ...editing, employment_status: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["active", "probation", "suspended", "terminated", "resigned", "on_leave"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>Contract type</Label><Input value={editing.contract_type ?? ""} onChange={(ev) => setEditing({ ...editing, contract_type: ev.target.value })} /></div>
              <div className="space-y-1"><Label>Job grade</Label><Input value={editing.job_grade ?? ""} onChange={(ev) => setEditing({ ...editing, job_grade: ev.target.value })} /></div>
              <div className="space-y-1"><Label>Date hired</Label><Input type="date" value={editing.date_hired ?? ""} onChange={(ev) => setEditing({ ...editing, date_hired: ev.target.value })} /></div>
            </div>
              </TabsContent>
              <TabsContent value="statutory" className="space-y-4">
                <p className="text-xs text-muted-foreground">Used on payslips, KRA P10 returns and bank transfer files.</p>
                <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1"><Label htmlFor="emp-national_id">National ID number</Label><Input id="emp-national_id" value={editing.national_id ?? ""} onChange={(ev) => setEditing({ ...editing, national_id: ev.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="emp-kra_pin">KRA PIN</Label><Input id="emp-kra_pin" placeholder="A000000000Z" value={editing.kra_pin ?? ""} onChange={(ev) => setEditing({ ...editing, kra_pin: ev.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="emp-nssf_no">NSSF number</Label><Input id="emp-nssf_no" value={editing.nssf_no ?? ""} onChange={(ev) => setEditing({ ...editing, nssf_no: ev.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="emp-sha_no">SHA / NHIF number</Label><Input id="emp-sha_no" value={editing.sha_no ?? ""} onChange={(ev) => setEditing({ ...editing, sha_no: ev.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="emp-bank_name">Bank name</Label><Input id="emp-bank_name" value={editing.bank_name ?? ""} onChange={(ev) => setEditing({ ...editing, bank_name: ev.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="emp-bank_branch">Bank branch</Label><Input id="emp-bank_branch" value={editing.bank_branch ?? ""} onChange={(ev) => setEditing({ ...editing, bank_branch: ev.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="emp-bank_account">Bank account number</Label><Input id="emp-bank_account" value={editing.bank_account ?? ""} onChange={(ev) => setEditing({ ...editing, bank_account: ev.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="emp-phone">Phone</Label><Input id="emp-phone" type="tel" value={editing.phone ?? ""} onChange={(ev) => setEditing({ ...editing, phone: ev.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor="emp-date_of_birth">Date of birth</Label><Input id="emp-date_of_birth" type="date" value={editing.date_of_birth ?? ""} onChange={(ev) => setEditing({ ...editing, date_of_birth: ev.target.value })} /></div>
                  <div className="space-y-1">
                    <Label>Gender</Label>
                    <Select value={editing.gender ?? ""} onValueChange={(v) => setEditing({ ...editing, gender: v || null })}>
                      <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                      <SelectContent>{["female", "male", "other"].map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          )}
          <DialogFooter><Button onClick={save}>Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function DepartmentsPanel() {
  const [depts, setDepts] = useState<Dept[]>([]);
  const [name, setName] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from("hr_departments" as never).select("id,name").order("name");
      setDepts((data ?? []) as Dept[]);
    })();
  }, [refresh]);
  async function add() {
    if (!name) return;
    const { error } = await supabase.from("hr_departments" as never).insert({ name } as never);
    if (error) { toast.error(error.message); return; }
    setName(""); setRefresh((x) => x + 1);
  }
  return (
    <Card>
      <CardHeader><CardTitle>Departments</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="flex gap-2">
          <Input placeholder="Name (e.g. Radiology)" value={name} onChange={(e) => setName(e.target.value)} />
          <Button onClick={add}>Add</Button>
        </div>
        <table className="w-full text-sm">
          <thead className="text-muted-foreground"><tr><th className="text-left p-2">Name</th></tr></thead>
          <tbody>{depts.map((d) => <tr key={d.id} className="border-t"><td className="p-2">{d.name}</td></tr>)}</tbody>
        </table>
      </CardContent>
    </Card>
  );
}

function BalancesPanel() {
  const ids = useContext(StaffIds);
  const [types, setTypes] = useState<Lt[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [bals, setBals] = useState<Lb[]>([]);
  const [empId, setEmpId] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    void (async () => {
      const { data: t } = await supabase.from("leave_types" as never).select("id,name,default_days_per_year").order("name");
      setTypes((t ?? []) as Lt[]);
      const { data: e } = await supabase.from("employees" as never).select("id,full_name,employee_no,position,department_id,supervisor_id,employment_status,contract_type,job_grade,date_hired").in("id", ids).order("full_name");
      setEmps((e ?? []) as Emp[]);
    })();
  }, [ids]);

  useEffect(() => {
    if (!empId) { setBals([]); return; }
    void (async () => {
      const { data } = await supabase.from("leave_balances" as never).select("*").eq("employee_id", empId).eq("year", year);
      setBals((data ?? []) as Lb[]);
    })();
  }, [empId, year, refresh]);

  async function initialize() {
    if (!empId) return;
    const rows = types.map((t) => {
      const existing = bals.find((b) => b.leave_type_id === t.id);
      if (existing) return null;
      return { employee_id: empId, leave_type_id: t.id, year, balance_days: t.default_days_per_year, used_days: 0 };
    }).filter(Boolean);
    if (rows.length === 0) { toast.info("Balances already initialised"); return; }
    const { error } = await supabase.from("leave_balances" as never).insert(rows as never);
    if (error) { toast.error(error.message); return; }
    toast.success("Balances initialised");
    setRefresh((x) => x + 1);
  }

  async function setBalance(id: string, balance_days: number) {
    const { error } = await supabase.from("leave_balances" as never).update({ balance_days } as never).eq("id", id).in("employee_id", ids);
    if (error) { toast.error(error.message); return; }
    setRefresh((x) => x + 1);
  }

  return (
    <Card>
      <CardHeader><CardTitle>Leave balances</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="space-y-1 w-72">
            <Label className="text-xs">Employee</Label>
            <Select value={empId} onValueChange={setEmpId}>
              <SelectTrigger><SelectValue placeholder="Pick employee" /></SelectTrigger>
              <SelectContent>{emps.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1 w-32">
            <Label className="text-xs">Year</Label>
            <Input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
          </div>
          {empId && <Button variant="outline" onClick={initialize}>Initialise from defaults</Button>}
        </div>

        {empId && (
          <table className="w-full text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th className="text-left p-2">Leave type</th>
                <th className="text-right p-2">Balance days</th>
                <th className="text-right p-2">Used</th>
              </tr>
            </thead>
            <tbody>
              {types.map((t) => {
                const b = bals.find((x) => x.leave_type_id === t.id);
                return (
                  <tr key={t.id} className="border-t">
                    <td className="p-2">{t.name}</td>
                    <td className="p-2 text-right">
                      {b ? (
                        <Input type="number" className="w-24 ml-auto"
                          defaultValue={b.balance_days}
                          onBlur={(e) => {
                            const n = Number(e.target.value);
                            if (n !== b.balance_days) void setBalance(b.id, n);
                          }} />
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="p-2 text-right">{b?.used_days ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
