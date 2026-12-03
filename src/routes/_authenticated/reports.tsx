import { createFileRoute, Link, useNavigate, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { FileText, FlaskConical, Loader2, Upload } from "lucide-react";
import { DEMO_LAB_NAME, DEMO_RESULTS } from "@/lib/demo-report";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const reportsQuery = queryOptions({
  queryKey: ["reports"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("reports")
      .select("id, lab_name, report_date, created_at, status")
      .order("created_at", { ascending: false });
    if (error) throw new Error("Could not load your reports.");
    return data;
  },
});

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({
    meta: [
      { title: "My reports · AI Lab Report Explainer" },
      { name: "description", content: "Your uploaded lab reports and their status." },
      { property: "og:title", content: "My reports · AI Lab Report Explainer" },
      { property: "og:description", content: "Your uploaded lab reports and their status." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(reportsQuery),
  pendingComponent: () => (
    <div className="space-y-3">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-20 w-full" />
    </div>
  ),
  errorComponent: ReportsError,
  notFoundComponent: () => <p>Not found.</p>,
  component: ReportsPage,
});

const statusStyles: Record<string, string> = {
  uploaded: "bg-muted text-muted-foreground",
  processing: "bg-warning-bg text-warning-fg",
  done: "bg-accent text-accent-foreground",
  failed: "bg-destructive/10 text-destructive",
};

function formatDate(value: string | null, withTime = false) {
  if (!value) return "—";
  const d = new Date(value);
  return withTime
    ? d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : d.toLocaleDateString(undefined, { dateStyle: "medium" });
}

function ReportsPage() {
  const { data: reports } = useSuspenseQuery(reportsQuery);
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const demo = useMutation({
    mutationFn: async () => {
      const { data: report, error } = await supabase
        .from("reports")
        .insert({ user_id: user.id, status: "done", lab_name: DEMO_LAB_NAME, report_date: new Date().toISOString().slice(0, 10) })
        .select("id")
        .single();
      if (error || !report) throw new Error("Could not create the demo report.");
      const { error: resErr } = await supabase.from("results").insert(DEMO_RESULTS.map((r) => ({ ...r, report_id: report.id })));
      if (resErr) {
        await supabase.from("reports").delete().eq("id", report.id);
        throw new Error("Could not add the demo results.");
      }
      return report.id;
    },
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      navigate({ to: "/reports/$reportId", params: { reportId: id } });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">My reports</h1>
          <p className="text-base text-muted-foreground">Upload a lab report PDF to get each result explained in plain language.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => demo.mutate()} disabled={demo.isPending}>
            {demo.isPending ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" />} Load demo report
          </Button>
          <Button asChild>
            <Link to="/upload"><Upload className="size-4" /> Upload report</Link>
          </Button>
        </div>
      </div>
      {demo.error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-base text-destructive">{demo.error.message}</p>}

      {reports.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <FileText className="mx-auto size-10 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium text-foreground">No reports yet</p>
          <p className="text-base text-muted-foreground">Your uploaded reports will appear here.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {reports.map((r) => {
            const status = r.status ?? "uploaded";
            return (
              <li key={r.id}>
                <Link to="/reports/$reportId" params={{ reportId: r.id }} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-card shadow-card p-4 transition-colors hover:border-primary">
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{r.lab_name ?? "Lab report"}</p>
                  <p className="text-base text-muted-foreground">
                    Report date: {formatDate(r.report_date)} · Uploaded {formatDate(r.created_at, true)}
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium capitalize ${statusStyles[status] ?? statusStyles["uploaded"]}`}>
                  {status.replace("_", " ")}
                </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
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
