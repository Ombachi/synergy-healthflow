import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Building2, CheckCircle2, KeyRound, Plus, Pencil, Users, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { LoginDetailsCard, type LoginDetails } from "@/components/login-details-card";
import { temporaryPasswordFrom } from "@/lib/facility-staff-rules";
import { RoleGate } from "@/components/role-gate";
import { useFacility } from "@/components/facility-context";
import { MODULES, TIER_LABELS, modulesForTier, type Facility, type Tier } from "@/lib/facilities";
import { saveFacility, assignFacilityStaff, designateFacilityAdmin } from "@/lib/facility-admin.functions";
import { listAllUsers } from "@/lib/admin-users.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/admin/facilities")({
  head: () => ({ meta: [
    { title: "Facility administration | Litu Vault" },
    { name: "description", content: "Manage Litu Vault branches, subscriptions, modules and staff assignments." },
    { property: "og:title", content: "Facility administration | Litu Vault" },
    { property: "og:description", content: "Manage healthcare facilities and branch access in Litu Vault." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <RoleGate path="/admin/facilities"><FacilitiesPage /></RoleGate>,
});

const newTemporaryPassword = () => temporaryPasswordFrom(crypto.getRandomValues(new Uint8Array(14)));
const validAdmin = (a: { email: string; fullName: string; password: string }) => /^\S+@\S+\.\S+$/.test(a.email.trim()) && a.fullName.trim().length >= 2 && (a.password === "" || a.password.length >= 12);

const emptyForm = () => ({ id: undefined as string | undefined, name: "", code: "", facility_type: "clinic" as Facility["facility_type"], tier: "starter" as Tier, address: "", phone: "", email: "", is_active: true, tax_pin: "", mfl_number: "", admin_email: "", admin_name: "", admin_password: "", currency: "KES", website: "", tagline: "", modules: modulesForTier("starter") });

function FacilitiesPage() {
  const { allFacilities, refresh } = useFacility();
  const qc = useQueryClient();
  const save = useServerFn(saveFacility);
  const assign = useServerFn(assignFacilityStaff);
  const designate = useServerFn(designateFacilityAdmin);
  const [adminForm, setAdminForm] = useState({ email: "", fullName: "", password: "" });
  // Sign-in details of an administrator login created just now; kept in memory until the window is closed.
  const [login, setLogin] = useState<LoginDetails | null>(null);
  const loadUsers = useServerFn(listAllUsers);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(emptyForm);
  const [staffBranch, setStaffBranch] = useState<Facility | null>(null);
  const [staffId, setStaffId] = useState("");
  const [staffRole, setStaffRole] = useState("");
  const users = useQuery({ queryKey: ["facility-admin-users"], queryFn: () => loadUsers(), enabled: !!staffBranch });
  const members = useQuery({ queryKey: ["facility-admin-members", staffBranch?.id], enabled: !!staffBranch, queryFn: async () => {
    if (!staffBranch) return [];
    const result = await supabase.from("user_facilities").select("user_id, role, is_primary").eq("facility_id", staffBranch.id);
    if (result.error) throw result.error;
    return result.data;
  } });
  const persist = useMutation({ mutationFn: async () => {
    const saved = await save({ data: {
      id: form.id, name: form.name, code: form.code, facility_type: form.facility_type, tier: form.tier,
      address: form.address, phone: form.phone, email: form.email, is_active: form.is_active,
      settings: { tax_pin: form.tax_pin, mfl_number: form.mfl_number.trim(), currency: form.currency, website: form.website, tagline: form.tagline, modules: form.modules },
    } });
    const none: { adminError: string | null; login: LoginDetails | null } = { adminError: null, login: null };
    if (form.id || !form.admin_email.trim()) return none;
    try {
      const made = await designate({ data: { facilityId: saved.id, email: form.admin_email, fullName: form.admin_name, password: form.admin_password } });
      return { ...none, login: made.created ? { fullName: form.admin_name.trim(), email: form.admin_email.trim().toLowerCase(), password: form.admin_password, role: "facility_admin", facilityName: form.name.trim(), emailed: made.emailed } : null };
    } catch (e) { return { ...none, adminError: e instanceof Error ? e.message : "Administrator not assigned." }; }
  }, onSuccess: (r) => {
    setOpen(false); refresh(); setLogin(r.login);
    if (r.adminError) toast.warning(`Facility saved, but its administrator was not assigned: ${r.adminError} Open Staff on the facility to try again.`, { duration: 12000 });
    else toast.success(form.id || !form.admin_email.trim() ? "Facility saved" : "Facility saved and administrator assigned");
  }, onError: (e: Error) => toast.error(e.message) });
  const adminMutation = useMutation({ mutationFn: async () => {
    if (!staffBranch) throw new Error("Select a facility");
    const sent = { ...adminForm };
    const made = await designate({ data: { facilityId: staffBranch.id, ...sent } });
    return { created: made.created, login: made.created ? { fullName: sent.fullName.trim(), email: sent.email.trim().toLowerCase(), password: sent.password, role: "facility_admin", facilityName: staffBranch.name, emailed: made.emailed } satisfies LoginDetails : null };
  }, onSuccess: (r) => {
    setLogin(r.login);
    void qc.invalidateQueries({ queryKey: ["facility-admin-members"] }); void qc.invalidateQueries({ queryKey: ["facility-admin-users"] }); refresh();
    setAdminForm({ email: "", fullName: "", password: "" });
    toast.success(r.created ? "Administrator account created and assigned" : "Existing account assigned as facility administrator");
  }, onError: (e: Error) => toast.error(e.message) });
  const staffMutation = useMutation({ mutationFn: (input: { userId: string; role: string; remove?: boolean }) => {
    if (!staffBranch) throw new Error("Select a facility");
    return assign({ data: { facilityId: staffBranch.id, ...input, remove: input.remove ?? false } });
  }, onSuccess: () => { void qc.invalidateQueries({ queryKey: ["facility-admin-members"] }); refresh(); toast.success("Staff assignment updated"); }, onError: (e: Error) => toast.error(e.message) });
  function edit(f?: Facility) {
    setForm(f ? { ...emptyForm(), ...f, tax_pin: f.tax_pin ?? "", mfl_number: f.mfl_number ?? "", website: f.website ?? "", tagline: f.tagline ?? "", modules: { ...f.modules } } : emptyForm());
    setStep(0); setOpen(true);
  }
  const lastStep = form.id ? 2 : 3;
  const adminStepValid = !!form.id || !form.admin_email.trim() || validAdmin({ email: form.admin_email, fullName: form.admin_name, password: form.admin_password });
  const staff = users.data?.filter((u) => u.roles.some((r) => r !== "patient" && r !== "athlete")) ?? [];
  const roles = staff.find((u) => u.id === staffId)?.roles.filter((r) => r !== "patient" && r !== "athlete") ?? [];
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="flex items-center gap-2 text-2xl font-semibold"><Building2 /> Facilities</h1><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Refresh facilities" onClick={refresh}><RefreshCw className="h-4 w-4" /></Button><Button onClick={() => edit()}><Plus className="h-4 w-4" /> New branch</Button></div></div>
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="border-b text-left text-muted-foreground"><tr>{["Facility", "Code", "MFL no.", "Tier", "Status", "Actions"].map((c) => <th key={c} className="p-3">{c}</th>)}</tr></thead><tbody>{allFacilities.map((f) => <tr key={f.id} className="border-b"><td className="p-3 font-medium">{f.name}</td><td className="p-3">{f.code}</td><td className="p-3">{f.mfl_number || "—"}</td><td className="p-3">{TIER_LABELS[f.tier]}</td><td className="p-3">{f.is_active ? "Active" : "Inactive"}</td><td className="flex gap-2 p-3"><Button variant="outline" size="sm" onClick={() => edit(f)}><Pencil className="h-4 w-4" /> Edit</Button><Button variant="outline" size="sm" onClick={() => { setStaffBranch(f); setStaffId(""); setStaffRole(""); setAdminForm({ email: "", fullName: "", password: "" }); }}><Users className="h-4 w-4" /> Staff</Button></td></tr>)}</tbody></table></div>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{form.id ? "Edit facility" : "New branch"} · {step + 1}/{lastStep + 1}</DialogTitle></DialogHeader>
      {step === 0 && <div className="grid gap-4">{(["name", "code", "mfl_number", "address", "phone", "email"] as const).map((key) => <div key={key}><Label htmlFor={`branch-${key}`} className="capitalize">{key === "code" ? "Code" : key === "mfl_number" ? "MFL number" : key}</Label><Input id={`branch-${key}`} placeholder={key === "name" ? "St. Jude Hospital — Westlands" : key === "code" ? "SJH-W" : key === "mfl_number" ? "Master Facility List number" : undefined} maxLength={key === "mfl_number" ? 20 : undefined} value={form[key]} onChange={(e) => setForm({ ...form, [key]: key === "code" ? e.target.value.toUpperCase() : e.target.value })} /></div>)}<Label>Facility type<select className="mt-1 w-full rounded-md border bg-background p-2" value={form.facility_type} onChange={(e) => setForm({ ...form, facility_type: e.target.value as Facility["facility_type"] })}>{["hospital", "clinic", "satellite"].map((t) => <option key={t}>{t}</option>)}</select></Label><div className="flex items-center justify-between"><Label>Active</Label><Switch checked={form.is_active} onCheckedChange={(is_active) => setForm({ ...form, is_active })} /></div></div>}
      {step === 1 && <div className="space-y-4"><Label>Tier<select className="mt-1 w-full rounded-md border bg-background p-2" value={form.tier} onChange={(e) => { const tier = e.target.value as Tier; setForm({ ...form, tier, modules: modulesForTier(tier) }); }}>{(["starter", "pro", "enterprise"] as const).map((t) => <option key={t} value={t}>{TIER_LABELS[t]}</option>)}</select></Label><p className="text-sm text-muted-foreground">Choosing a tier switches on its modules. Adjust individual modules below if this branch needs something different.</p>{MODULES.map((m) => <div key={m.key} className="flex items-center justify-between gap-3 border-b py-2"><Label htmlFor={`module-${m.key}`}>{m.label}</Label><Switch id={`module-${m.key}`} checked={form.modules[m.key]} onCheckedChange={(enabled) => setForm({ ...form, modules: { ...form.modules, [m.key]: enabled } })} /></div>)}</div>}
      {step === 2 && <div className="grid gap-4">{(["tax_pin", "currency", "website", "tagline"] as const).map((key) => <div key={key}><Label htmlFor={key} className="capitalize">{key.replace("_", " ")}</Label><Input id={key} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></div>)}</div>}
      {step === 3 && <div className="grid gap-4"><p className="text-sm text-muted-foreground">Name the person who will run this branch. They get the Facility Administrator role for this facility only. Leave the email empty to assign one later.</p>
        <div><Label htmlFor="branch-admin-email">Administrator email</Label><Input id="branch-admin-email" type="email" maxLength={255} autoComplete="off" value={form.admin_email} onChange={(e) => setForm({ ...form, admin_email: e.target.value })} /></div>
        <div><Label htmlFor="branch-admin-name">Administrator full name</Label><Input id="branch-admin-name" maxLength={120} value={form.admin_name} onChange={(e) => setForm({ ...form, admin_name: e.target.value })} /></div>
        <div><Label htmlFor="branch-admin-password">Temporary password</Label><div className="mt-1 flex gap-2"><Input id="branch-admin-password" className="font-mono" maxLength={72} autoComplete="new-password" value={form.admin_password} onChange={(e) => setForm({ ...form, admin_password: e.target.value })} /><Button type="button" variant="outline" onClick={() => setForm({ ...form, admin_password: newTemporaryPassword() })}><KeyRound /> Generate</Button></div><p className="mt-1 text-xs text-muted-foreground">Needed only when this email has no account yet (at least 12 characters). An existing account keeps its own password.</p></div>
      </div>}
      <DialogFooter><Button variant="outline" onClick={() => step ? setStep(step - 1) : setOpen(false)}>{step ? "Back" : "Cancel"}</Button>{step < lastStep ? <Button disabled={form.name.trim().length < 2 || !/^[A-Z0-9-]{2,20}$/.test(form.code)} onClick={() => setStep(step + 1)}>Next</Button> : <Button disabled={persist.isPending || !adminStepValid} onClick={() => persist.mutate()}>{persist.isPending ? "Saving…" : "Save facility"}</Button>}</DialogFooter>
    </DialogContent></Dialog>
    <Dialog open={!!staffBranch} onOpenChange={(o) => !o && setStaffBranch(null)}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>Staff · {staffBranch?.name}</DialogTitle></DialogHeader>{users.isLoading || members.isLoading ? <p>Loading staff…</p> : users.error || members.error ? <p role="alert" className="text-destructive">Unable to load staff.</p> : <div className="space-y-4">{members.data?.map((m) => <div key={m.user_id} className="flex items-center justify-between gap-2 border-b pb-2"><div className="min-w-0"><p className="truncate">{staff.find((u) => u.id === m.user_id)?.profile?.full_name ?? staff.find((u) => u.id === m.user_id)?.email ?? "Staff member"}</p><p className="text-xs text-muted-foreground">{m.role ?? "Existing roles"}</p></div><Button variant="ghost" size="sm" disabled={staffMutation.isPending} onClick={() => staffMutation.mutate({ userId: m.user_id, role: m.role ?? "", remove: true })}>Remove</Button></div>)}<Label>Staff member<select className="mt-1 w-full rounded-md border bg-background p-2" value={staffId} onChange={(e) => { setStaffId(e.target.value); setStaffRole(""); }}><option value="">Select staff</option>{staff.map((u) => <option key={u.id} value={u.id}>{u.profile?.full_name ?? u.email}</option>)}</select></Label><Label>Facility role<select className="mt-1 w-full rounded-md border bg-background p-2" value={staffRole} onChange={(e) => setStaffRole(e.target.value)}><option value="">Select role</option>{roles.map((r) => <option key={r}>{r}</option>)}</select></Label><Button disabled={!staffId || !staffRole || staffMutation.isPending} onClick={() => staffMutation.mutate({ userId: staffId, role: staffRole })}>Assign staff</Button>
      <form className="grid gap-3 border-t pt-4" onSubmit={(e) => { e.preventDefault(); adminMutation.mutate(); }}>
        <div><h3 className="font-medium">Add a facility administrator</h3><p className="text-xs text-muted-foreground">Creates the login when this email has no account yet, then shows the sign-in details to share.</p></div>
        <div><Label htmlFor="staff-admin-email">Administrator email</Label><Input id="staff-admin-email" type="email" required maxLength={255} autoComplete="off" value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} /></div>
        <div><Label htmlFor="staff-admin-name">Administrator full name</Label><Input id="staff-admin-name" required maxLength={120} value={adminForm.fullName} onChange={(e) => setAdminForm({ ...adminForm, fullName: e.target.value })} /></div>
        <div><Label htmlFor="staff-admin-password">Temporary password</Label><div className="mt-1 flex gap-2"><Input id="staff-admin-password" className="font-mono" maxLength={72} autoComplete="new-password" value={adminForm.password} onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })} /><Button type="button" variant="outline" onClick={() => setAdminForm({ ...adminForm, password: newTemporaryPassword() })}><KeyRound /> Generate</Button></div><p className="mt-1 text-xs text-muted-foreground">Needed only for a new account (at least 12 characters). An existing account keeps its own password.</p></div>
        <Button type="submit" variant="outline" disabled={adminMutation.isPending || !validAdmin(adminForm)}>{adminMutation.isPending ? "Adding…" : "Add administrator"}</Button>
      </form></div>}</DialogContent></Dialog>
    <Dialog open={!!login} onOpenChange={(o) => !o && setLogin(null)}><DialogContent className="max-h-[85vh] overflow-y-auto">{login && <>
      <DialogHeader><DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-primary" /> Administrator login created</DialogTitle><DialogDescription>Keep these details for {login.fullName}. The password is not shown again after you close this window.</DialogDescription></DialogHeader>
      <LoginDetailsCard details={login} />
      <DialogFooter><Button type="button" variant="outline" onClick={() => setLogin(null)}>Done</Button></DialogFooter>
    </>}</DialogContent></Dialog>
  </div>;
}