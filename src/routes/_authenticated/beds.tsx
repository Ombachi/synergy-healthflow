import { closeDoctorQueueForAdmission } from "@/lib/visit-queue";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BedDouble, Plus, ArrowRightLeft, LogOut as LogOutIcon, Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RoleGate } from "@/components/role-gate";
import { useFacility } from "@/components/facility-context";
import { operationalScope } from "@/lib/facility-scope";
import { wardDeleteBlocker } from "@/lib/ward-rules";

export const Route = createFileRoute("/_authenticated/beds")({
  head: () => ({ meta: [{ title: "Beds — Litu Vault" }, { name: "description", content: "Beds workspace in Litu Vault, scoped to your active facility." }, { property: "og:title", content: "Beds — Litu Vault" }, { property: "og:description", content: "Beds workspace in Litu Vault, scoped to your active facility." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <RoleGate path="/beds"><BedsPage /></RoleGate>,
});

interface Ward { id: string; name: string; code: string | null; department: string | null; notes?: string | null; daily_bed_rate_cents: number | null }
interface Bed { id: string; ward_id: string; code: string; status: string }
interface Patient { id: string; full_name: string; medical_record_number: string | null }
interface Admission { id: string; patient_id: string; bed_id: string | null; admitted_at: string; status: string; admission_reason: string | null }


function BedsPage() {
  const qc = useQueryClient();
  const { user, hasAnyRole } = useAuth();
  const { activeFacility } = useFacility();
  const facilityId = activeFacility.id;
  const isAdmin = hasAnyRole(["admin", "facility_admin"]);
  const [rateDraft, setRateDraft] = useState<Record<string, string>>({});
  const [wardOpen, setWardOpen] = useState(false);
  const [wardForm, setWardForm] = useState({ name: "", code: "", department: "" });
  const [bedOpen, setBedOpen] = useState(false);
  const [bedForm, setBedForm] = useState({ ward_id: "", code: "" });
  const [transferFor, setTransferFor] = useState<Admission | null>(null);
  const [transferTo, setTransferTo] = useState("");
  const [editWard, setEditWard] = useState<Ward | null>(null);
  const [editForm, setEditForm] = useState({ name: "", code: "", department: "", notes: "" });

  const wards = useQuery({ queryKey:["wards"], queryFn: async () => {
    const { data } = await supabase.from("wards" as never).select("*").order("name");
    return (data as unknown as Ward[]) ?? [];
  }});
  const beds = useQuery({ queryKey:["beds"], queryFn: async () => {
    const { data } = await supabase.from("beds" as never).select("*").order("code");
    return (data as unknown as Bed[]) ?? [];
  }});
  const admissions = useQuery({ queryKey:["admissions", facilityId], queryFn: async () => {
    const { data } = await operationalScope("admissions", facilityId, "*").eq("status","active").order("admitted_at",{ ascending: false });
    return (data as unknown as Admission[]) ?? [];
  }});
  const pIds = Array.from(new Set((admissions.data ?? []).map(a => a.patient_id)));
  const admPatients = useQuery({ queryKey:["adm-patients", pIds.join(",")], enabled: pIds.length>0, queryFn: async () => {
    const { data } = await supabase.from("patients" as never).select("id, full_name, medical_record_number").in("id", pIds as never);
    return (data as unknown as Patient[]) ?? [];
  }});
  const createWard = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("wards" as never).insert({ name: wardForm.name, code: wardForm.code || null, department: wardForm.department || null } as never);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Ward created"); setWardOpen(false); setWardForm({name:"",code:"",department:""}); qc.invalidateQueries({queryKey:["wards"]}); },
    onError: (e: Error) => toast.error(e.message),
  });
  const createBed = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("beds" as never).insert({ ward_id: bedForm.ward_id, code: bedForm.code } as never);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Bed added"); setBedOpen(false); setBedForm({ward_id:"",code:""}); qc.invalidateQueries({queryKey:["beds"]}); },
    onError: (e: Error) => toast.error(e.message),
  });
  const updateWard = useMutation({
    mutationFn: async () => {
      if (!editWard) return;
      const { error } = await supabase.from("wards" as never).update({
        name: editForm.name.trim(), code: editForm.code.trim() || null,
        department: editForm.department.trim() || null, notes: editForm.notes.trim() || null,
      } as never).eq("id", editWard.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Ward updated"); setEditWard(null); qc.invalidateQueries({ queryKey: ["wards"] }); qc.invalidateQueries({ queryKey: ["wards-with-availability"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  // Checks the ward's beds afresh at the moment of deleting, so a patient admitted a minute ago still blocks it.
  const deleteWard = useMutation({
    mutationFn: async (ward: Ward) => {
      const bedRows = await supabase.from("beds" as never).select("id, status").eq("ward_id", ward.id);
      if (bedRows.error) throw new Error(bedRows.error.message);
      const wardBeds = (bedRows.data as unknown as { id: string; status: string | null }[]) ?? [];
      let inUse: (string | null)[] = [];
      if (wardBeds.length) {
        const active = await supabase.from("admissions" as never).select("bed_id").eq("status", "active").in("bed_id", wardBeds.map((b) => b.id) as never);
        if (active.error) throw new Error(active.error.message);
        inUse = ((active.data as unknown as { bed_id: string | null }[]) ?? []).map((a) => a.bed_id);
      }
      const blocker = wardDeleteBlocker(wardBeds, inUse);
      if (blocker) throw new Error(`${ward.name} cannot be deleted: ${blocker}`);
      const history = "This ward has past admission or transfer records, so it cannot be deleted. Its beds can stay empty instead.";
      if (wardBeds.length) {
        const delBeds = await supabase.from("beds" as never).delete().eq("ward_id", ward.id).select("id");
        if (delBeds.error) throw new Error(delBeds.error.code === "23503" ? history : delBeds.error.message);
        if (((delBeds.data as unknown[] | null)?.length ?? 0) < wardBeds.length) throw new Error("You do not have permission to delete this ward's beds.");
      }
      const delWard = await supabase.from("wards" as never).delete().eq("id", ward.id).select("id");
      if (delWard.error) throw new Error(delWard.error.code === "23503" ? history : delWard.error.message);
      if (!(delWard.data as unknown[] | null)?.length) throw new Error("You do not have permission to delete this ward.");
    },
    onSuccess: () => { toast.success("Ward deleted"); },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => { qc.invalidateQueries({ queryKey: ["wards"] }); qc.invalidateQueries({ queryKey: ["beds"] }); qc.invalidateQueries({ queryKey: ["wards-with-availability"] }); },
  });
  const saveRate = useMutation({
    mutationFn: async ({ wardId, cents }: { wardId: string; cents: number }) => {
      const { error } = await supabase.from("wards" as never).update({ daily_bed_rate_cents: cents } as never).eq("id", wardId);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Daily bed rate updated"); qc.invalidateQueries({ queryKey: ["wards"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const discharge = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("admissions" as never).update({ status:"discharged", discharged_at: new Date().toISOString(), discharged_by: user?.id } as never).eq("id", id);
      if (error) throw error;
      await closeDoctorQueueForAdmission(id, user?.id);
    },
    onSuccess: () => { toast.success("Discharged"); qc.invalidateQueries({queryKey:["admissions"]}); qc.invalidateQueries({queryKey:["beds"]}); qc.invalidateQueries({queryKey:["inpatients"]}); },
    onError: (e: Error) => toast.error(e.message),
  });
  const transfer = useMutation({
    mutationFn: async () => {
      if (!transferFor) return;
      const { error: ie } = await supabase.from("bed_transfers" as never).insert({
        admission_id: transferFor.id, from_bed_id: transferFor.bed_id, to_bed_id: transferTo, transferred_by: user?.id,
      } as never);
      if (ie) throw ie;
      const { error } = await supabase.from("admissions" as never).update({ bed_id: transferTo } as never).eq("id", transferFor.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Transferred"); setTransferFor(null); setTransferTo("");
      qc.invalidateQueries({queryKey:["admissions"]}); qc.invalidateQueries({queryKey:["beds"]}); qc.invalidateQueries({queryKey:["inpatients"]}); },
    onError: (e: Error) => toast.error(e.message),
  });

  const freeBeds = (beds.data ?? []).filter(b => b.status === "free");
  const bedByWard = (wid: string) => (beds.data ?? []).filter(b => b.ward_id === wid);
  const admByBed = (bid: string) => admissions.data?.find(a => a.bed_id === bid);
  const pName = (id: string) => admPatients.data?.find(p => p.id === id)?.full_name ?? id.slice(0,8);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold flex items-center gap-2"><BedDouble className="h-6 w-6"/> Wards & beds</h1>
          <p className="text-sm text-muted-foreground">Ward census and bed status. Doctors admit patients from the consultation screen.</p>
        </div>
        <div className="flex gap-2">
          <Dialog open={wardOpen} onOpenChange={setWardOpen}>
            <DialogTrigger asChild><Button variant="outline" size="sm"><Plus className="mr-1 h-4 w-4"/>Ward</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New ward</DialogTitle></DialogHeader>
              <div className="grid gap-3">
                <div><Label>Name</Label><Input value={wardForm.name} onChange={e=>setWardForm(f=>({...f,name:e.target.value}))} /></div>
                <div><Label>Code</Label><Input value={wardForm.code} onChange={e=>setWardForm(f=>({...f,code:e.target.value}))} /></div>
                <div><Label>Department</Label><Input value={wardForm.department} onChange={e=>setWardForm(f=>({...f,department:e.target.value}))} /></div>
              </div>
              <DialogFooter><Button onClick={()=>createWard.mutate()} disabled={!wardForm.name}>Create</Button></DialogFooter>
            </DialogContent>
          </Dialog>
          <Dialog open={bedOpen} onOpenChange={setBedOpen}>
            <DialogTrigger asChild><Button variant="outline" size="sm"><Plus className="mr-1 h-4 w-4"/>Bed</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New bed</DialogTitle></DialogHeader>
              <div className="grid gap-3">
                <div><Label>Ward</Label>
                  <Select value={bedForm.ward_id} onValueChange={v=>setBedForm(f=>({...f,ward_id:v}))}>
                    <SelectTrigger><SelectValue placeholder="Choose ward"/></SelectTrigger>
                    <SelectContent>{(wards.data??[]).map(w=><SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label>Code</Label><Input value={bedForm.code} onChange={e=>setBedForm(f=>({...f,code:e.target.value}))} placeholder="e.g. A-01"/></div>
              </div>
              <DialogFooter><Button onClick={()=>createBed.mutate()} disabled={!bedForm.ward_id || !bedForm.code}>Create</Button></DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(wards.data ?? []).map(w => {
          const wb = bedByWard(w.id);
          const occ = wb.filter(b=>b.status==="occupied").length;
          return (
            <Card key={w.id}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-base">
                  <span className="min-w-0 truncate">{w.name}{w.code ? <span className="text-muted-foreground"> · {w.code}</span> : null}</span>
                  <span className="flex shrink-0 items-center gap-1 text-sm text-muted-foreground">
                    {occ}/{wb.length} occupied
                    {isAdmin && (
                      <Button size="sm" variant="ghost" className="h-7 px-2" aria-label={`Edit ${w.name}`}
                        onClick={() => { setEditWard(w); setEditForm({ name: w.name, code: w.code ?? "", department: w.department ?? "", notes: w.notes ?? "" }); }}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                    )}
                    {isAdmin && (
                      <Button size="sm" variant="ghost" className="h-7 px-2 text-destructive" aria-label={`Delete ${w.name}`} disabled={deleteWard.isPending}
                        onClick={() => {
                          const blocker = wardDeleteBlocker(wb, (admissions.data ?? []).map((a) => a.bed_id));
                          if (blocker) { toast.error(`${w.name} cannot be deleted: ${blocker}`); return; }
                          if (window.confirm(`Delete ${w.name}${wb.length ? ` and its ${wb.length} empty bed${wb.length === 1 ? "" : "s"}` : ""}? This cannot be undone.`)) deleteWard.mutate(w);
                        }}>
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </Button>
                    )}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-4 gap-2">
                  {wb.map(b => {
                    const a = admByBed(b.id);
                    const color = b.status==="occupied"?"bg-rose-100 border-rose-300":b.status==="cleaning"?"bg-amber-100 border-amber-300":b.status==="blocked"?"bg-stone-200 border-stone-400":"bg-emerald-50 border-emerald-300";
                    return (
                      <div key={b.id} className={`rounded border p-2 text-center text-xs ${color}`}>
                        <div className="font-semibold">{b.code}</div>
                        <div className="capitalize text-muted-foreground">{b.status}</div>
                        {a && (
                          <>
                            <div className="mt-1 truncate" title={pName(a.patient_id)}>{pName(a.patient_id)}</div>
                            <div className="mt-1 flex gap-1">
                              <Button size="sm" variant="ghost" className="h-6 px-1" title="Transfer" onClick={()=>setTransferFor(a)}><ArrowRightLeft className="h-3 w-3"/></Button>
                              <Button size="sm" variant="ghost" className="h-6 px-1" title="Discharge" onClick={()=>discharge.mutate(a.id)}><LogOutIcon className="h-3 w-3"/></Button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                  {wb.length === 0 && <p className="col-span-4 text-xs text-muted-foreground">No beds — add some.</p>}
                </div>
                <div className="mt-3 flex items-center gap-2 border-t pt-3 text-xs">
                  <span className="text-muted-foreground">Daily bed rate (KES)</span>
                  {isAdmin ? (
                    <>
                      <Input
                        className="h-7 w-24 text-xs"
                        type="number"
                        min={0}
                        value={rateDraft[w.id] ?? String(((w.daily_bed_rate_cents ?? 0) / 100))}
                        onChange={(e) => setRateDraft({ ...rateDraft, [w.id]: e.target.value })}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7"
                        onClick={() => saveRate.mutate({ wardId: w.id, cents: Math.round(parseFloat(rateDraft[w.id] ?? String((w.daily_bed_rate_cents ?? 0) / 100)) * 100) || 0 })}
                      >
                        Save
                      </Button>
                    </>
                  ) : (
                    <span className="font-medium">{((w.daily_bed_rate_cents ?? 0) / 100).toLocaleString("en-GB")}</span>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
        {(wards.data ?? []).length===0 && <p className="text-sm text-muted-foreground">No wards yet. Create one to get started.</p>}
      </div>

      <Dialog open={!!editWard} onOpenChange={(o) => { if (!o) setEditWard(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit ward</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div><Label htmlFor="ward-edit-name">Name</Label><Input id="ward-edit-name" value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} /></div>
            <div><Label htmlFor="ward-edit-code">Code</Label><Input id="ward-edit-code" value={editForm.code} onChange={(e) => setEditForm((f) => ({ ...f, code: e.target.value }))} /></div>
            <div><Label htmlFor="ward-edit-dept">Department</Label><Input id="ward-edit-dept" value={editForm.department} onChange={(e) => setEditForm((f) => ({ ...f, department: e.target.value }))} /></div>
            <div><Label htmlFor="ward-edit-notes">Notes</Label><Textarea id="ward-edit-notes" rows={3} value={editForm.notes} onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))} /></div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditWard(null)}>Cancel</Button>
            <Button onClick={() => updateWard.mutate()} disabled={!editForm.name.trim() || updateWard.isPending}>{updateWard.isPending ? "Saving…" : "Save changes"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!transferFor} onOpenChange={(o)=>{ if (!o) { setTransferFor(null); setTransferTo(""); }}}>
        <DialogContent>
          <DialogHeader><DialogTitle>Transfer {transferFor && pName(transferFor.patient_id)}</DialogTitle></DialogHeader>
          <Select value={transferTo} onValueChange={setTransferTo}>
            <SelectTrigger><SelectValue placeholder="Choose free bed"/></SelectTrigger>
            <SelectContent>{freeBeds.map(b=>{ const w = wards.data?.find(w=>w.id===b.ward_id); return <SelectItem key={b.id} value={b.id}>{w?.name} · {b.code}</SelectItem>; })}</SelectContent>
          </Select>
          <DialogFooter><Button disabled={!transferTo} onClick={()=>transfer.mutate()}>Transfer</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
