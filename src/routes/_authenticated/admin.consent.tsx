import { createFileRoute } from "@tanstack/react-router";
import { useSessionTab } from "@/hooks/use-session-tab";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/admin/consent")({
  head: () => ({ meta: [{ title: "Admin Consent — Litu Vault" }, { name: "description", content: "Admin Consent workspace in Litu Vault, scoped to your active facility." }, { property: "og:title", content: "Admin Consent — Litu Vault" }, { property: "og:description", content: "Admin Consent workspace in Litu Vault, scoped to your active facility." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: ConsentAdmin,
});

function ConsentAdmin() {
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useSessionTab("admin-consent", "templates");
  const isAdmin = hasRole("admin");

  const templates = useQuery({
    queryKey: ["consent-templates"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("consent_templates" as never)
        .select("id, code, title, body, version, active, created_at")
        .order("code")
        .order("version", { ascending: false });
      if (error) throw error;
      return (data as unknown as any[]) ?? [];
    },
  });

  const events = useQuery({
    queryKey: ["consent-events-recent"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("consent_events" as never)
        .select("id, patient_id, template_code, template_version, action, actor_id, notes, created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data as unknown as any[]) ?? [];
    },
  });

  async function removeTemplate(t: { id: string; title: string; code: string; version: number }) {
    if (!window.confirm(`Delete "${t.title}" (v${t.version})? Consents patients already signed keep their history.`)) return;
    const { data, error } = await supabase.from("consent_templates" as never).delete().eq("id", t.id).select("id");
    if (error) {
      // A form that patients have already signed cannot be removed; retire it instead so it is no longer offered.
      if (error.code === "23503") {
        const retired = await supabase.from("consent_templates" as never).update({ active: false } as never).eq("id", t.id).select("id");
        if (retired.error || !retired.data?.length) { toast.error("This form is in use and could not be retired."); return; }
        toast.success("This form has signed consents, so it was retired instead of deleted");
        void qc.invalidateQueries({ queryKey: ["consent-templates"] });
        return;
      }
      toast.error(error.message); return;
    }
    if (!data?.length) { toast.error("Template was not deleted. Your account may not be allowed to delete consent forms."); return; }
    toast.success("Template deleted");
    void qc.invalidateQueries({ queryKey: ["consent-templates"] });
  }

  if (!isAdmin) return <p className="text-muted-foreground">Admin only.</p>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <FileText className="h-5 w-5 text-primary" /> Consent management
        </h1>
        <p className="text-sm text-muted-foreground">
          Version consent forms and see the full history of every grant / withdrawal per patient.
        </p>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="templates">Templates</TabsTrigger>
          <TabsTrigger value="events">Recent events</TabsTrigger>
        </TabsList>

        <TabsContent value="templates" className="space-y-3">
          <div className="flex justify-end">
            <NewTemplateDialog onSaved={() => qc.invalidateQueries({ queryKey: ["consent-templates"] })} />
          </div>
          <div className="overflow-hidden rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="px-4 py-2 font-medium">Code</th>
                  <th className="px-4 py-2 font-medium">Title</th>
                  <th className="px-4 py-2 font-medium">Version</th>
                  <th className="px-4 py-2 font-medium">Active</th>
                  <th className="px-4 py-2 font-medium">Created</th>
                  <th className="px-4 py-2 font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {templates.data?.map((t) => (
                  <tr key={t.id} className="border-t align-top">
                    <td className="px-4 py-2 text-xs">{t.code}</td>
                    <td className="px-4 py-2">
                      <div className="font-medium">{t.title}</div>
                      <div className="text-xs text-muted-foreground whitespace-pre-wrap">{t.body}</div>
                    </td>
                    <td className="px-4 py-2 text-xs">v{t.version}</td>
                    <td className="px-4 py-2 text-xs">{t.active ? "Active" : "Retired"}</td>
                    <td className="px-4 py-2 text-xs text-muted-foreground">{new Date(t.created_at).toLocaleDateString("en-GB")}</td>
                    <td className="px-4 py-2">
                      <div className="flex justify-end gap-1">
                        <EditTemplateDialog template={t} onSaved={() => qc.invalidateQueries({ queryKey: ["consent-templates"] })} />
                        <Button size="sm" variant="outline" aria-label={`Delete ${t.title}`} onClick={() => void removeTemplate(t)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="events">
          <div className="overflow-hidden rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="px-4 py-2 font-medium">When</th>
                  <th className="px-4 py-2 font-medium">Patient</th>
                  <th className="px-4 py-2 font-medium">Consent</th>
                  <th className="px-4 py-2 font-medium">Action</th>
                  <th className="px-4 py-2 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody>
                {events.data?.length === 0 && (
                  <tr><td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">No consent events yet.</td></tr>
                )}
                {events.data?.map((e) => (
                  <tr key={e.id} className="border-t">
                    <td className="px-4 py-2 text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString("en-GB")}</td>
                    <td className="px-4 py-2 text-xs">{e.patient_id.slice(0, 8)}</td>
                    <td className="px-4 py-2 text-xs">{e.template_code} v{e.template_version}</td>
                    <td className="px-4 py-2 text-xs capitalize">{e.action}</td>
                    <td className="px-4 py-2 text-xs">{e.notes ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function NewTemplateDialog({ onSaved }: { onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [version, setVersion] = useState(1);

  async function save() {
    if (!code || !title || !body) return toast.error("All fields required");
    const { error } = await supabase.from("consent_templates" as never).insert({
      code, title, body, version, active: true,
    } as never);
    if (error) return toast.error(error.message);
    toast.success("Template saved");
    setOpen(false);
    setCode(""); setTitle(""); setBody(""); setVersion(1);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm"><Plus className="h-4 w-4" /> New version</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>New consent template / version</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div><Label>Code (stable identifier)</Label><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="general_treatment" /></div>
          <div><Label>Version</Label><Input type="number" min={1} value={version} onChange={(e) => setVersion(parseInt(e.target.value || "1"))} /></div>
          <div><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div><Label>Body</Label><Textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} /></div>
        </div>
        <DialogFooter><Button onClick={save}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditTemplateDialog({ template, onSaved }: { template: { id: string; code: string; title: string; body: string; version: number; active: boolean }; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(template.title);
  const [body, setBody] = useState(template.body);
  const [active, setActive] = useState(template.active);
  const [saving, setSaving] = useState(false);

  function onOpenChange(next: boolean) {
    if (next) { setTitle(template.title); setBody(template.body); setActive(template.active); }
    setOpen(next);
  }

  async function save() {
    if (!title.trim() || !body.trim()) return toast.error("Title and body are required");
    setSaving(true);
    const { data, error } = await supabase.from("consent_templates" as never)
      .update({ title: title.trim(), body, active } as never).eq("id", template.id).select("id");
    setSaving(false);
    if (error) return toast.error(error.message);
    if (!data?.length) return toast.error("Template was not updated. Your account may not be allowed to edit consent forms.");
    toast.success("Template updated");
    setOpen(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" aria-label={`Edit ${template.title}`}><Pencil className="h-4 w-4" /></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Edit {template.code} v{template.version}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div><Label>Body</Label><Textarea rows={8} value={body} onChange={(e) => setBody(e.target.value)} /></div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Active (offered to patients)
          </label>
          <p className="text-xs text-muted-foreground">To change the wording patients have already signed, add a new version instead so the signed text stays on record.</p>
        </div>
        <DialogFooter><Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
