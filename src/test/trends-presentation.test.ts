import { describe, expect, it } from "vitest";
import { buildParameters, chartGeometry, parameterSummary, reportColumns, unitsDiffer, type TrendRow } from "@/lib/trends-presentation";

const row = (overrides: Partial<TrendRow> = {}): TrendRow => ({ id: "a", report_id: "report-a", test_key: "hemoglobin", test_name: "Hemoglobin", value_numeric: 14, value_raw: "14", unit: "g/dL", ref_low: 13, ref_high: 17, status: "green", trend: null, reports: { report_date: "2026-03-12", created_at: "2026-03-12T12:00:00Z" }, ...overrides });
const points = (rows: TrendRow[]) => buildParameters(rows)[0]?.points ?? [];
describe("Trends presentation", () => {
  it("keeps tests with non-numeric values and groups by panel", () => {
    const parameters = buildParameters([row({ value_numeric: null, value_raw: "Please check" })]);
    expect(parameters[0]?.panel).toBe("Blood Count");
    expect(parameters[0]?.points[0]?.value_raw).toBe("Please check");
  });
  it("keeps reports on the same date separate and sorts oldest to newest", () => {
    expect(reportColumns(buildParameters([row({ report_id: "b", reports: { report_date: "2026-03-12", created_at: "2026-03-12T13:00:00Z" } }), row(), row({ report_id: "c", reports: { report_date: "2026-02-01", created_at: null } })])).map(c => c.key)).toEqual(["c", "report-a", "b"]);
  });
  it("includes the whole two-sided range even when every value is below it", () => {
    const geometry = chartGeometry(points([row({ value_numeric: 1 })]));
    expect(geometry.band).toEqual([13, 17]);
    expect(geometry.domain[0]).toBeLessThan(1);
    expect(geometry.domain[1]).toBeGreaterThan(17);
  });
  it("shades an upper-only range from the axis minimum to 200", () => {
    const geometry = chartGeometry(points([row({ value_numeric: 220, ref_low: null, ref_high: 200 })]));
    expect(geometry.band).toEqual([geometry.domain[0], 200]);
  });
  it("shades a lower-only range from 40 to the axis maximum", () => {
    const geometry = chartGeometry(points([row({ value_numeric: 30, ref_low: 40, ref_high: null })]));
    expect(geometry.band).toEqual([40, geometry.domain[1]]);
  });
  it("does not connect values when units changed", () => {
    const p = points([row(), row({ id: "b", report_id: "b", unit: "mg/dL" })]);
    expect(unitsDiffer(p)).toBe(true);
    expect(chartGeometry(p).connect).toBe(false);
  });
  it("does not invent a range when none was provided", () => {
    expect(chartGeometry(points([row({ ref_low: null, ref_high: null })])).band).toBeNull();
  });
  it("uses only persisted comparison data without recalculating directions", () => {
    const parameter = buildParameters([row(), row({ id: "b", report_id: "b", value_numeric: 999, trend: { direction: "closer_to_range", previous_date: "2026-03-12" }, reports: { report_date: "2026-04-12", created_at: null } })])[0];
    expect(parameter && parameterSummary(parameter)).toBe("Moved closer to the reference range since 12 Mar 2026.");
  });
});import { clampDomain, rangeDistancePercent } from "@/lib/trends-presentation";
describe("Trends overview calculations", () => {
  it("counts in-range values as 0", () => expect(rangeDistancePercent({ value_numeric: 15, ref_low: 13, ref_high: 17 })).toBe(0));
  it("measures above the upper limit as a positive percent", () => expect(rangeDistancePercent({ value_numeric: 240, ref_low: null, ref_high: 200 })).toBe(20));
  it("measures below the lower limit as a negative percent", () => expect(rangeDistancePercent({ value_numeric: 30, ref_low: 40, ref_high: null })).toBe(-25));
  it("has no distance without a range", () => expect(rangeDistancePercent({ value_numeric: 5, ref_low: null, ref_high: null })).toBeNull());
  it("never takes the axis below 0 for non-negative values", () => expect(clampDomain([-1.25, 50], [3, 40])[0]).toBe(0));
});
