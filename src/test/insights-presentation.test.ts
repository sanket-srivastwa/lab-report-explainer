import { describe, expect, it } from "vitest";
import { insightReports, insightsSearch } from "@/lib/insights-presentation";

describe("Insights report selection", () => {
  it("opens the latest lab report and orders the dropdown newest first", () => {
    const reports = insightReports([
      { id: "old", lab_name: "Lab", report_date: "2026-07-12", created_at: "2026-12-06", status: "done", record_type: "lab_report" },
      { id: "new", lab_name: "Lab", report_date: "2026-07-18", created_at: "2026-12-05", status: "done", record_type: "lab_report" },
      { id: "prescription", lab_name: null, report_date: "2026-12-06", created_at: "2026-12-06", status: "uploaded", record_type: "prescription" },
    ]);
    expect(reports.map(report => report.id)).toEqual(["new", "old"]);
  });
  it("has no selection when there are no reports", () => { expect(insightReports([])[0]).toBeUndefined(); });
  it("uses the first section by default and validates shared URL section selection", () => {
    expect(insightsSearch({})).toEqual({});
    expect(insightsSearch({ section: "invalid" })).toEqual({});
    expect(insightsSearch({ section: "questions" })).toEqual({ section: "questions" });
    expect(insightsSearch({ section: "lifestyle" })).toEqual({ section: "lifestyle" });
  });
});
