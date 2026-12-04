import { outsideRange } from "@/lib/report-presentation";
import type { Parameter } from "@/lib/trends-presentation";

export type ReportEntry = { id: string; lab_name: string | null; report_date: string | null; created_at: string | null; status: string | null };
export const reportDate = (report: ReportEntry) => report.report_date ?? report.created_at?.slice(0, 10) ?? null;
export function newestReports(reports: ReportEntry[]) {
  return [...reports].sort((a, b) => (reportDate(b) ?? "").localeCompare(reportDate(a) ?? "") || (b.created_at ?? "").localeCompare(a.created_at ?? "") || b.id.localeCompare(a.id));
}
export function selectedReportId(reports: ReportEntry[], requested?: string) {
  if (requested && reports.some(r => r.id === requested)) return requested;
  return reports.length === 1 ? reports[0]?.id ?? null : null;
}
export function gridVisibleParameters(parameters: Parameter[], collapsed: boolean, latestReportId?: string) {
  if (!collapsed) return parameters;
  return parameters.filter(parameter => {
    const latest = latestReportId ? parameter.points.find(p => p.report_id === latestReportId) : parameter.points.at(-1);
    return latest ? outsideRange(latest) : false;
  });
}