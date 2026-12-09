import { createFileRoute } from "@tanstack/react-router";
import { SymptomChecker } from "@/components/symptom-checker";

export const Route = createFileRoute("/_authenticated/symptoms")({
  validateSearch: (search: Record<string, unknown>): { from?: "insights" } => (search["from"] === "insights" ? { from: "insights" } : {}),
  head: () => ({ meta: [
    { title: "Symptom check · AI Lab Report Explainer" },
    { name: "description", content: "Answer a few questions, one at a time, to narrow down the likely causes behind your results." },
    { property: "og:title", content: "Symptom check · AI Lab Report Explainer" },
    { property: "og:description", content: "Answer a few questions, one at a time, to narrow down the likely causes behind your results." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Page,
});
function Page() {
  const { from } = Route.useSearch();
  return <SymptomChecker fromReports={from === "insights"} />;
}
