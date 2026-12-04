import type { Json } from "@/integrations/supabase/types";
import { parseTrend, type TrendKind } from "@/lib/records";

export type DisplayResult = {
  id: string; test_name: string | null; test_key: string | null;
  value_raw: string | null; value_numeric: number | null; unit: string | null;
  ref_low: number | null; ref_high: number | null; status: string | null;
  trend: Json | null; explanation: Json | null;
};
export const PANELS = ["Blood Count", "Lipids", "Diabetes", "Thyroid", "Vitamins", "Liver/Kidney", "Electrolytes", "Other tests"] as const;
export type Panel = typeof PANELS[number];
const PANEL_PATTERNS: [Panel, RegExp][] = [
  ["Blood Count", /\b(hemoglobin|haemoglobin|hgb|hb|hematocrit|haematocrit|hct|rbc|wbc|mcv|mch|mchc|rdw|mpv|platelets?|leukocytes?|lymphocytes?|neutrophils?|monocytes?|eosinophils?|basophils?|cbc|blood count)\b/],
  ["Lipids", /\b(cholesterol|hdl|ldl|vldl|triglycerides?|lipid|apolipoprotein)\b/],
  ["Diabetes", /\b(glucose|hba1c|a1c|glycated|insulin|blood sugar|eag)\b/],
  ["Thyroid", /\b(tsh|t3|t4|thyroid|thyroxine|triiodothyronine)\b/],
  ["Vitamins", /\b(vitamin|b12|folate|folic|ferritin|iron)\b/],
  ["Electrolytes", /\b(sodium|potassium|chloride|bicarbonate|calcium|magnesium|phosphorus|phosphate|electrolyte)\b/],
  ["Liver/Kidney", /\b(alt|ast|alp|sgpt|sgot|ggt|bilirubin|albumin|protein|creatinine|urea|bun|egfr|uric|liver|kidney)\b/],
];
export function panelFor(row: Pick<DisplayResult, "test_name" | "test_key">): Panel {
  const text = `${row.test_key ?? ""} ${row.test_name ?? ""}`.toLowerCase().replace(/[_-]/g, " ");
  return PANEL_PATTERNS.find(([, pattern]) => pattern.test(text))?.[0] ?? "Other tests";
}
export function trendCounts(rows: Pick<DisplayResult, "trend">[]): Record<TrendKind, number> {
  const counts = { closer: 0, further: 0, same: 0, none: 0 };
  for (const row of rows) counts[parseTrend(row.trend).kind] += 1;
  return counts;
}
export function outsideRange(row: Pick<DisplayResult, "value_numeric" | "ref_low" | "ref_high">) {
  const { value_numeric: value, ref_low: low, ref_high: high } = row;
  if (value == null || (low != null && high != null && low > high)) return false;
  return (low != null && value < low) || (high != null && value > high);
}
export function closerLook(rows: DisplayResult[], limit = 6) {
  return rows.filter(outsideRange).sort((a, b) => {
    const rank = (status: string | null) => status === "red" ? 0 : status === "yellow" ? 1 : 2;
    return rank(a.status) - rank(b.status) || (a.test_name ?? "").localeCompare(b.test_name ?? "");
  }).slice(0, limit);
}
export function formatRange(low: number | null, high: number | null) {
  if (low == null && high == null) return "Not provided";
  if (low == null) return `Below ${high}`;
  if (high == null) return `Above ${low}`;
  const decimal = !Number.isInteger(low) || !Number.isInteger(high);
  return `${decimal ? low.toFixed(Math.max(1, String(low).split(".")[1]?.length ?? 0)) : low.toFixed(1)} – ${decimal ? high.toFixed(Math.max(1, String(high).split(".")[1]?.length ?? 0)) : high.toFixed(1)}`;
}
export type HistoryRow = {
  test_key: string | null; test_name: string | null; value_numeric: number | null; unit: string | null;
  reports: { report_date: string | null; created_at: string | null };
};
export function historyPoints(row: Pick<DisplayResult, "test_key" | "test_name" | "unit">, history: HistoryRow[]) {
  const key = (row.test_key ?? row.test_name ?? "").toLowerCase();
  return history.filter(r => key && (r.test_key ?? r.test_name ?? "").toLowerCase() === key && r.unit === row.unit)
    .flatMap(r => {
      const date = r.reports.report_date ?? r.reports.created_at?.slice(0, 10);
      return r.value_numeric != null && date ? [{ date, value: r.value_numeric }] : [];
    }).sort((a, b) => a.date.localeCompare(b.date));
}