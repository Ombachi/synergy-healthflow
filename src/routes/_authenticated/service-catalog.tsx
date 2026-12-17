import { createFileRoute } from "@tanstack/react-router";
import { Pager, usePager } from "@/components/pager";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Receipt, Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { RoleGate } from "@/components/role-gate";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SERVICE_DEPARTMENTS, departmentLabel, departmentOf } from "@/lib/service-departments";
import { kesToCents } from "@/lib/money";

export const Route = createFileRoute("/_authenticated/service-catalog")({
  head: () => ({ meta: [{ title: "Service Catalog — Litu Vault" }, { name: "description", content: "Service Catalog workspace in Litu Vault, scoped to your active facility." }, { property: "og:title", content: "Service Catalog — Litu Vault" }, { property: "og:description", content: "Service Catalog workspace in Litu Vault, scoped to your active facility." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <RoleGate path="/service-catalog"><ServiceCatalogPage /></RoleGate>,
});

interface Service {
  id: string; code: string; name: string; category: string; unit_price_cents: number; active: boolean;
}

function ServiceCatalogPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Service | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ code: "", name: "", category: "consultation", unit_price: "" });

  const list = useQuery({
    queryKey: ["service-catalog"],
    queryFn: async () => {
      const { data, error } = await supabase.from("service_catalog" as never).select("*").order("category").order("name");
      if (error) throw error;
      return (data as unknown as Service[]) ?? [];
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        category: form.category,
        unit_price_cents: kesToCents(form.unit_price),
      };
      if (!payload.code || !payload.name) throw new Error("Code and name required");
      if (payload.unit_price_cents === null) throw new Error("Enter the price in KES, for example 1500");
      if (editing) {
        const { error } = await supabase.from("service_catalog" as never).update(payload as never).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("service_catalog" as never).insert(payload as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      setOpen(false); setEditing(null); setForm({ code: "", name: "", category: "consultation", unit_price: "" });
      qc.invalidateQueries({ queryKey: ["service-catalog"] });
      toast.success("Saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Deletes a service outright; one that bills or orders still point to is switched off instead, so past invoices keep their line.
  const remove = useMutation({
    mutationFn: async (s: Service): Promise<"deleted" | "deactivated"> => {
      const del = await supabase.from("service_catalog" as never).delete().eq("id", s.id).select("id");
      if (!del.error && (del.data as unknown[] | null)?.length) return "deleted";
      if (del.error && del.error.code !== "23503") throw new Error(del.error.message);
      const off = await supabase.from("service_catalog" as never).update({ active: false } as never).eq("id", s.id).select("id");
      if (off.error) throw new Error(off.error.message);
      if (!(off.data as unknown[] | null)?.length) throw new Error("You do not have permission to remove this service.");
      return "deactivated";
    },
    onSuccess: (outcome) => {
      qc.invalidateQueries({ queryKey: ["service-catalog"] });
      toast.success(outcome === "deleted" ? "Service deleted" : "This service is already used on bills, so it was switched off instead of deleted.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggleActive = useMutation({
    mutationFn: async (s: Service) => {
      const { error } = await supabase.from("service_catalog" as never)
        .update({ active: !s.active } as never).eq("id", s.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["service-catalog"] }),
  });

  function openEdit(s: Service) {
    setEditing(s);
    setForm({ code: s.code, name: s.name, category: s.category, unit_price: String(s.unit_price_cents / 100) });
    setOpen(true);
  }
  function openNew(category: string = "consultation") {
    setEditing(null);
    setForm({ code: "", name: "", category, unit_price: "" });
    setOpen(true);
  }

  const pager = usePager(list.data ?? [], 50); // Larger page for catalog
  const grouped = (pager.slice).reduce<Record<string, Service[]>>((acc, s) => {
    (acc[departmentOf(s.category)] ??= []).push(s); return acc;
  }, {});
  // An older category that is not one of the departments stays selectable, so opening and saving a service never changes it silently.
  const departmentOptions = SERVICE_DEPARTMENTS.some((d) => d.value === form.category)
    ? SERVICE_DEPARTMENTS.map((d) => ({ value: d.value as string, label: d.label as string }))
    : [...SERVICE_DEPARTMENTS.map((d) => ({ value: d.value as string, label: d.label as string })), { value: form.category, label: departmentLabel(form.category) }];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold"><Receipt className="h-6 w-6 text-primary" /> Service catalog</h1>
          <p className="text-sm text-muted-foreground">Billable services and unit prices used for invoicing.</p>
        </div>
        <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditing(null); }}>
          <DialogTrigger asChild><Button onClick={() => openNew()}><Plus className="h-4 w-4" /> New service</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>{editing ? "Edit" : "Add"} service</DialogTitle></DialogHeader>
            <div className="space-y-2">
              <div><Label>Code</Label><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} disabled={!!editing} /></div>
              <div><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label htmlFor="svc-dept">Department</Label>
                  <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                    <SelectTrigger id="svc-dept"><SelectValue placeholder="Choose department" /></SelectTrigger>
                    <SelectContent>{departmentOptions.map((d) => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label htmlFor="svc-price">Unit price (KES)</Label><Input id="svc-price" type="number" min={0} step="0.01" placeholder="e.g. 1500" value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: e.target.value })} /></div>
              </div>
            </div>
            <DialogFooter><Button onClick={() => save.mutate()} disabled={save.isPending}>Save</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="space-y-6">
        {Object.entries(grouped).map(([cat, items]) => (
        <div key={cat} className="rounded-lg border bg-card">
          <div className="flex items-center justify-between gap-2 border-b p-3 font-medium">
            <span>{departmentLabel(cat)}</span>
            <Button size="sm" variant="ghost" onClick={() => { openNew(cat === "general" ? "consultation" : cat); }}><Plus className="h-3 w-3" /> Add service</Button>
          </div>
          <div className="divide-y">
            {items.map((s) => (
              <div key={s.id} className="grid grid-cols-12 items-center gap-2 p-3 text-sm">
                <div className="col-span-3 font-mono text-primary">{s.code}</div>
                <div className="col-span-4">{s.name}</div>
                <div className="col-span-2 text-right font-medium">KES {(s.unit_price_cents / 100).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</div>
                <div className="col-span-3 flex justify-end gap-1">
                  <Button size="sm" variant="ghost" aria-label={`Edit ${s.name}`} onClick={() => openEdit(s)}><Pencil className="h-3 w-3" /></Button>
                  <Button size="sm" variant={s.active ? "outline" : "secondary"} onClick={() => toggleActive.mutate(s)}>
                    {s.active ? "Active" : "Inactive"}
                  </Button>
                  <Button size="sm" variant="ghost" className="text-destructive" aria-label={`Delete ${s.name}`} disabled={remove.isPending}
                    onClick={() => { if (window.confirm(`Delete "${s.name}" from the service catalog? If it is already used on bills it will be switched off instead.`)) remove.mutate(s); }}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
        <Pager {...pager} label="services" />
      </div>
    </div>
  );
}
