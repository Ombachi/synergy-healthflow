import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/role-gate";
import { PayslipsWorkspace } from "@/components/payslips-workspace";

export const Route = createFileRoute("/_authenticated/hr/payroll")({
  head: () => ({ meta: [{ title: "Payroll Management — Litu Vault" }, { name: "description", content: "Branch payroll periods, payroll runs and staff payslips for HR." }, { property: "og:title", content: "Payroll Management — Litu Vault" }, { property: "og:description", content: "Branch payroll periods, payroll runs and staff payslips for HR." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => (
    <RoleGate path="/hr/payroll">
      <PayslipsWorkspace mode="payroll" />
    </RoleGate>
  ),
});
