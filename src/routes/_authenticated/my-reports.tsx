import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { ReportsLoading } from "@/components/reports-loading";
import { reportsQuery } from "@/lib/reports-query";
import { ReportsOverview } from "@/components/reports-overview";
import { ReportDetails } from "@/components/report-details";
import { trendsQuery } from "@/lib/trends-query";
import { reportQuery, resultsQuery, historyQuery } from "@/lib/report-queries";
import { selectedReportId } from "@/lib/reports-overview";
import { OwnerCheck } from "@/components/owner-check";
import { MissingDates } from "@/components/report-fixes";

export const Route = createFileRoute("/_authenticated/my-reports")({
  validateSearch: (search: Record<string, unknown>): { report?: string; filter?: string } => ({
    ...(typeof search["report"] === "string" && search["report"] ? { report: search["report"] } : {}),
    ...(typeof search["filter"] === "string" && search["filter"] ? { filter: search["filter"] } : {}),
  }),
  loaderDeps: ({ search }) => ({ report: search.report }),
  head: () => ({
    meta: [
      { title: "My reports · AI Lab Report Explainer" },
      { name: "description", content: "Review all your uploaded lab reports, compare results over time and open report details inline." },
      { property: "og:title", content: "My reports · AI Lab Report Explainer" },
      { property: "og:description", content: "Review all your uploaded lab reports, compare results over time and open report details inline." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context, deps }) => {
    const [reports] = await Promise.all([context.queryClient.ensureQueryData(reportsQuery()), context.queryClient.ensureQueryData(trendsQuery())]);
    const selected = selectedReportId(reports, deps.report);
    if (selected) await Promise.all([context.queryClient.ensureQueryData(reportQuery(selected)), context.queryClient.ensureQueryData(resultsQuery(selected)), context.queryClient.ensureQueryData(historyQuery())]);
  },
  pendingComponent: ReportsLoading,
  errorComponent: ReportsError,
  component: ReportsPage,
});

function ReportsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: reports } = useSuspenseQuery({ ...reportsQuery(), refetchInterval: q => q.state.data?.some(r => r.status === "processing") ? 3000 : false });
  const processing = reports.some(r => r.status === "processing");
  const { data: rows } = useSuspenseQuery({ ...trendsQuery(), refetchInterval: processing ? 3000 : false });
  const undated = reports.filter(r => r.status === "done" && !r.report_date).length;
  return <div className="space-y-6"><MissingDates count={undated} />{reports.length > 0 && <OwnerCheck />}<ReportsOverview reports={reports} rows={rows} {...(search.report ? { requested: search.report } : {})} onSelect={report => { void navigate({ to: ".", search: report ? { report } : {}, replace: true }); }} renderDetails={id => <Suspense fallback={<ReportsLoading />}><ReportDetails key={id} reportId={id} inline {...(search.filter ? { filterValue: search.filter } : {})} onFilterChange={filter => { void navigate({ to: ".", search: { report: id, ...(filter !== "all" ? { filter } : {}) }, replace: true }); }} /></Suspense>} /></div>;
}

function ReportsError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="rounded-xl border border-destructive/30 bg-card p-6 text-center">
      <p className="font-medium text-destructive">{error instanceof Error ? error.message : "Something went wrong."}</p>
      <Button className="mt-4" variant="outline" onClick={() => { router.invalidate(); reset(); }}>Try again</Button>
    </div>
  );
}
