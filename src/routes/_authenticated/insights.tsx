import { createFileRoute } from "@tanstack/react-router";
import { InsightsPage, InsightsError, InsightsNotFound, InsightsViewTabs } from "@/components/insights-page";
import { HealthPicturePage } from "@/components/health-picture";
import { profileLines, readProfile } from "@/lib/patient-profile";
import { trendsQuery } from "@/lib/trends-query";
import { healthRecordsQuery } from "@/lib/health-records-query";
import { ReportsLoading } from "@/components/reports-loading";
import { reportsQuery } from "@/lib/reports-query";
import { reportQuery } from "@/lib/report-queries";
import { insightReports, insightsSearch } from "@/lib/insights-presentation";
import { ProfileCaution } from "@/components/profile-caution";

export const Route = createFileRoute("/_authenticated/insights")({
  validateSearch: insightsSearch,
  head: () => ({ meta: [
    { title: "Insights · AI Lab Report Explainer" },
    { name: "description", content: "How your lab results connect across every report, likely causes and the tests that would help." },
    { property: "og:title", content: "Insights · AI Lab Report Explainer" },
    { property: "og:description", content: "How your lab results connect across every report, likely causes and the tests that would help." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  loaderDeps: ({ search }) => ({ view: search.view }),
  loader: async ({ context, deps }) => {
    if (deps.view !== "report") { await Promise.all([context.queryClient.ensureQueryData(trendsQuery()), context.queryClient.ensureQueryData(healthRecordsQuery())]); return; }
    const reports = await context.queryClient.ensureQueryData(reportsQuery());
    const latest = insightReports(reports)[0];
    if (latest) await context.queryClient.ensureQueryData(reportQuery(latest.id));
  },
  pendingComponent: ReportsLoading,
  errorComponent: InsightsError,
  notFoundComponent: InsightsNotFound,
  component: Page,
});
function Page() {
  const { user } = Route.useRouteContext();
  const { section = "explanations", view } = Route.useSearch();
  const navigate = Route.useNavigate();
  const caution = <ProfileCaution profile={readProfile(user.user_metadata)} />;
  if (view !== "report") return <div className="space-y-6"><InsightsViewTabs active="all" />{caution}<HealthPicturePage about={profileLines(readProfile(user.user_metadata))} /></div>;
  return <div className="space-y-6"><InsightsViewTabs active="report" />{caution}<InsightsPage section={section} onSectionChange={section => { void navigate({ search: { section, view }, replace: true }); }} onReportChange={reportId => { void navigate({ to: "/insights/$reportId", params: { reportId }, search: { section } }); }} /></div>;
}
