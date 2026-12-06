import { createFileRoute } from "@tanstack/react-router";
import { InsightsPage, InsightsError, InsightsNotFound } from "@/components/insights-page";
import { ReportsLoading } from "@/components/reports-loading";
import { reportsQuery } from "@/lib/reports-query";
import { reportQuery } from "@/lib/report-queries";
import { insightReports, insightsSearch } from "@/lib/insights-presentation";

export const Route = createFileRoute("/_authenticated/insights")({
  validateSearch: insightsSearch,
  head: () => ({ meta: [
    { title: "Latest report insights · AI Lab Report Explainer" },
    { name: "description", content: "Possible explanations, questions and safety considerations for your latest lab report." },
    { property: "og:title", content: "Latest report insights · AI Lab Report Explainer" },
    { property: "og:description", content: "Possible explanations, questions and safety considerations for your latest lab report." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  loader: async ({ context }) => {
    const reports = await context.queryClient.ensureQueryData(reportsQuery);
    const latest = insightReports(reports)[0];
    if (latest) await context.queryClient.ensureQueryData(reportQuery(latest.id));
  },
  pendingComponent: ReportsLoading,
  errorComponent: InsightsError,
  notFoundComponent: InsightsNotFound,
  component: Page,
});
function Page() {
  const { section = "explanations" } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <InsightsPage section={section} onSectionChange={section => { void navigate({ search: { section }, replace: true }); }} onReportChange={reportId => { void navigate({ to: "/insights/$reportId", params: { reportId }, search: { section } }); }} />;
}
