import type { Json } from "@/integrations/supabase/types";
import { panelFor, type Panel } from "@/lib/report-presentation";
import { parseTrend } from "@/lib/records";

export type TrendRow = {
  id: string; report_id: string | null; test_key: string | null; test_name: string | null;
  value_numeric: number | null; value_raw: string | null; unit: string | null;
  ref_low: number | null; ref_high: number | null; status: string | null; trend: Json | null;
  reports: { report_date: string | null; created_at: string | null };
};
export type TrendPoint = TrendRow & { date: string; column: string };
export type Parameter = { key: string; name: string; panel: Panel; points: TrendPoint[] };
export function buildParameters(rows: TrendRow[]): Parameter[] {
  const groups = new Map<string, Parameter>();
  for (const row of rows) {
    const key = (row.test_key || row.test_name || "").trim().toLowerCase();
    const date = row.reports.report_date ?? row.reports.created_at?.slice(0, 10);
    if (!key || !date) continue;
    const group = groups.get(key) ?? { key, name: row.test_name || row.test_key || "Test", panel: panelFor(row), points: [] };
    group.points.push({ ...row, date, column: row.report_id ?? date });
    groups.set(key, group);
  }
  return [...groups.values()].map(group => ({ ...group, points: group.points.sort((a, b) => a.date.localeCompare(b.date) || (a.reports.created_at ?? "").localeCompare(b.reports.created_at ?? "") || a.column.localeCompare(b.column)) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
export function reportColumns(parameters: Parameter[]) {
  const columns = new Map<string, { key: string; date: string; created: string }>();
  for (const parameter of parameters) for (const point of parameter.points) {
    columns.set(point.column, { key: point.column, date: point.date, created: point.reports.created_at ?? "" });
  }
  return [...columns.values()].sort((a, b) => a.date.localeCompare(b.date) || a.created.localeCompare(b.created) || a.key.localeCompare(b.key));
}
export function unitsDiffer(points: TrendPoint[]) {
  return new Set(points.map(point => (point.unit ?? "").trim())).size > 1;
}
export function chartGeometry(points: TrendPoint[]) {
  const latest = points.at(-1);
  const values = points.flatMap(p => p.value_numeric != null && Number.isFinite(p.value_numeric) ? [p.value_numeric] : []);
  const low = latest?.ref_low ?? null;
  const high = latest?.ref_high ?? null;
  const validRange = (low != null || high != null) && !(low != null && high != null && low > high);
  const extents = [...values, ...(validRange && low != null ? [low] : []), ...(validRange && high != null ? [high] : [])];
  const min = extents.length ? Math.min(...extents) : 0;
  const max = extents.length ? Math.max(...extents) : 1;
  const pad = Math.max((max - min) * 0.15, Math.abs(max) * 0.05, 0.1);
  const domain = clampDomain([min - pad, max + pad], extents);
  const band: [number, number] | null = validRange ? [low ?? domain[0], high ?? domain[1]] : null;
  return { domain, band, connect: !unitsDiffer(points) };
}
export function shortDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
export function fullDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
export const MIXED_UNITS_NOTE = "Units differ between reports, so these values aren't compared.";
export const SINGLE_REPORT_NOTE = "Upload another report to see trends";
export function parameterSummary(parameter: Parameter) {
  if (unitsDiffer(parameter.points)) return MIXED_UNITS_NOTE;
  if (new Set(parameter.points.map(p => p.column)).size === 1) return SINGLE_REPORT_NOTE;
  const latest = parameter.points.at(-1);
  const trend = parseTrend(latest?.trend);
  const date = trend.previousDate ? ` since ${fullDate(trend.previousDate)}` : " since the previous report";
  if (trend.kind === "closer") return `Moved closer to the reference range${date}.`;
  if (trend.kind === "further") return `Moved further from the reference range${date}.`;
  if (trend.kind === "same") return `Stayed about the same${date}.`;
  return "No earlier comparable data for this parameter.";
}/** Never let the axis dip below 0 when every value and limit is non-negative. */
export function clampDomain(domain: [number, number], extents: number[]): [number, number] {
  return extents.every(v => v >= 0) ? [Math.max(0, domain[0]), domain[1]] : domain;
}
/** % outside that report's own range: 0 within range, (value − nearest limit) ÷ nearest limit × 100 otherwise. */
export function rangeDistancePercent(p: Pick<TrendRow, "value_numeric" | "ref_low" | "ref_high">): number | null {
  const { value_numeric: v, ref_low: low, ref_high: high } = p;
  if (v == null || !Number.isFinite(v) || (low == null && high == null) || (low != null && high != null && low > high)) return null;
  if (high != null && v > high) return high === 0 ? null : Math.round(((v - high) / Math.abs(high)) * 1000) / 10;
  if (low != null && v < low) return low === 0 ? null : Math.round(((v - low) / Math.abs(low)) * 1000) / 10;
  return 0;
}
export function everOutside(parameter: Parameter) {
  return parameter.points.some(p => { const d = rangeDistancePercent(p); return d != null && d !== 0; });
}
export function statusCountsByReport(parameters: Parameter[]) {
  return reportColumns(parameters).map(column => {
    const counts = { key: column.key, date: column.date, green: 0, yellow: 0, red: 0, needs_review: 0 };
    for (const parameter of parameters) for (const point of parameter.points) if (point.column === column.key) {
      const s = point.status === "green" || point.status === "yellow" || point.status === "red" ? point.status : "needs_review";
      counts[s] += 1;
    }
    return counts;
  });
}
export type StatusFilter = "all" | "yellow" | "red";
export function filterParameters(parameters: Parameter[], panels: string[], status: StatusFilter) {
  return parameters.filter(p => (!panels.length || panels.includes(p.panel)) && (status === "all" || p.points.some(pt => pt.status === status)));
}
