import { describe, expect, it } from "vitest";
import { gridVisibleParameters, newestReports, selectedReportId, snapshotHeadline, type ReportEntry } from "@/lib/reports-overview";
import { buildParameters, type TrendRow } from "@/lib/trends-presentation";

const report = (id: string, date: string): ReportEntry => ({ id, report_date: date, created_at: `${date}T12:00:00Z`, lab_name: "Test Lab", status: "done" });
const row = (id: string, value: number, reportId = "latest"): TrendRow => ({ id, report_id: reportId, test_key: id, test_name: id, value_numeric: value, value_raw: String(value), unit: "mg/dL", ref_low: 70, ref_high: 99, status: "yellow", trend: null, reports: { report_date: "2026-07-18", created_at: null } });
describe("Reports overview presentation", () => {
  it("keeps every upload type in the newest-first reports list", () => {
    const uploads = ["lab_report", "prescription", "imaging", "other"].map((record_type, i) => ({ ...report(record_type, `2026-07-${15 + i}`), record_type }));
    expect(newestReports(uploads).map(r => r.id)).toEqual(["other", "imaging", "prescription", "lab_report"]);
  });
  it("defaults to overview when more than one report exists", () => {
    expect(selectedReportId([report("first", "2026-03-12"), report("latest", "2026-07-18")])).toBeNull();
  });
  it("shows the snapshot even when only one report exists", () => {
    expect(selectedReportId([report("only", "2026-07-18")])).toBeNull();
  });
  it("summarises the latest report's statuses", () => {
    expect(snapshotHeadline({ green: 9, yellow: 7, red: 0, needs_review: 1 })).toBe("17 tests in your latest report: 9 within range, 7 need attention, 1 needs review.");
  });
  it("selects an existing report and rejects unknown selections", () => {
    const reports = [report("first", "2026-03-12"), report("latest", "2026-07-18")];
    expect(selectedReportId(reports, "first")).toBe("first");
    expect(selectedReportId(reports, "unknown")).toBeNull();
  });
  it("orders dropdown reports by report date newest first without changing input", () => {
    const reports = [report("first", "2026-03-12"), report("latest", "2026-07-18")];
    expect(newestReports(reports).map(r => r.id)).toEqual(["latest", "first"]);
    expect(reports[0]?.id).toBe("first");
  });
  it("keeps only latest-report outside-range tests visible in collapsed panels", () => {
    const parameters = buildParameters([row("outside", 110), row("within", 90), row("old-only", 200, "previous")]);
    expect(gridVisibleParameters(parameters, true, "latest").map(p => p.key)).toEqual(["outside"]);
    expect(gridVisibleParameters(parameters, false, "latest")).toHaveLength(3);
  });
});