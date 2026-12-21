import type { ReactNode } from "react";
import { Upload, ArrowLeft, ArrowRight, ArrowDown, ArrowUp, CheckCircle2, Loader2, AlertCircle, Clock, ScanLine, ChevronRight, Lightbulb } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { GetStarted } from "@/components/get-started";
import { DeleteReportButton } from "@/components/delete-report-button";
import { isStuck, ResumeButton } from "@/components/report-fixes";
import { STATUS_ICON } from "@/components/status-badge";
import { TrendCell } from "@/components/report-details-presentation";
import { buildParameters, fullDate, type TrendRow } from "@/lib/trends-presentation";
import { closerLook, formatRange, trendCounts, type DisplayResult } from "@/lib/report-presentation";
import { countByStatus, normalizeStatus, RESULT_STATUSES, STATUS_LABEL } from "@/lib/result-status";
import { parseTrend, normalizeRecordType, RECORD_TYPE_LABEL } from "@/lib/records";
import { parseInsights } from "@/lib/insights";
import { newestReports, reportDate, selectedReportId, snapshotHeadline, type ReportEntry } from "@/lib/reports-overview";
import { PersonNote } from "@/components/person-picker";

const BAR_COLOR = { green: "bg-status-green-fg", yellow: "bg-status-yellow-fg", red: "bg-status-red-fg", needs_review: "bg-status-review-fg" } as const;
const ICON_COLOR = { green: "text-status-green-fg", yellow: "text-status-yellow-fg", red: "text-status-red-fg", needs_review: "text-status-review-fg" } as const;

function ReportStatus({ status }: { status: string | null }) {
  const state = status ?? "uploaded";
  const Icon = state === "done" ? CheckCircle2 : state === "processing" ? Loader2 : state === "failed" ? AlertCircle : Clock;
  const color = state === "done" ? "bg-accent text-primary border-primary/20" : state === "failed" ? "bg-status-red-bg text-status-red-fg border-status-red-fg/25" : state === "processing" ? "bg-status-yellow-bg text-status-yellow-fg border-status-yellow-fg/25" : "bg-muted text-muted-foreground border-border";
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm font-medium capitalize ${color}`}><Icon className={`size-3.5 ${state === "processing" ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden />{state === "done" ? "Ready" : state}</span>;
}

function MiniSpark({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values);
  const pts = values.map((v, i) => `${4 + i * 56 / (values.length - 1)},${max === min ? 12 : 20 - (v - min) * 16 / (max - min)}`);
  return <svg viewBox="0 0 64 24" role="img" aria-label={label} className="h-6 w-16 shrink-0 text-primary"><polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

const dateLabel = (r: ReportEntry) => { const d = reportDate(r); return d ? fullDate(d) : "Date not provided"; };

export function ReportsOverview({ reports, rows, requested, onSelect, renderDetails }: {
  reports: ReportEntry[]; rows: TrendRow[]; requested?: string; onSelect: (id: string) => void; renderDetails: (id: string) => ReactNode;
}) {
  const ordered = newestReports(reports);
  const selected = selectedReportId(ordered, requested);
  const latest = ordered.find(report => normalizeRecordType(report.record_type) === "lab_report");
  const parameters = buildParameters(rows.filter(row => reports.some(report => report.id === row.report_id)));
  const latestResults: DisplayResult[] = rows.filter(row => row.report_id === latest?.id).map(row => ({ ...row, explanation: null }));
  const counts = countByStatus(latestResults);
  const total = latestResults.length;
  const trends = trendCounts(latestResults);
  const shortlist = closerLook(latestResults, 3);
  const historyFor = (r: DisplayResult) => {
    const key = (r.test_key || r.test_name || "").trim().toLowerCase();
    return (parameters.find(p => p.key === key)?.points ?? []).filter(p => p.unit === r.unit && p.value_numeric != null).map(p => p.value_numeric as number);
  };

  // First-time users (no uploads at all) choose between uploading a report and checking symptoms.
  if (!reports.length) return <GetStarted />;

  return <div className="min-w-0 space-y-10">
    <header className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0"><h1 className="text-3xl font-semibold tracking-tight">My reports</h1><PersonNote />{latest && <p className="mt-1 text-muted-foreground">Latest report: {dateLabel(latest)}</p>}</div>
      <Button asChild size="lg" className="h-14 w-full rounded-xl px-8 text-lg shadow-card sm:w-auto"><Link to="/upload"><Upload className="size-5" aria-hidden />Upload report</Link></Button>
    </header>

    {selected ? <>
      <Button variant="link" className="h-auto px-0 text-base" onClick={() => onSelect("")}><ArrowLeft aria-hidden />Back to reports</Button>
      {renderDetails(selected)}
    </> : <>
      <section aria-labelledby="snapshot-heading" className="space-y-7 rounded-2xl border border-border border-t-4 border-t-primary bg-card p-6 shadow-card sm:p-8">
        <div><p className="text-sm font-medium uppercase tracking-wide text-primary">{latest?.lab_name || "Lab report"}</p><h2 id="snapshot-heading" className="mt-2 text-xl font-semibold leading-snug sm:text-2xl">{total ? snapshotHeadline(counts) : "Results will appear here once your latest report is analysed."}</h2></div>

        {(() => { const key = latest ? parseInsights(latest.insights)?.headline : null; return key && latest ? <p className="flex flex-wrap items-baseline gap-x-2 rounded-lg bg-accent px-4 py-3 text-base"><span className="inline-flex items-center gap-1.5 font-semibold text-primary"><Lightbulb className="size-4 self-center" aria-hidden />Key insight:</span><span className="min-w-0">{key}</span><Button asChild variant="link" className="h-auto px-0 text-base"><Link to="/insights/$reportId" params={{ reportId: latest.id }}>See insights</Link></Button></p> : null; })()}

        {total > 0 && <div className="space-y-3">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>{RESULT_STATUSES.map(s => counts[s] > 0 && <div key={s} className={BAR_COLOR[s]} style={{ width: `${counts[s] * 100 / total}%` }} />)}</div>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">{RESULT_STATUSES.map(s => { const Icon = STATUS_ICON[s]; return <li key={s} className="inline-flex items-center gap-1.5"><Icon className={`size-4 ${ICON_COLOR[s]}`} aria-hidden /><span className="font-semibold tabular-nums text-foreground">{counts[s]}</span>{STATUS_LABEL[s]}</li>; })}</ul>
        </div>}

        <div className="space-y-3"><h3 className="font-semibold">Since last time</h3>
          {ordered.length < 2 ? <p className="text-muted-foreground">Upload another report to see how your results change.</p> : <ul className="flex flex-wrap gap-2">
            {([["closer", ArrowDown, "closer to range"], ["further", ArrowUp, "further from range"], ["same", ArrowRight, "about the same"]] as const).map(([k, Icon, label]) => <li key={k} className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-base text-accent-foreground"><Icon className="size-4 text-primary" aria-hidden /><span className="font-semibold tabular-nums">{trends[k]}</span>{label}</li>)}
          </ul>}
        </div>

        <div className="space-y-3 border-t border-border pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold"><ScanLine className="size-5 text-primary" aria-hidden />Worth a closer look</h3><Button asChild variant="link" className="h-auto px-0 text-base"><Link to="/trends">See all trends<ChevronRight aria-hidden /></Link></Button></div>
          {shortlist.length === 0 ? <p className="text-muted-foreground">{total ? "No results outside the lab's reference ranges." : "Nothing to show yet."}</p> : <ul className="space-y-2">
            {shortlist.map(r => { const s = normalizeStatus(r.status); const Icon = STATUS_ICON[s]; return <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl bg-background px-4 py-3">
              <div className="min-w-0"><p className="flex items-center gap-2 font-medium"><Icon className={`size-4 shrink-0 ${ICON_COLOR[s]}`} aria-label={STATUS_LABEL[s]} /><span className="truncate">{r.test_name ?? "Unnamed test"}</span></p><p className="mt-0.5 text-sm text-muted-foreground"><span className="font-semibold text-foreground">{r.value_raw ?? r.value_numeric ?? "Not available"}{r.unit ? ` ${r.unit}` : ""}</span> · Range {formatRange(r.ref_low, r.ref_high)}{r.unit && (r.ref_low != null || r.ref_high != null) ? ` ${r.unit}` : ""}</p></div>
              <div className="flex shrink-0 items-center gap-2"><MiniSpark values={historyFor(r)} label={`${r.test_name ?? "Test"} values over time`} /><TrendCell trend={parseTrend(r.trend)} unit={r.unit} compact /></div>
            </li>; })}
          </ul>}
        </div>
      </section>

      <section aria-labelledby="your-reports" className="space-y-4"><h2 id="your-reports" className="text-xl font-semibold">Your reports</h2>
        <ul className="space-y-2">{ordered.map(report => <li key={report.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 sm:flex sm:justify-between">
          <div className="min-w-0"><p className="font-medium">{dateLabel(report)}</p><p className="truncate text-sm text-muted-foreground">{report.title || report.lab_name || RECORD_TYPE_LABEL[normalizeRecordType(report.record_type)]}</p>{normalizeRecordType(report.record_type) !== "lab_report" && <p className="text-sm text-muted-foreground">{RECORD_TYPE_LABEL[normalizeRecordType(report.record_type)]}</p>}</div>
          <div className="flex shrink-0 items-center gap-3"><ReportStatus status={report.status} />{isStuck(report) && <ResumeButton id={report.id} status={report.status} />}{normalizeRecordType(report.record_type) === "lab_report" ? <Button variant="outline" size="sm" onClick={() => onSelect(report.id)} aria-label={`Open ${report.title || report.lab_name || "Lab report"} ${dateLabel(report)}`}>Open</Button> : <Button asChild variant="outline" size="sm"><Link to="/records/$recordId" params={{ recordId: report.id }}>Open</Link></Button>}<DeleteReportButton id={report.id} name={report.title || report.lab_name || "report"} onDeleted={() => { if (requested === report.id) onSelect(""); }} /></div>
        </li>)}</ul>
      </section>
    </>}
  </div>;
}
