import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText, LayoutTemplate, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const isPdf = (path: string) => /\.pdf$/i.test(path);

/** Small preview of a stored study; click opens it full size. Links are short-lived and never stored. */
export function ImagingThumb({ path, label }: { path: string; label: string }) {
  const [open, setOpen] = useState(false);
  const url = useQuery({
    queryKey: ["imaging-signed-url", path],
    staleTime: 45 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from("imaging-files").createSignedUrl(path, 60 * 60);
      if (error) throw error;
      return data.signedUrl;
    },
  });
  if (url.isPending) return <div className="h-12 w-12 animate-pulse rounded border bg-muted" aria-label="Loading image" />;
  if (url.isError || !url.data) return <span className="text-xs text-muted-foreground">Image unavailable</span>;
  if (isPdf(path)) {
    return (
      <a href={url.data} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center gap-1 rounded border px-2 text-xs text-primary hover:bg-muted">
        <FileText className="h-4 w-4" /> Open PDF
      </a>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="h-12 w-12 shrink-0 overflow-hidden rounded border bg-black focus-visible:ring-3 focus-visible:ring-ring" aria-label={`Enlarge image: ${label}`}>
        <img src={url.data} alt={label} loading="lazy" className="h-full w-full object-cover" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] max-w-5xl overflow-auto">
          <DialogHeader><DialogTitle>{label}</DialogTitle></DialogHeader>
          <div className="flex justify-center rounded bg-black">
            <img src={url.data} alt={label} className="max-h-[78vh] w-auto object-contain" />
          </div>
          <DialogFooter>
            <Button asChild variant="outline"><a href={url.data} target="_blank" rel="noreferrer">Open in new tab</a></Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export const RADIOLOGY_MODALITIES = ["X-ray", "Ultrasound", "CT", "MRI"] as const;

interface Template {
  id: string; modality: string; name: string; technique: string | null;
  findings_template: string; impression_template: string | null; active: boolean;
}
const EMPTY = { id: "", modality: "X-ray", name: "", technique: "", findings_template: "", impression_template: "", active: true };

/** Create, edit and remove the structured report templates offered in the Report dialog. */
export function RadiologyTemplateManager() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<typeof EMPTY | null>(null);

  const list = useQuery({
    queryKey: ["rad-templates-all"],
    enabled: open,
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
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setForm(null); }}>
      <DialogTrigger asChild><Button variant="outline" size="sm"><LayoutTemplate className="mr-1 h-4 w-4" />Manage templates</Button></DialogTrigger>
      <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{form ? (form.id ? "Edit report template" : "New report template") : "Radiology report templates"}</DialogTitle></DialogHeader>
        {form ? (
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
              <Button variant="outline" onClick={() => setForm(null)}>Back</Button>
              <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save template"}</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex justify-end"><Button size="sm" onClick={() => setForm({ ...EMPTY })}><Plus className="mr-1 h-4 w-4" />New template</Button></div>
            {list.isPending && <p role="status" className="text-sm text-muted-foreground">Loading templates…</p>}
            {list.isError && <p role="alert" className="text-sm text-destructive">Templates could not be loaded: {list.error.message}</p>}
            {list.data?.length === 0 && <p className="text-sm text-muted-foreground">No templates yet. Add one for each study you report often.</p>}
            <div className="divide-y rounded border">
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
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
