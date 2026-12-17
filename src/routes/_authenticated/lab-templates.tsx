import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2, FlaskConical, Pencil } from "lucide-react";
import { kesToCents } from "@/lib/money";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/lab-templates")({
  head: () => ({ meta: [{ title: "Lab Templates — Litu Vault" }, { name: "description", content: "Lab Templates workspace in Litu Vault, scoped to your active facility." }, { property: "og:title", content: "Lab Templates — Litu Vault" }, { property: "og:description", content: "Lab Templates workspace in Litu Vault, scoped to your active facility." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: LabTemplatesPage,
});

interface Test { id: string; code: string; name: string; category: string | null; specimen: string | null; price: number | string | null }

/** Lab prices are kept in whole Kenyan Shillings. Returns null when the text is not a valid amount. */
function parseKesPrice(text: string): number | null {
  const cents = kesToCents(text);
  return cents === null ? null : cents / 100;
}
interface Tmpl {
  id: string; test_id: string; parameter_name: string; units: string | null;
  reference_range: string | null;
  reference_low: number | null; reference_high: number | null;
  critical_low: number | null; critical_high: number | null;
  input_type: string; select_options: string | null; display_order: number;
}

const EMPTY: Omit<Tmpl, "id" | "test_id"> = {
  parameter_name: "", units: "", reference_range: "",
  reference_low: null, reference_high: null, critical_low: null, critical_high: null,
  input_type: "numeric", select_options: "", display_order: 0,
};

function LabTemplatesPage() {
  const { roles } = useAuth();
  const qc = useQueryClient();
  const [selectedTest, setSelectedTest] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY });
  const [newOpen, setNewOpen] = useState(false);
  const [newTest, setNewTest] = useState({ name: "", code: "", category: "", specimen: "", price: "" });
  const [editOpen, setEditOpen] = useState(false);
  const [editTest, setEditTest] = useState({ name: "", category: "", specimen: "", price: "" });

  const tests = useQuery({
    queryKey: ["labtpl-tests"],
    queryFn: async () => {
      const { data, error } = await supabase.from("lab_tests_catalog" as never).select("id, code, name, category, specimen, price").order("name");
      if (error) throw error; return (data as unknown as Test[]) ?? [];
    },
  });

  const tmpl = useQuery({
    queryKey: ["labtpl", selectedTest],
    enabled: !!selectedTest,
    queryFn: async () => {
      const { data, error } = await supabase.from("lab_result_templates" as never)
        .select("*").eq("test_id", selectedTest!).order("display_order");
      if (error) throw error; return (data as unknown as Tmpl[]) ?? [];
    },
  });

  const add = useMutation({
    mutationFn: async () => {
      if (!selectedTest || !form.parameter_name.trim()) throw new Error("Parameter name required");
      const { error } = await supabase.from("lab_result_templates" as never).insert({
        test_id: selectedTest,
        parameter_name: form.parameter_name.trim(),
        units: form.units || null,
        reference_range: form.reference_range || null,
        reference_low: form.reference_low,
        reference_high: form.reference_high,
        critical_low: form.critical_low,
        critical_high: form.critical_high,
        input_type: form.input_type,
        select_options: form.select_options || null,
        display_order: tmpl.data?.length ?? 0,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      setForm({ ...EMPTY });
      qc.invalidateQueries({ queryKey: ["labtpl", selectedTest] });
      toast.success("Parameter added");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("lab_result_templates" as never).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["labtpl", selectedTest] }),
  });

  const removeAll = useMutation({
    mutationFn: async (testId: string) => {
      const { error } = await supabase.from("lab_result_templates" as never).delete().eq("test_id", testId);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["labtpl", selectedTest] }); toast.success("Template deleted"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const createTest = useMutation({
    mutationFn: async () => {
      const name = newTest.name.trim(); const code = newTest.code.trim().toUpperCase();
      if (!name || !code) throw new Error("Test name and code are required");
      const price = newTest.price.trim() === "" ? null : parseKesPrice(newTest.price);
      if (newTest.price.trim() !== "" && price === null) throw new Error("Enter the price in KES, for example 1500");
      const { data, error } = await supabase.from("lab_tests_catalog" as never).insert({
        name, code, category: newTest.category.trim() || null, specimen: newTest.specimen.trim() || null,
        price,
      } as never).select("id").single();
      if (error) throw error; return (data as unknown as { id: string }).id;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ["labtpl-tests"] });
      setSelectedTest(id); setNewOpen(false);
      setNewTest({ name: "", code: "", category: "", specimen: "", price: "" });
      toast.success("Lab template created — add its parameters");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateTest = useMutation({
    mutationFn: async () => {
      if (!selectedTest) throw new Error("Select a test first");
      const name = editTest.name.trim();
      if (!name) throw new Error("Test name is required");
      const price = parseKesPrice(editTest.price);
      if (price === null) throw new Error("Enter the price in KES, for example 1500");
      const { data, error } = await supabase.from("lab_tests_catalog" as never).update({
        name, category: editTest.category.trim() || null, specimen: editTest.specimen.trim() || null, price,
      } as never).eq("id", selectedTest).select("id");
      if (error) throw new Error(error.message);
      if (!(data as unknown[] | null)?.length) throw new Error("The test was not updated. You may not have permission to change the lab catalogue.");
    },
    onSuccess: () => {
      setEditOpen(false);
      qc.invalidateQueries({ queryKey: ["labtpl-tests"] });
      qc.invalidateQueries({ queryKey: ["lab-tests"] });
      toast.success("Test and price updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteTest = useMutation({
    mutationFn: async (testId: string) => {
      const { error } = await supabase.from("lab_tests_catalog" as never).delete().eq("id", testId);
      if (error) throw new Error(error.code === "23503" ? "This test is used by existing lab orders and cannot be deleted." : error.message);
    },
    onSuccess: () => { setSelectedTest(null); qc.invalidateQueries({ queryKey: ["labtpl-tests"] }); toast.success("Template deleted"); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!roles.includes("facility_admin")) return <p className="text-sm text-muted-foreground">Lab templates are managed by the facility administrator (lab director).</p>;

  const numOrNull = (s: string) => s.trim() === "" ? null : Number(s);
  const current = tests.data?.find((t) => t.id === selectedTest) ?? null;
  const priceOf = (t: Test) => Number(t.price ?? 0) || 0;
  const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><FlaskConical className="h-6 w-6 text-primary" /> Lab result templates</h1>
        <p className="text-sm text-muted-foreground">Define the parameter rows that lab scientists fill in for each test. Reference ranges drive automatic abnormal flagging.</p>
      </div>
        <Dialog open={newOpen} onOpenChange={setNewOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4" /> New lab template</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New lab template</DialogTitle></DialogHeader>
            <div className="grid gap-3">
              <div><Label htmlFor="nt-name">Test name</Label><Input id="nt-name" value={newTest.name} onChange={(e) => setNewTest({ ...newTest, name: e.target.value })} /></div>
              <div><Label htmlFor="nt-code">Code</Label><Input id="nt-code" value={newTest.code} onChange={(e) => setNewTest({ ...newTest, code: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="nt-cat">Category</Label><Input id="nt-cat" value={newTest.category} onChange={(e) => setNewTest({ ...newTest, category: e.target.value })} /></div>
                <div><Label htmlFor="nt-spec">Specimen</Label><Input id="nt-spec" value={newTest.specimen} onChange={(e) => setNewTest({ ...newTest, specimen: e.target.value })} /></div>
              </div>
              <div><Label htmlFor="nt-price">Price (KES)</Label><Input id="nt-price" type="number" min="0" placeholder="e.g. 1500" value={newTest.price} onChange={(e) => setNewTest({ ...newTest, price: e.target.value })} /></div>
            </div>
            <DialogFooter><Button onClick={() => createTest.mutate()} disabled={createTest.isPending}>Create template</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <div className="rounded-lg border bg-card">
          <div className="border-b p-3 text-sm font-medium">Tests</div>
          <div className="max-h-[60vh] overflow-auto">
            {tests.data?.map((t) => (
              <button key={t.id} onClick={() => setSelectedTest(t.id)}
                className={`flex w-full items-center justify-between border-b px-3 py-2 text-left text-sm hover:bg-accent/40 ${selectedTest === t.id ? "bg-accent" : ""}`}>
                <span className="min-w-0"><span className="block truncate">{t.name}</span><span className="text-xs text-muted-foreground">{t.code}</span></span>
                <span className={`shrink-0 text-xs ${priceOf(t) > 0 ? "text-muted-foreground" : "font-medium text-destructive"}`}>{priceOf(t) > 0 ? kes(priceOf(t)) : "No price"}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg border bg-card">
          {!selectedTest ? (
            <div className="p-6 text-sm text-muted-foreground">Select a test to manage its template.</div>
          ) : (
            <div className="p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 text-sm">
                  <div className="truncate font-medium">{current?.name ?? "Test"}</div>
                  <div className="text-xs text-muted-foreground">{current && priceOf(current) > 0 ? `Price ${kes(priceOf(current))}` : "No price set — patients are billed KES 0 for this test"}</div>
                </div>
                <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={!current}
                  onClick={() => { if (!current) return; setEditTest({ name: current.name, category: current.category ?? "", specimen: current.specimen ?? "", price: priceOf(current) > 0 ? String(priceOf(current)) : "" }); setEditOpen(true); }}>
                  <Pencil className="h-4 w-4" /> Edit test & price
                </Button>
                <Button variant="destructive" size="sm" disabled={removeAll.isPending || deleteTest.isPending || tmpl.isLoading}
                  onClick={() => {
                    if (tmpl.data?.length) { if (window.confirm("Delete every parameter row in this test template? This cannot be undone.")) removeAll.mutate(selectedTest); }
                    else if (window.confirm("This template has no parameters. Delete the test from the catalog? This cannot be undone.")) deleteTest.mutate(selectedTest);
                  }}>
                  Delete template
                </Button>
                </div>
              </div>
              <Dialog open={editOpen} onOpenChange={setEditOpen}>
                <DialogContent>
                  <DialogHeader><DialogTitle>Edit test & price</DialogTitle></DialogHeader>
                  <div className="grid gap-3">
                    <div><Label htmlFor="et-name">Test name</Label><Input id="et-name" value={editTest.name} onChange={(e) => setEditTest({ ...editTest, name: e.target.value })} /></div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><Label htmlFor="et-cat">Category</Label><Input id="et-cat" value={editTest.category} onChange={(e) => setEditTest({ ...editTest, category: e.target.value })} /></div>
                      <div><Label htmlFor="et-spec">Specimen</Label><Input id="et-spec" value={editTest.specimen} onChange={(e) => setEditTest({ ...editTest, specimen: e.target.value })} /></div>
                    </div>
                    <div><Label htmlFor="et-price">Price (KES)</Label><Input id="et-price" type="number" min="0" placeholder="e.g. 1500" value={editTest.price} onChange={(e) => setEditTest({ ...editTest, price: e.target.value })} /></div>
                    <p className="text-xs text-muted-foreground">The new price applies to tests ordered from now on. Bills already raised keep their amount.</p>
                  </div>
                  <DialogFooter>
                    <Button variant="ghost" onClick={() => setEditOpen(false)}>Cancel</Button>
                    <Button onClick={() => updateTest.mutate()} disabled={updateTest.isPending}>{updateTest.isPending ? "Saving…" : "Save changes"}</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              <div className="rounded-md border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/30 text-xs">
                    <tr>
                      <th className="p-2 text-left">Parameter</th>
                      <th className="p-2 text-left">Units</th>
                      <th className="p-2 text-left">Reference</th>
                      <th className="p-2 text-left">Critical</th>
                      <th className="p-2 text-left">Type</th>
                      <th className="p-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {(tmpl.data ?? []).length === 0 && (
                      <tr><td colSpan={6} className="p-3 text-center text-muted-foreground">No parameters defined yet.</td></tr>
                    )}
                    {tmpl.data?.map((r) => (
                      <tr key={r.id} className="border-t">
                        <td className="p-2 font-medium">{r.parameter_name}</td>
                        <td className="p-2">{r.units ?? "—"}</td>
                        <td className="p-2">{r.reference_range ?? (r.reference_low != null || r.reference_high != null ? `${r.reference_low ?? ""}–${r.reference_high ?? ""}` : "—")}</td>
                        <td className="p-2">{(r.critical_low != null || r.critical_high != null) ? `${r.critical_low ?? ""} / ${r.critical_high ?? ""}` : "—"}</td>
                        <td className="p-2 capitalize">{r.input_type}</td>
                        <td className="p-2 text-right">
                          <Button size="icon" variant="ghost" onClick={() => remove.mutate(r.id)}><Trash2 className="h-4 w-4" /></Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-md border p-3">
                <div className="mb-2 text-sm font-medium">Add parameter</div>
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-4"><Label className="text-xs">Name</Label><Input value={form.parameter_name} onChange={(e) => setForm({ ...form, parameter_name: e.target.value })} /></div>
                  <div className="col-span-2"><Label className="text-xs">Units</Label><Input value={form.units ?? ""} onChange={(e) => setForm({ ...form, units: e.target.value })} /></div>
                  <div className="col-span-3"><Label className="text-xs">Reference range (text)</Label><Input value={form.reference_range ?? ""} onChange={(e) => setForm({ ...form, reference_range: e.target.value })} /></div>
                  <div className="col-span-3"><Label className="text-xs">Input type</Label>
                    <select className="h-9 w-full rounded border bg-background px-2 text-sm" value={form.input_type} onChange={(e) => setForm({ ...form, input_type: e.target.value })}>
                      <option value="numeric">Numeric</option>
                      <option value="text">Text</option>
                      <option value="select">Select</option>
                    </select>
                  </div>

                  <div className="col-span-3"><Label className="text-xs">Reference low</Label><Input type="number" value={form.reference_low ?? ""} onChange={(e) => setForm({ ...form, reference_low: numOrNull(e.target.value) })} /></div>
                  <div className="col-span-3"><Label className="text-xs">Reference high</Label><Input type="number" value={form.reference_high ?? ""} onChange={(e) => setForm({ ...form, reference_high: numOrNull(e.target.value) })} /></div>
                  <div className="col-span-3"><Label className="text-xs">Critical low</Label><Input type="number" value={form.critical_low ?? ""} onChange={(e) => setForm({ ...form, critical_low: numOrNull(e.target.value) })} /></div>
                  <div className="col-span-3"><Label className="text-xs">Critical high</Label><Input type="number" value={form.critical_high ?? ""} onChange={(e) => setForm({ ...form, critical_high: numOrNull(e.target.value) })} /></div>

                  {form.input_type === "select" && (
                    <div className="col-span-12"><Label className="text-xs">Select options (comma separated)</Label>
                      <Input value={form.select_options ?? ""} onChange={(e) => setForm({ ...form, select_options: e.target.value })} placeholder="positive, negative, indeterminate" /></div>
                  )}
                </div>
                <div className="mt-3 flex justify-end">
                  <Button onClick={() => add.mutate()} disabled={add.isPending}><Plus className="h-4 w-4" /> Add parameter</Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
