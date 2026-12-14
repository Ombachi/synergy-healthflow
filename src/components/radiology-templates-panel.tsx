import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RADIOLOGY_MODALITIES } from "@/components/radiology-extras";

interface Template {
  id: string; modality: string; name: string; technique: string | null;
  findings_template: string; impression_template: string | null; active: boolean;
}
const EMPTY = { id: "", modality: "X-ray", name: "", technique: "", findings_template: "", impression_template: "", active: true };

/** Create, edit and remove the structured report templates offered in the radiology Report dialog. */
export function RadiologyTemplatesPanel() {
  const qc = useQueryClient();
  const [form, setForm] = useState<typeof EMPTY | null>(null);

  const list = useQuery({
    queryKey: ["rad-templates-all"],
    queryFn: async () => {
      const { data, error } = await supabase.from("radiology_report_templates" as never)
        .select("id, modality, name, technique, findings_template, impression_template, active").order("modality").order("name");
      if (error) throw error;
      return (data as unknown as Template[]) ?? [];
    },
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["rad-templates-all"] });
    void qc.invalidateQueries({ queryKey: ["rad-templates"] });
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!form) return;
      if (!form.name.trim() || !form.findings_template.trim()) throw new Error("Template name and findings are required");
      const values = {
        modality: form.modality, name: form.name.trim(), technique: form.technique.trim() || null,
        findings_template: form.findings_template, impression_template: form.impression_template.trim() || null, active: form.active,
      };
      if (form.id) {
        const { data, error } = await supabase.from("radiology_report_templates" as never).update(values as never).eq("id", form.id).select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("Template was not updated. Your account may not be allowed to edit templates.");
      } else {
        const { error } = await supabase.from("radiology_report_templates" as never).insert(values as never);
        if (error) throw error;
      }
    },
    onSuccess: () => { toast.success("Template saved"); setForm(null); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from("radiology_report_templates" as never).delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Template was not deleted. Your account may not be allowed to delete templates.");
    },
    onSuccess: () => { toast.success("Template deleted"); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-3">
      <div className="flex justify-end"><Button onClick={() => setForm({ ...EMPTY })}><Plus className="mr-1 h-4 w-4" />New template</Button></div>
      {list.isPending && <p role="status" className="text-sm text-muted-foreground">Loading templates…</p>}
      {list.isError && <p role="alert" className="text-sm text-destructive">Templates could not be loaded: {list.error.message}</p>}
      {list.data?.length === 0 && <p className="text-sm text-muted-foreground">No templates yet. Add one for each study reported often.</p>}
      {(list.data?.length ?? 0) > 0 && (
        <div className="divide-y rounded-lg border bg-card">
          {(list.data ?? []).map((t) => (
            <div key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3 text-sm">
              <div className="min-w-0">
                <div className="truncate font-medium">{t.modality} · {t.name} {!t.active && <span className="text-xs font-normal text-muted-foreground">(hidden)</span>}</div>
                <div className="truncate text-xs text-muted-foreground">{t.findings_template}</div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button size="sm" variant="outline" aria-label={`Edit ${t.name}`} onClick={() => setForm({ id: t.id, modality: t.modality, name: t.name, technique: t.technique ?? "", findings_template: t.findings_template, impression_template: t.impression_template ?? "", active: t.active })}><Pencil className="h-4 w-4" /></Button>
                <Button size="sm" variant="outline" aria-label={`Delete ${t.name}`} disabled={remove.isPending} onClick={() => { if (window.confirm(`Delete the "${t.name}" template?`)) remove.mutate(t.id); }}><Trash2 className="h-4 w-4 text-destructive" /></Button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Dialog open={form !== null} onOpenChange={(v) => { if (!v && !save.isPending) setForm(null); }}>
        <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto">
          <DialogHeader><DialogTitle>{form?.id ? "Edit report template" : "New report template"}</DialogTitle></DialogHeader>
          {form && (
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <Label htmlFor="tpl-modality">Modality</Label>
                <select id="tpl-modality" className="mt-1 h-9 w-full rounded border bg-background px-2 text-sm" value={form.modality} onChange={(e) => setForm({ ...form, modality: e.target.value })}>
                  {Array.from(new Set([...RADIOLOGY_MODALITIES, form.modality])).map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div><Label htmlFor="tpl-name">Template name</Label><Input id="tpl-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Normal chest PA" /></div>
              <div className="md:col-span-2"><Label htmlFor="tpl-technique">Technique</Label><Textarea id="tpl-technique" rows={2} value={form.technique} onChange={(e) => setForm({ ...form, technique: e.target.value })} /></div>
              <div className="md:col-span-2"><Label htmlFor="tpl-findings">Findings</Label><Textarea id="tpl-findings" rows={7} value={form.findings_template} onChange={(e) => setForm({ ...form, findings_template: e.target.value })} /></div>
              <div className="md:col-span-2"><Label htmlFor="tpl-impression">Impression</Label><Textarea id="tpl-impression" rows={3} value={form.impression_template} onChange={(e) => setForm({ ...form, impression_template: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-sm md:col-span-2">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                Offer this template when reporting
              </label>
              <DialogFooter className="md:col-span-2">
                <Button variant="outline" disabled={save.isPending} onClick={() => setForm(null)}>Cancel</Button>
                <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save template"}</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
