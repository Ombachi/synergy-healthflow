import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/role-gate";
import { PayslipsWorkspace } from "@/components/payslips-workspace";

export const Route = createFileRoute("/_authenticated/hr/payslips")({
  head: () => ({ meta: [{ title: "My Payslips — Litu Vault" }, { name: "description", content: "Your own published payslips for the selected branch." }, { property: "og:title", content: "My Payslips — Litu Vault" }, { property: "og:description", content: "Your own published payslips for the selected branch." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => (
    <RoleGate path="/hr/payslips">
      <PayslipsWorkspace mode="mine" />
    </RoleGate>
  ),
});
