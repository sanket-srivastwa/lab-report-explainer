import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ReportDetails } from "@/components/report-details";
import { reportQuery, resultsQuery, historyQuery } from "@/lib/report-queries";
import { ProfileCaution } from "@/components/profile-caution";
import { readProfile } from "@/lib/patient-profile";

export const Route = createFileRoute("/_authenticated/reports_/$reportId")({
  validateSearch: (s: Record<string, unknown>): { filter?: string } =>
    typeof s["filter"] === "string" ? { filter: s["filter"] } : {},
  head: () => ({
    meta: [
      { title: "Report details · AI Lab Report Explainer" },
      { name: "description", content: "Each test result explained in plain language." },
      { property: "og:title", content: "Report details · AI Lab Report Explainer" },
      { property: "og:description", content: "Each test result explained in plain language." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(reportQuery(params.reportId)),
      context.queryClient.ensureQueryData(resultsQuery(params.reportId)),
      context.queryClient.ensureQueryData(historyQuery()),
    ]);
  },
  pendingComponent: () => (
    <div className="space-y-3">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  ),
  errorComponent: DetailsError,
  notFoundComponent: () => (
    <div className="rounded-2xl border border-border bg-card shadow-card p-6 text-center">
      <p className="font-medium text-foreground">Report not found</p>
      <Link to="/my-reports" className="mt-2 inline-block text-base text-primary hover:underline">Back to reports</Link>
    </div>
  ),
  component: DetailsPage,
});

function DetailsPage() {
  const { reportId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { user } = Route.useRouteContext();
  return <div className="space-y-6"><ProfileCaution profile={readProfile(user.user_metadata)} /><ReportDetails reportId={reportId} {...(search.filter ? { filterValue: search.filter } : {})} onFilterChange={filter => { void navigate({ to: ".", search: filter === "all" ? {} : { filter }, replace: true }); }} /></div>;
}

function DetailsError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="rounded-xl border border-destructive/30 bg-card p-6 text-center">
      <p className="font-medium text-destructive">{error instanceof Error ? error.message : "Something went wrong."}</p>
      <Button className="mt-4" variant="outline" onClick={() => { router.invalidate(); reset(); }}>Try again</Button>
    </div>
  );
}
