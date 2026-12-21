import { createFileRoute } from "@tanstack/react-router";
import { InsightsPage, InsightsError, InsightsNotFound, InsightsViewTabs } from "@/components/insights-page";
import { ReportsLoading } from "@/components/reports-loading";
import { reportsQuery } from "@/lib/reports-query";
import { reportQuery } from "@/lib/report-queries";
import { insightsSearch } from "@/lib/insights-presentation";

export const Route = createFileRoute("/_authenticated/insights_/$reportId")({
  validateSearch: insightsSearch,
  head: () => ({ meta: [
    { title: "Report insights · AI Lab Report Explainer" },
    { name: "description", content: "Review saved possible explanations and questions to discuss with your doctor for this lab report." },
    { property: "og:title", content: "Report insights · AI Lab Report Explainer" },
    { property: "og:description", content: "Review saved possible explanations and questions to discuss with your doctor for this lab report." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  loader: ({ context, params }) => Promise.all([context.queryClient.ensureQueryData(reportsQuery()), context.queryClient.ensureQueryData(reportQuery(params.reportId))]),
  pendingComponent: ReportsLoading,
  errorComponent: InsightsError,
  notFoundComponent: InsightsNotFound,
  component: Page,
});
function Page() {
  const { reportId } = Route.useParams();
  const { section = "explanations" } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <div className="space-y-6"><InsightsViewTabs active="report" /><InsightsPage reportId={reportId} section={section} onSectionChange={section => { void navigate({ search: { section }, replace: true }); }} onReportChange={reportId => { void navigate({ to: "/insights/$reportId", params: { reportId }, search: { section } }); }} /></div>;
}
