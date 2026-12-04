import { describe, expect, it } from "vitest";
import { buildParameters, type TrendRow } from "@/lib/trends-presentation";
import {
  baseline,
  lineChartModel,
  plottedValue,
  seriesStyle,
} from "@/lib/trends-line-presentation";
const row = (overrides: Partial<TrendRow> = {}): TrendRow => ({
  id: "a",
  report_id: "a",
  test_key: "hdl",
  test_name: "HDL",
  value_numeric: 40,
  value_raw: "40",
  unit: "mg/dL",
  ref_low: 40,
  ref_high: null,
  status: "green",
  trend: null,
  reports: { report_date: "2026-03-12", created_at: null },
  ...overrides,
});
const parameter = (first: Partial<TrendRow> = {}, second: Partial<TrendRow> = {}) =>
  buildParameters([
    row(first),
    row({
      id: "b",
      report_id: "b",
      value_numeric: 50,
      reports: { report_date: "2026-04-12", created_at: null },
      ...second,
    }),
  ]);
describe("Trends line display rules", () => {
  it("plots actual values when all tests share mg/dL", () => {
    const model = lineChartModel(parameter(), "actual", false);
    expect(model.mode).toBe("actual");
    expect(model.unit).toBe("mg/dL");
    expect(model.data.map((d) => d.values[0])).toEqual([40, 50]);
  });
  it("starts at zero percent and displays a 25 percent change from 40 to 50", () => {
    const model = lineChartModel(parameter(), "change", false);
    expect(model.data.map((d) => d.values[0])).toEqual([0, 25]);
  });
  it("automatically uses percentage change when units are mixed", () => {
    const model = lineChartModel(
      buildParameters([row(), row({ test_key: "hemoglobin", unit: "g/dL", value_numeric: 14 })]),
      "actual",
      false,
    );
    expect(model.mode).toBe("change");
    expect(model.unit).toBeNull();
  });
  it("omits tests whose first value is zero", () => {
    expect(lineChartModel(parameter({ value_numeric: 0 }), "change", false).plotted).toHaveLength(
      0,
    );
  });
  it("does not skip an uncomparable first value to invent a later baseline", () => {
    const p = parameter({ value_numeric: null })[0];
    expect(p && baseline(p)).toBeNull();
  });
  it("does not calculate percentage changes across different units", () => {
    const p = parameter({}, { unit: "mmol/L" })[0];
    const point = p?.points[1];
    expect(p && point && plottedValue(p, point, "change")).toBeNull();
  });
  it("keeps a single parameter in actual mode even when its unit changed", () => {
    const model = lineChartModel(parameter({}, { unit: "mmol/L" }), "change", true);
    expect(model.mode).toBe("actual");
    expect(model.changedUnits).toHaveLength(1);
  });
  it("never puts an actual-value axis below zero", () => {
    expect(lineChartModel(parameter(), "actual", false).domain[0]).toBe(0);
  });
  it("includes the entire two-sided reference range", () => {
    const model = lineChartModel(
      parameter({ ref_low: 13, ref_high: 17 }, { value_numeric: 1, ref_low: 13, ref_high: 17 }),
      "actual",
      true,
    );
    expect(model.band).toEqual([13, 17]);
    expect(model.domain[1]).toBeGreaterThan(17);
  });
  it("shades upper-only ranges from axis minimum to 200", () => {
    const model = lineChartModel(parameter({}, { ref_low: null, ref_high: 200 }), "actual", true);
    expect(model.band).toEqual([0, 200]);
  });
  it("shades lower-only ranges from 40 to axis maximum", () => {
    const model = lineChartModel(parameter(), "actual", true);
    expect(model.band).toEqual([40, model.domain[1]]);
  });
  it("reuses the twelve colours with a different dash pattern", () => {
    expect(seriesStyle(12).color).toBe(seriesStyle(0).color);
    expect(seriesStyle(12).dash).toBe("8 4");
  });
});
