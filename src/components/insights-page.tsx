import { Suspense } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { ArrowLeft, FileText, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReportInsights } from "@/components/report-insights";
import { ReportsLoading } from "@/components/reports-loading";
import { reportsQuery } from "@/lib/reports-query";
import { reportQuery } from "@/lib/report-queries";
import { insightReports, type InsightSection } from "@/lib/insights-presentation";
import { reportDate, type ReportEntry } from "@/lib/reports-overview";
import { PersonNote } from "@/components/person-picker";

/** Switch between the cross-report health picture and single-report insights. */
export function InsightsViewTabs({ active }: { active: "all" | "report" }) {
  const base = "inline-flex h-9 shrink-0 items-center rounded-md px-3 text-sm font-medium transition-colors";
  const on = "bg-primary text-primary-foreground", off = "text-foreground hover:bg-background";
  return <nav aria-label="Insights view" className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-muted p-1 print:hidden">
    <Link to="/insights" aria-current={active === "all" ? "page" : undefined} className={`${base} ${active === "all" ? on : off}`}>Across all reports</Link>
    <Link to="/insights" search={{ view: "report" }} aria-current={active === "report" ? "page" : undefined} className={`${base} ${active === "report" ? on : off}`}>By report</Link>
  </nav>;
}
export function InsightsNotFound() {
  return <div className="space-y-4"><h1 className="text-3xl font-semibold">Report not found</h1><Button asChild variant="outline"><Link to="/insights"><ArrowLeft aria-hidden />Back to Insights</Link></Button></div>;
}
export function InsightsError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return <div role="alert" className="space-y-4"><p>{error instanceof Error ? error.message : "Could not load insights."}</p><Button variant="outline" onClick={() => { void router.invalidate(); reset(); }}>Try again</Button></div>;
}
export function InsightsPage({ reportId, section, onSectionChange, onReportChange }: { reportId?: string; section: InsightSection; onSectionChange: (section: InsightSection) => void; onReportChange: (id: string) => void }) {
  const { data: allReports } = useSuspenseQuery(reportsQuery());
  const reports = insightReports(allReports);
  const selected = reportId ?? reports[0]?.id;
  return <div className="space-y-6">
    <div className="flex flex-wrap gap-x-6 gap-y-2 print:hidden"><Button asChild variant="link" className="h-auto px-0"><Link to="/trends"><ArrowLeft aria-hidden />Back to Trends</Link></Button>{selected && <Button asChild variant="link" className="h-auto px-0"><Link to="/reports/$reportId" params={{ reportId: selected }}><ArrowLeft aria-hidden />Back to report</Link></Button>}</div>
    {!selected ? <><h1 className="text-3xl font-semibold">Insights</h1><PersonNote /><div className="space-y-4 py-12 text-center"><FileText className="mx-auto size-10 text-primary" aria-hidden /><h2 className="text-xl font-semibold">No reports yet</h2><p className="text-muted-foreground">Upload a lab report to see possible explanations for your results.</p><Button asChild><Link to="/upload"><Upload aria-hidden />Upload report</Link></Button></div></> : <Suspense fallback={<ReportsLoading />}><SelectedInsights key={selected} reportId={selected} reports={reports} section={section} onSectionChange={onSectionChange} onReportChange={onReportChange} /></Suspense>}
  </div>;
}
function SelectedInsights({ reportId, reports, section, onSectionChange, onReportChange }: { reportId: string; reports: ReportEntry[]; section: InsightSection; onSectionChange: (section: InsightSection) => void; onReportChange: (id: string) => void }) {
  const { data: report } = useSuspenseQuery({ ...reportQuery(reportId), refetchInterval: q => q.state.data?.status === "processing" || q.state.data?.status === "uploaded" ? 3000 : false });
  const selector = <label className="flex min-w-0 flex-col gap-1 text-sm font-medium print:hidden">Report<select aria-label="Report" value={reportId} onChange={event => onReportChange(event.target.value)} className="h-10 w-full max-w-full rounded-md border border-input bg-background px-3 text-base text-foreground sm:max-w-80">{reports.map(item => { const date = reportDate(item); return <option key={item.id} value={item.id}>{date ? new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Date not provided"} – {item.lab_name || item.title || "Lab report"}</option>; })}</select></label>;
  if (report.status !== "done") return <div className="space-y-5"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><h1 className="text-3xl font-semibold">Insights</h1>{selector}</div><p role="status" className="text-muted-foreground">Insights will be available once this report has finished processing.</p><Button asChild variant="outline"><Link to="/reports/$reportId" params={{ reportId }}><FileText aria-hidden />View report</Link></Button></div>;
  return <ReportInsights reportId={reportId} insights={report.insights} generatedAt={report.insights_generated_at} reportSelector={selector} section={section} onSectionChange={onSectionChange} />;
}
