import { createFileRoute, Link, notFound, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AlertTriangle, ArrowLeft, Loader2 } from "lucide-react";
import { parseTrend } from "@/lib/records";
import { ComparisonOverview, ResultsPanels, previousText } from "@/components/report-details-presentation";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { processReport } from "@/lib/process-report.functions";
import type { Json } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { STATUS_ICON, STATUS_STYLE } from "@/components/status-badge";
import {
  RESULT_STATUSES, STATUS_CHIP, countByStatus, normalizeStatus, type ResultStatus,
} from "@/lib/result-status";

type Filter = "all" | ResultStatus;
const FILTERS: Filter[] = ["all", ...RESULT_STATUSES];

const reportQuery = (id: string) =>
  queryOptions({
    queryKey: ["report", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reports")
        .select("id, lab_name, title, report_date, status, file_path, summary")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Could not load this report.");
      if (!data) throw notFound();
      return data;
    },
  });

const resultsQuery = (id: string) =>
  queryOptions({
    queryKey: ["results", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("results")
        .select("id, test_name, test_key, value_raw, value_numeric, unit, ref_low, ref_high, status, explanation, trend")
        .eq("report_id", id)
        .order("test_name");
      if (error) throw new Error("Could not load the results.");
      return data;
    },
  });

const historyQuery = queryOptions({
  queryKey: ["report-display-history"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("results")
      .select("test_key, test_name, value_numeric, unit, reports!inner(report_date, created_at)")
      .not("value_numeric", "is", null);
    if (error) throw new Error("Could not load result history.");
    return data;
  },
});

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
      context.queryClient.ensureQueryData(historyQuery),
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
      <Link to="/reports" className="mt-2 inline-block text-base text-primary hover:underline">Back to reports</Link>
    </div>
  ),
  component: DetailsPage,
});

const SECTIONS: { key: string; label: string }[] = [
  { key: "what_it_measures", label: "What it measures" },
  { key: "meaning", label: "What your result means" },
  { key: "possible_factors", label: "Possible factors" },
  { key: "lifestyle_tips", label: "Lifestyle tips" },
  { key: "talk_to_doctor", label: "When to talk to your doctor" },
];

function renderValue(v: Json | undefined) {
  if (v == null || v === "") return null;
  if (Array.isArray(v)) {
    const items = v.filter((x) => x != null && x !== "");
    if (items.length === 0) return null;
    return <ul className="list-disc space-y-1 pl-5">{items.map((x, i) => <li key={i}>{String(x)}</li>)}</ul>;
  }
  if (typeof v === "object") return <p>{JSON.stringify(v)}</p>;
  return <p>{String(v)}</p>;
}

function Explanation({ explanation }: { explanation: Json | null }) {
  const obj = explanation && typeof explanation === "object" && !Array.isArray(explanation) ? explanation : null;
  const parts = obj
    ? SECTIONS.map((s) => ({ ...s, node: renderValue(obj[s.key]) })).filter((s) => s.node)
    : [];
  if (parts.length === 0) return <p className="text-base text-muted-foreground">Explanation not available</p>;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {parts.map((s) => (
        <div key={s.key} className="text-base text-foreground">
          <h4 className="mb-1 font-semibold text-foreground">{s.label}</h4>
          {s.node}
        </div>
      ))}
    </div>
  );
}

function SourceSnippet({ raw }: { raw: string | null }) {
  if (!raw) return null;
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 rounded-lg border-l-4 border-primary/40 bg-card px-3 py-2 text-base text-muted-foreground">
      <span className="font-medium text-foreground">Read from your report:</span>
      <q className="font-mono text-foreground">{raw}</q>
    </p>
  );
}

function DetailsPage() {
  const { reportId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const filter: Filter = FILTERS.includes(search.filter as Filter) ? (search.filter as Filter) : "all";
  const [open, setOpen] = useState<string | null>(null);
  const [panelReset, setPanelReset] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const process = useServerFn(processReport);

  const { data: report } = useSuspenseQuery({
    ...reportQuery(reportId),
    refetchInterval: (q) => (q.state.data?.status === "processing" ? 3000 : false),
  });
  const processing = report.status === "processing";
  const { data: results } = useSuspenseQuery({
    ...resultsQuery(reportId),
    refetchInterval: processing ? 3000 : false,
  });

  const { data: history } = useSuspenseQuery({ ...historyQuery, refetchInterval: processing ? 3000 : false });

  const counts = countByStatus(results);
  const visible = filter === "all" ? results : results.filter((r) => normalizeStatus(r.status) === filter);

  async function retry() {
    setRetrying(true);
    setRetryError(null);
    try {
      if (report.file_path) {
        const result = await process({ data: { report_id: report.id, file_path: report.file_path } });
        if (!result.ok) setRetryError(result.error);
      }
    } catch {
      setRetryError("Could not start analysis. Please try again.");
    }
    await queryClient.invalidateQueries({ queryKey: ["report", reportId] });
    await queryClient.invalidateQueries({ queryKey: ["results", reportId] });
    await queryClient.invalidateQueries({ queryKey: ["report-display-history"] });
    await queryClient.invalidateQueries({ queryKey: ["records"] });
    await queryClient.invalidateQueries({ queryKey: ["reports"] });
    setRetrying(false);
  }

  return (
    <div className="space-y-6">
      <Link to="/reports" className="inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to reports
      </Link>

      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">{report.title || report.lab_name || "Lab report"}</h1>
        {report.title && report.lab_name && <p className="text-base text-muted-foreground">{report.lab_name}</p>}
        <p className="text-base text-muted-foreground">
          Report date: {report.report_date ? new Date(report.report_date).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—"}
        </p>
      </div>

      <ComparisonOverview results={results} onShowAll={() => {
        setPanelReset(value => value + 1);
        navigate({ to: ".", search: {}, replace: true });
      }} />

      <div className="flex flex-wrap gap-2">
        {RESULT_STATUSES.map((s) => {
          const Icon = STATUS_ICON[s];
          return (
            <span key={s} className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-base font-medium ${STATUS_STYLE[s]}`}>
              <Icon className="size-4 shrink-0" aria-hidden />
              {STATUS_CHIP[s]}: <span className="font-semibold tabular-nums">{counts[s]}</span>
            </span>
          );
        })}
      </div>

      {processing && (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-border bg-accent p-4 text-accent-foreground">
          <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden />
          <div>
            <p className="font-medium">Analysing your report…</p>
            <p className="text-base">This usually takes a minute. This page updates automatically.</p>
          </div>
        </div>
      )}

      {report.status === "failed" && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden />
            <div>
              <p className="font-medium text-foreground">We couldn't read this report</p>
              <p className="text-base text-muted-foreground">{retryError ?? (report.summary && typeof report.summary === "object" && !Array.isArray(report.summary) && typeof report.summary["processing_error"] === "string" ? report.summary["processing_error"] : "Something went wrong while analysing it. You can try again.")}</p>
            </div>
          </div>
          <Button variant="outline" onClick={retry} disabled={retrying}>
            {retrying && <Loader2 className="size-4 animate-spin" />} Try again
          </Button>
        </div>
      )}

      <div id="report-results" className="scroll-mt-6 space-y-4">
      <h2 className="text-xl font-semibold text-foreground">All results <span className="font-normal text-muted-foreground">({results.length})</span></h2>
      <div role="group" aria-label="Filter results" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f}
            size="sm"
            className="h-10 text-base"
            variant={filter === f ? "default" : "outline"}
            aria-pressed={filter === f}
            onClick={() => navigate({ to: ".", search: f === "all" ? {} : { filter: f }, replace: true })}
          >
            {f !== "all" && (() => { const Icon = STATUS_ICON[f]; return <Icon aria-hidden />; })()}
            {f === "all" ? "All" : STATUS_CHIP[f]}
          </Button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-base text-muted-foreground">
          {results.length === 0
            ? processing ? "Results will appear here once analysis finishes." : "No results for this report yet."
            : "No results match this filter."}
        </div>
      ) : (
        <ResultsPanels key={panelReset} results={visible} history={history} open={open} onOpen={setOpen} renderDetails={r => {
          const previous = previousText(parseTrend(r.trend), r.unit);
          return <>
            <SourceSnippet raw={r.value_raw} />
            {previous && <p className="text-base text-muted-foreground">{previous}</p>}
            <Explanation explanation={r.explanation} />
          </>;
        }} />
      )}
      </div>
    </div>
  );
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
