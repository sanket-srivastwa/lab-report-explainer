import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { reportsQuery } from "@/lib/reports-query";
import { profileLines, readProfile } from "@/lib/patient-profile";
import { SymptomChecker } from "@/components/symptom-checker";
import { ProfileCaution } from "@/components/profile-caution";
import { MAX_COMPLAINT } from "@/lib/symptom-checker";

export const Route = createFileRoute("/_authenticated/symptoms")({
  validateSearch: (search: Record<string, unknown>): { from?: "insights"; report?: string; complaint?: string } => ({
    ...(search["from"] === "insights" ? { from: "insights" as const } : {}),
    ...(typeof search["report"] === "string" && /^[0-9a-f-]{36}$/i.test(search["report"]) ? { report: search["report"] } : {}),
    // Filled in by the Ask chat; the user still reads it and presses Start.
    ...(typeof search["complaint"] === "string" && search["complaint"].trim() ? { complaint: search["complaint"].trim().slice(0, MAX_COMPLAINT) } : {}),
  }),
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
  const { from, report, complaint } = Route.useSearch();
  const { user } = Route.useRouteContext();
  const { data: reports } = useQuery(reportsQuery());
  // Until the list loads, assume there are reports so nobody sees the wrong intro flash.
  const hasReports = reports ? reports.some(r => r.status === "done") : true;
  return <div className="space-y-6"><ProfileCaution profile={readProfile(user.user_metadata)} /><SymptomChecker key={`${report ?? "none"}:${complaint ?? ""}`} initialComplaint={complaint} fromReports={from === "insights"} reportId={report} hasReports={hasReports} about={profileLines(readProfile(user.user_metadata))} immersive={!!report} /></div>;
}
