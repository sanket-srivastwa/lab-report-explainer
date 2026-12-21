import { Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, Circle, Loader2, Lightbulb } from "lucide-react";
import { parseTrend } from "@/lib/records";
import { ComparisonOverview, ResultsPanels, previousText } from "@/components/report-details-presentation";
import { useServerFn } from "@tanstack/react-start";
import { explainResult, processReport } from "@/lib/process-report.functions";
import { explanationsLoading, progressStep, type ProgressStep } from "@/lib/report-pipeline";
import type { Json } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { STATUS_ICON, STATUS_STYLE } from "@/components/status-badge";
import {
  RESULT_STATUSES, STATUS_CHIP, countByStatus, normalizeStatus, type ResultStatus,
} from "@/lib/result-status";

import { parseInsights } from "@/lib/insights";
import { ValueAlerts } from "@/components/value-alerts";
import { ReportDateEdit } from "@/components/report-date-edit";
import { OpenOriginal } from "@/components/open-original";
import { reportQuery, resultsQuery, historyQuery } from "@/lib/report-queries";

type Filter = "all" | ResultStatus;
const FILTERS: Filter[] = ["all", ...RESULT_STATUSES];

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

function Explanation({ explanation, resultId, reportId }: { explanation: Json | null; resultId: string; reportId: string }) {
  const obj = explanation && typeof explanation === "object" && !Array.isArray(explanation) ? explanation : null;
  const parts = obj
    ? SECTIONS.map((s) => ({ ...s, node: renderValue(obj[s.key]) })).filter((s) => s.node)
    : [];
  const explain = useServerFn(explainResult);
  const queryClient = useQueryClient();
  const started = useRef(false);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const missing = parts.length === 0;
  useEffect(() => {
    if (!missing || started.current) return;
    started.current = true;
    setState("loading");
    explain({ data: { result_id: resultId } })
      .then(async (r) => { await queryClient.invalidateQueries({ queryKey: ["results", reportId] }); setState(r.ok ? "idle" : "failed"); })
      .catch(() => setState("failed"));
  }, [missing, resultId, reportId, explain, queryClient]);
  if (missing && state !== "failed") return <p role="status" className="flex items-center gap-2 text-base text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden /> Explanation loading…</p>;
  if (missing) return <p className="text-base text-muted-foreground">Explanation not available</p>;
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

const STEPS: { key: ProgressStep; label: string }[] = [
  { key: "reading", label: "Reading your report" },
  { key: "checking", label: "Checking ranges" },
  { key: "explaining", label: "Writing explanations" },
];

function ProgressSteps({ current, note }: { current: ProgressStep; note: string }) {
  const at = STEPS.findIndex((s) => s.key === current);
  return (
    <div role="status" className="rounded-xl border border-border bg-accent p-4 text-accent-foreground">
      <ol className="flex flex-col gap-3 sm:flex-row sm:gap-6">
        {STEPS.map((s, i) => (
          <li key={s.key} className={`flex items-center gap-2 text-base ${i <= at ? "font-medium" : "text-muted-foreground"}`} aria-current={i === at ? "step" : undefined}>
            {i < at ? <Check className="size-5 shrink-0 text-primary" aria-hidden /> : i === at ? <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden /> : <Circle className="size-5 shrink-0" aria-hidden />}
            {s.label}{i < at && <span className="sr-only"> (done)</span>}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-base">{note}</p>
    </div>
  );
}

export function ReportDetails({ reportId, filterValue, onFilterChange, inline = false }: { reportId: string; filterValue?: string; onFilterChange: (filter: string) => void; inline?: boolean }) {
  const queryClient = useQueryClient();
  const Heading = inline ? "h2" : "h1";
  const filter: Filter = FILTERS.includes(filterValue as Filter) ? (filterValue as Filter) : "all";
  const [open, setOpen] = useState<string | null>(null);
  const [panelReset, setPanelReset] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const process = useServerFn(processReport);

  const { data: report } = useSuspenseQuery({
    ...reportQuery(reportId),
    refetchInterval: (q) => (q.state.data && (q.state.data.status === "processing" || q.state.data.status === "uploaded" || explanationsLoading(q.state.data.summary)) ? 2000 : false),
  });
  const processing = report.status === "processing" || (report.status === "uploaded" && !!report.file_path);
  const explaining = report.status === "done" && explanationsLoading(report.summary);
  const { data: results } = useSuspenseQuery({
    ...resultsQuery(reportId),
    refetchInterval: processing || explaining ? 2000 : false,
  });

  const { data: history } = useSuspenseQuery({ ...historyQuery(), refetchInterval: processing ? 3000 : false });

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
    await queryClient.invalidateQueries({ queryKey: ["trend-points"] });
    setRetrying(false);
  }

  return (
    <div className="space-y-6">
      {!inline && <Link to="/my-reports" className="inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to reports
      </Link>}

      <div>
        <Heading className="text-3xl font-semibold text-foreground">{report.title || report.lab_name || "Lab report"}</Heading>
        {report.title && report.lab_name && <p className="text-base text-muted-foreground">{report.lab_name}</p>}
        <ReportDateEdit reportId={report.id} date={report.report_date} />
        <div className="mt-2"><OpenOriginal filePath={report.file_path} /></div>
      </div>

      {report.status === "done" && <ValueAlerts results={results} />}

      <ComparisonOverview results={results} onShowAll={() => {
        setPanelReset(value => value + 1);
        onFilterChange("all");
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

      {processing && <ProgressSteps current={progressStep(report.summary)} note="Your results appear as soon as the ranges are checked. This page updates automatically." />}
      {explaining && <ProgressSteps current="explaining" note="Your results are ready. Explanations fill in as they're written." />}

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

      {report.status === "done" && results.length > 0 && <section className="flex flex-col gap-3 rounded-lg border border-border bg-accent p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><h2 className="flex items-start gap-2 font-semibold"><Lightbulb className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />Possible explanations to discuss with your doctor</h2><p className="mt-1 text-muted-foreground">{parseInsights(report.insights)?.headline || "See possible explanations for this report"}</p></div><Button asChild variant="outline" className="shrink-0"><Link to="/insights/$reportId" params={{ reportId: report.id }}>View insights</Link></Button></section>}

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
            onClick={() => onFilterChange(f)}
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
            <Explanation explanation={r.explanation} resultId={r.id} reportId={reportId} />
          </>;
        }} />
      )}
      </div>
    </div>
  );
}

