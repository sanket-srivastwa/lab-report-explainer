import { newestReports, type ReportEntry } from "@/lib/reports-overview";
import { normalizeRecordType } from "@/lib/records";

export const INSIGHT_SECTIONS = ["explanations", "questions", "lifestyle"] as const;
export type InsightSection = typeof INSIGHT_SECTIONS[number];
export type InsightsView = "all" | "report";
export function insightsSearch(search: Record<string, unknown>): { section?: InsightSection; view?: InsightsView } {
  const section = search["section"];
  const out: { section?: InsightSection; view?: InsightsView } = section === "questions" || section === "lifestyle" || section === "explanations" ? { section } : {};
  if (search["view"] === "report") out.view = "report";
  return out;
}
export function insightReports(reports: ReportEntry[]) {
  return newestReports(reports.filter(report => normalizeRecordType(report.record_type) === "lab_report"));
}
