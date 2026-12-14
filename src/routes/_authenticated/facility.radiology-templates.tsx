import { createFileRoute } from "@tanstack/react-router";
import { LayoutTemplate, RefreshCw } from "lucide-react";
import { useFacility } from "@/components/facility-context";
import { Button } from "@/components/ui/button";
import { RadiologyTemplatesPanel } from "@/components/radiology-templates-panel";

export const Route = createFileRoute("/_authenticated/facility/radiology-templates")({
  head: () => ({ meta: [
    { title: "Radiology report templates | Litu Vault" },
    { name: "description", content: "Manage the structured report templates radiologists use when reporting imaging studies in Litu Vault." },
    { property: "og:title", content: "Radiology report templates | Litu Vault" },
    { property: "og:description", content: "Facility administration of radiology report templates in Litu Vault." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: RadiologyTemplatesPage,
});

function RadiologyTemplatesPage() {
  const { activeFacility, roles, loading, error, refresh } = useFacility();
  if (loading) return <p className="text-muted-foreground">Loading branch…</p>;
  if (error) return <div className="space-y-3"><p role="alert" className="text-destructive">{error}</p><Button variant="outline" onClick={refresh}><RefreshCw /> Retry</Button></div>;
  if (!roles.includes("facility_admin")) return <p role="alert" className="text-destructive">Facility administrator access required for this branch.</p>;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><LayoutTemplate /> Radiology report templates</h1>
        <p className="mt-1 text-sm text-muted-foreground">{activeFacility.name} · Templates offered to radiologists when they write a report.</p>
      </div>
      <RadiologyTemplatesPanel />
    </div>
  );
}
