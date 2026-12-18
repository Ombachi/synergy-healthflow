import { createFileRoute } from "@tanstack/react-router";
import { STOCK_CATEGORIES } from "@/lib/stock-category";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Pager, usePager } from "@/components/pager";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useFacility } from "@/components/facility-context";
import { requireFacilityId } from "@/lib/facility-filter";
import { ReorderAutomation } from "@/components/reorder-automation";

export const Route = createFileRoute("/_authenticated/inventory")({
  head: () => ({ meta: [{ title: "Inventory — Litu Vault" }, { name: "description", content: "Inventory workspace in Litu Vault, scoped to your active facility." }, { property: "og:title", content: "Inventory — Litu Vault" }, { property: "og:description", content: "Inventory workspace in Litu Vault, scoped to your active facility." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Inventory,
});

interface Item {
  id: string;
  name: string;
  sku: string | null;
  category: string | null;
  quantity: number;
  reorder_threshold: number;
  supplier: string | null;
  unit_price_cents: number;
  facility_id: string | null;
}

interface FormState { name: string; sku: string; category: string; supplier: string; quantity: string; reorder_threshold: string; price: string }
const EMPTY: FormState = { name: "", sku: "", category: "", supplier: "", quantity: "0", reorder_threshold: "10", price: "0" };

function toForm(i: Item): FormState {
  return {
    name: i.name, sku: i.sku ?? "", category: i.category ?? "", supplier: i.supplier ?? "",
    quantity: String(i.quantity), reorder_threshold: String(i.reorder_threshold), price: (i.unit_price_cents / 100).toFixed(2),
  };
}

function Inventory() {
  const qc = useQueryClient();
  const { user, hasAnyRole } = useAuth();
  const { activeFacility } = useFacility();
  const facilityId = activeFacility.id;
  const canWrite = hasAnyRole(["admin", "facility_admin", "store_keeper"]);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [removing, setRemoving] = useState<Item | null>(null);

  const list = useQuery({
    queryKey: ["inventory_items", facilityId],
    queryFn: async () => {
      const id = requireFacilityId(facilityId);
      const { data, error } = await supabase.from("inventory_items" as never)
        .select("id, name, sku, category, quantity, reorder_threshold, supplier, unit_price_cents, facility_id")
        .or(`facility_id.eq.${id},facility_id.is.null`)
        .order("name");
      if (error) throw error;
      return (data as unknown as Item[]) ?? [];
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = list.data ?? [];
    if (!q) return rows;
    return rows.filter((r) => [r.name, r.sku, r.category, r.supplier].some((v) => String(v ?? "").toLowerCase().includes(q)));
  }, [list.data, search]);
  const pager = usePager(filtered, 25);

  const openEditor = (target: Item | "new") => {
    setEditing(target);
    setForm(target === "new" ? EMPTY : toForm(target));
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Item name is required");
      if (!form.category.trim()) throw new Error("Choose a category. Medicines go under Pharmaceutical.");
      const quantity = Number(form.quantity);
      const threshold = Number(form.reorder_threshold);
      const price = Number(form.price);
      if (!Number.isFinite(quantity) || quantity < 0) throw new Error("Quantity cannot be negative");
      if (!Number.isFinite(threshold) || threshold < 0) throw new Error("Reorder level cannot be negative");
      if (!Number.isFinite(price) || price < 0) throw new Error("Price cannot be negative");
      const values = {
        name: form.name.trim(), sku: form.sku.trim() || null, category: form.category.trim() || null,
        supplier: form.supplier.trim() || null, quantity: Math.round(quantity), reorder_threshold: Math.round(threshold),
        unit_price_cents: Math.round(price * 100),
      };
      if (editing === "new") {
        const { error } = await supabase.from("inventory_items" as never)
          .insert({ ...values, facility_id: requireFacilityId(facilityId), created_by: user?.id ?? null } as never);
        if (error) throw error;
        return;
      }
      if (!editing) return;
      const { error } = await supabase.from("inventory_items" as never).update(values as never).eq("id", editing.id);
      if (error) throw error;
      const change = values.quantity - editing.quantity;
      if (change !== 0) {
        // Stock corrections stay traceable in the movement history.
        const { error: mErr } = await supabase.from("inventory_movements" as never).insert({
          inventory_item_id: editing.id, change, reason: "Manual stock adjustment", by_user: user?.id ?? null,
        } as never);
        if (mErr) toast.warning("Item saved, but the stock adjustment could not be logged.");
      }
    },
    onSuccess: () => {
      toast.success(editing === "new" ? "Item added" : "Item updated");
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["inventory_items"] });
      qc.invalidateQueries({ queryKey: ["pharm-inv"] });
      qc.invalidateQueries({ queryKey: ["refill-inv"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (item: Item) => {
      const { error } = await supabase.from("inventory_items" as never).delete().eq("id", item.id);
      if (error) throw new Error(/foreign key|violates/i.test(error.message)
        ? "This item has stock history, so it cannot be deleted. Set its quantity to 0 instead."
        : error.message);
    },
    onSuccess: () => { toast.success("Item deleted"); setRemoving(null); qc.invalidateQueries({ queryKey: ["inventory_items"] }); },
    onError: (e: Error) => { toast.error(e.message); setRemoving(null); },
  });

  const field = (key: keyof FormState, label: string, type = "text") => (
    <div>
      <Label htmlFor={`inv-${key}`}>{label}</Label>
      <Input id={`inv-${key}`} type={type} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </div>
  );

  return (
    <div className="space-y-6">
      <ReorderAutomation />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">Inventory</h1>
          <p className="text-sm text-muted-foreground">Stock, prices, reorder levels and suppliers for {activeFacility.name}.</p>
        </div>
        {canWrite && <Button onClick={() => openEditor("new")}><Plus className="h-4 w-4" /> Add item</Button>}
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input className="pl-8" placeholder="Search item, SKU, category or supplier…" value={search}
          onChange={(e) => { setSearch(e.target.value); pager.setPage(1); }} />
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-2">Item</th><th className="px-4 py-2">SKU</th><th className="px-4 py-2">Category</th>
              <th className="px-4 py-2">Qty</th><th className="px-4 py-2">Reorder at</th><th className="px-4 py-2">Price (KES)</th>
              <th className="px-4 py-2">Supplier</th>{canWrite && <th className="px-4 py-2" />}
            </tr>
          </thead>
          <tbody>
            {list.isLoading && <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">Loading…</td></tr>}
            {list.isError && <tr><td colSpan={8} className="p-6 text-center text-destructive">Inventory could not be loaded.</td></tr>}
            {!list.isLoading && !list.isError && filtered.length === 0 && (
              <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">{search ? "No items match your search." : "No stock items yet."}</td></tr>
            )}
            {pager.slice.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-4 py-2 font-medium">{r.name}</td>
                <td className="px-4 py-2">{r.sku ?? "—"}</td>
                <td className="px-4 py-2">{r.category ?? "—"}</td>
                <td className={`px-4 py-2 ${r.quantity <= r.reorder_threshold ? "font-semibold text-destructive" : ""}`}>{r.quantity}</td>
                <td className="px-4 py-2">{r.reorder_threshold}</td>
                <td className="px-4 py-2">{(r.unit_price_cents / 100).toFixed(2)}</td>
                <td className="px-4 py-2">{r.supplier ?? "—"}</td>
                {canWrite && (
                  <td className="px-4 py-2">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" aria-label={`Edit ${r.name}`} onClick={() => openEditor(r)}><Pencil className="h-4 w-4" /></Button>
                      <Button size="sm" variant="ghost" aria-label={`Delete ${r.name}`} onClick={() => setRemoving(r)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <Pager {...pager} label="items" />
      </div>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === "new" ? "Add stock item" : "Edit stock item"}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">{field("name", "Item name")}</div>
            {field("sku", "SKU")}
            <div>
              <Label htmlFor="inv-category">Category</Label>
              <select id="inv-category" className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="">Select category…</option>
                {STOCK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                {form.category && !STOCK_CATEGORIES.includes(form.category) && <option value={form.category}>{form.category}</option>}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">Medicines must be Pharmaceutical to appear in Pharmacy.</p>
            </div>
            {field("supplier", "Supplier")}
            {field("price", "Unit price (KES)", "number")}
            {field("quantity", "Quantity in stock", "number")}
            {field("reorder_threshold", "Reorder level", "number")}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save item"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>This removes the item from the store list. Use it for duplicates or items entered by mistake.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep item</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); if (removing) remove.mutate(removing); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
