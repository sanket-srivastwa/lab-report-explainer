import { describe, expect, it } from "vitest";
import { closerLook, formatRange, historyPoints, panelFor, trendCounts, type DisplayResult } from "@/lib/report-presentation";

const row = (id: string, status: string, value: number): DisplayResult => ({ id, status, value_numeric: value, ref_low: 13, ref_high: 17, test_name: id, test_key: id, value_raw: String(value), unit: "g/dL", trend: null, explanation: null });
describe("Report Details presentation rules", () => {
  it("counts all four existing comparison categories", () => {
    expect(trendCounts([{ trend: "closer_to_range" }, { trend: "further_from_range" }, { trend: "about_the_same" }, { trend: "in_range_both_times" }, { trend: "not_comparable" }])).toEqual({ closer: 1, further: 1, same: 2, none: 1 });
  });
  it("lists only outside-range tests, red before yellow", () => {
    expect(closerLook([row("yellow", "yellow", 18), row("normal", "green", 15), row("red", "red", 8)]).map(r => r.id)).toEqual(["red", "yellow"]);
  });
  it("limits the closer-look list to six tests", () => {
    expect(closerLook(Array.from({ length: 8 }, (_, i) => row(String(i), "yellow", 18)))).toHaveLength(6);
  });
  it("formats complete and one-sided reference ranges without missing limits", () => {
    expect(formatRange(13, 17)).toBe("13.0 – 17.0");
    expect(formatRange(null, 200)).toBe("Below 200");
    expect(formatRange(40, null)).toBe("Above 40");
    expect(formatRange(null, null)).toBe("Not provided");
  });
  it("preserves unknown tests in a fallback panel", () => {
    expect(panelFor(row("Hemoglobin", "green", 15))).toBe("Blood Count");
    expect(panelFor(row("Unrecognised test", "green", 15))).toBe("Other tests");
  });
  it("charts matching tests across reports in date order without mixing units", () => {
    const test = row("Hemoglobin", "green", 15);
    expect(historyPoints(test, [
      { ...test, value_numeric: 15, reports: { report_date: "2026-12-04", created_at: null } },
      { ...test, value_numeric: 12, reports: { report_date: "2026-01-01", created_at: null } },
      { ...test, unit: "mg/dL", value_numeric: 999, reports: { report_date: "2026-02-01", created_at: null } },
    ])).toEqual([{ date: "2026-01-01", value: 12 }, { date: "2026-12-04", value: 15 }]);
  });
});