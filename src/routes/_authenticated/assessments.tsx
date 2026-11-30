import { createFileRoute } from "@tanstack/react-router";
import { AssessmentHub } from "@/components/assessment-hub";
export const Route = createFileRoute("/_authenticated/assessments")({
  head: () => ({ meta: [{ title: "Assessments — Litu Vault" }, { name: "description", content: "Assessments workspace in Litu Vault, scoped to your active facility." }, { property: "og:title", content: "Assessments — Litu Vault" }, { property: "og:description", content: "Assessments workspace in Litu Vault, scoped to your active facility." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <AssessmentHub />,
});

