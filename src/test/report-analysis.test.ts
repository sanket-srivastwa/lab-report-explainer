import { describe, expect, it } from "vitest";
import { classifyResult, compareResult, type ExtractedResult } from "@/lib/report-analysis";
const row: ExtractedResult = { test_name: "Hemoglobin", test_key: "hemoglobin", value_raw: "14", value_numeric: 14, unit: "g/dL", ref_low: 12, ref_high: 16, confidence: 0.98, critical_flag: false };
const previous = [{ test_key: "hemoglobin", value_numeric: 10, value_raw: "10", unit: "g/dL", date: "2026-11-01" }];
describe("direct report comparison", () => {
  it("compares the first report with its own printed lab range", () => { expect(classifyResult(row)).toBe("green"); expect(classifyResult({ ...row, value_numeric: 17 })).toBe("yellow"); });
  it("does not invent a reference range", () => { expect(classifyResult({ ...row, ref_low: null, ref_high: null })).toBe("needs_review"); });
  it("compares a later report with the earlier matching test", () => { expect(compareResult(row, "2026-12-01", previous)).toEqual({ direction: "closer_to_range", previous_value: "10", previous_date: "2026-11-01" }); });
  it("has no historical comparison for the first report", () => { expect(compareResult(row, "2026-12-01", []).direction).toBe("not_comparable"); });
  it("excludes future reports and different units", () => { expect(compareResult(row, "2026-10-01", previous).direction).toBe("not_comparable"); expect(compareResult({ ...row, unit: "g/L" }, "2026-12-01", previous).direction).toBe("not_comparable"); });
  it("uses red for an explicit critical flag, or a level past the code's critical limits", () => {
    expect(classifyResult({ ...row, value_numeric: 9 })).toBe("yellow");
    expect(classifyResult({ ...row, value_numeric: 9, critical_flag: true })).toBe("red");
    expect(classifyResult({ ...row, value_numeric: 2 })).toBe("red");
  });
});
