import type { ReactNode } from "react";
import { FileText, Upload, ArrowLeft, ArrowRight, CheckCircle2, Loader2, AlertCircle, Clock } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ComparisonCards, CloserLookCard } from "@/components/report-details-presentation";
import { TrendsStatusGrid } from "@/components/trends-status-grid";
import { buildParameters, fullDate, type TrendRow } from "@/lib/trends-presentation";
import { newestReports, reportDate, selectedReportId, type ReportEntry } from "@/lib/reports-overview";

function ReportStatus({ status }: { status: string | null }) {
  const state = status ?? "uploaded";
  const Icon = state === "done" ? CheckCircle2 : state === "processing" ? Loader2 : state === "failed" ? AlertCircle : Clock;
  const color = state === "done" ? "text-primary" : state === "failed" ? "text-destructive" : state === "processing" ? "text-warning-fg" : "text-muted-foreground";
  return <span className={`inline-flex items-center gap-1.5 text-sm capitalize ${color}`}><Icon className={`size-4 ${state === "processing" ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden />{state}</span>;
}

export function ReportsOverview({ reports, rows, requested, onSelect, renderDetails }: {
  reports: ReportEntry[]; rows: TrendRow[]; requested?: string; onSelect: (id: string) => void; renderDetails: (id: string) => ReactNode;
}) {
  const ordered = newestReports(reports);
  const selected = selectedReportId(ordered, requested);
  const latest = ordered[0];
  const parameters = buildParameters(rows.filter(row => reports.some(report => report.id === row.report_id)));
  const latestResults = rows.filter(row => row.report_id === latest?.id).map(row => ({ ...row, explanation: null }));
  const dates = ordered.flatMap(report => { const date = reportDate(report); return date ? [{ key: report.id, date, created: report.created_at ?? "" }] : []; }).reverse();
  const first = dates[0];
  const last = dates.at(-1);
  const showLatest = () => { if (latest) onSelect(latest.id); };
  return <div className="min-w-0 space-y-8">
    <div className="space-y-5 border-b border-border pb-6">
      <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-2xl font-semibold">My reports</h1><Button asChild><Link to="/upload"><Upload aria-hidden />Upload report</Link></Button></div>
      <div className="w-full max-w-lg space-y-2"><label htmlFor="reports-view" className="font-medium">View</label>
        <Select value={selected ?? "overview"} onValueChange={id => onSelect(id === "overview" ? "" : id)}><SelectTrigger id="reports-view" className="h-auto min-h-11 bg-card text-base [&>span]:whitespace-normal"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="overview" className="text-base">All reports (overview)</SelectItem>{ordered.map(report => <SelectItem key={report.id} value={report.id} className="text-base">{reportDate(report) ? fullDate(reportDate(report) ?? "") : "Date not provided"} – {report.lab_name || "Lab report"}</SelectItem>)}</SelectContent></Select>
      </div>
    </div>
    {!reports.length ? <div className="py-12 text-center"><FileText className="mx-auto size-10 text-muted-foreground" aria-hidden /><p className="mt-4 font-medium">No reports yet</p><p className="mt-2 text-muted-foreground">Your uploaded reports will appear here.</p></div> : selected ? <>
      {reports.length === 1 ? <p className="border-l-2 border-primary pl-4 text-muted-foreground">Upload another report to see how your results change over time.</p> : <Button variant="link" className="h-auto px-0 text-base" onClick={() => onSelect("")}><ArrowLeft aria-hidden />Back to overview</Button>}
      {renderDetails(selected)}
    </> : <>
      <p className="text-muted-foreground">{reports.length} reports, {first && last ? `${fullDate(first.date)} – ${fullDate(last.date)}` : "dates not provided"}, {parameters.length} tests tracked</p>
      <section className="space-y-4" aria-label="Latest report comparison"><div><h2 className="text-xl font-semibold">Latest report versus the previous one</h2><p className="mt-1 text-sm text-muted-foreground">{latest?.lab_name || "Lab report"}{latest && reportDate(latest) ? ` · ${fullDate(reportDate(latest) ?? "")}` : ""}</p></div><ComparisonCards results={latestResults} overview /></section>
      <TrendsStatusGrid key={latest?.id} parameters={parameters} collapsedByDefault {...(latest ? { latestReportId: latest.id } : {})} reportDates={dates} />
      <CloserLookCard results={latestResults} onShowAll={showLatest} />
      <section aria-labelledby="uploaded-reports" className="space-y-3"><h2 id="uploaded-reports" className="text-xl font-semibold">Uploaded reports</h2><ul className="divide-y divide-border border-y border-border">{ordered.map(report => <li key={report.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="min-w-0"><p className="font-medium break-words">{report.lab_name || "Lab report"}</p><p className="text-sm text-muted-foreground">{reportDate(report) ? fullDate(reportDate(report) ?? "") : "Date not provided"}</p></div><div className="flex items-center gap-5"><ReportStatus status={report.status} /><Button variant="link" className="h-auto px-0 text-base" onClick={() => onSelect(report.id)} aria-label={`Open ${report.lab_name || "Lab report"} ${reportDate(report) ?? ""}`}>Open<ArrowRight aria-hidden /></Button></div></li>)}</ul></section>
    </>}
  </div>;
}