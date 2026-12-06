import { newestReports, type ReportEntry } from "@/lib/reports-overview";
import { normalizeRecordType } from "@/lib/records";

export const INSIGHT_SECTIONS = ["explanations", "questions", "lifestyle"] as const;
export type InsightSection = typeof INSIGHT_SECTIONS[number];
export function insightsSearch(search: Record<string, unknown>): { section?: InsightSection } {
  const section = search["section"];
  return section === "questions" || section === "lifestyle" || section === "explanations" ? { section } : {};
}
export function insightReports(reports: ReportEntry[]) {
  return newestReports(reports.filter(report => normalizeRecordType(report.record_type) === "lab_report"));
}
