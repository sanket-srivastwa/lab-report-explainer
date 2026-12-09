/**
 * Cross-report series and persistence, decided in code (never by AI) so the same uploads
 * always produce the same "dots". Display-only grouping lives in trends-presentation.ts;
 * this module is for reasoning across every report on file.
 */
import { buildParameters, rangeDistancePercent, unitsDiffer, type Parameter, type TrendRow } from "@/lib/trends-presentation";

export type Direction = "low" | "high" | "in_range" | "unknown";
export type SeriesPoint = {
  date: string; value: number | null; value_raw: string | null; unit: string | null;
  ref_low: number | null; ref_high: number | null; status: string | null;
  direction: Direction; distance_pct: number | null;
};
export type Series = { key: string; name: string; unit: string | null; mixed_units: boolean; points: SeriesPoint[] };
export type PersistentFinding = {
  key: string; name: string; direction: "low" | "high";
  outside_count: number; total_count: number; first_outside: string; last_outside: string;
  latest_direction: Direction; drift: "toward_range" | "away_from_range" | "steady" | "single";
};

export function directionOf(p: Pick<TrendRow, "value_numeric" | "ref_low" | "ref_high">): Direction {
  const { value_numeric: v, ref_low: low, ref_high: high } = p;
  if (v == null || !Number.isFinite(v) || (low == null && high == null) || (low != null && high != null && low > high)) return "unknown";
  if (low != null && v < low) return "low";
  if (high != null && v > high) return "high";
  return "in_range";
}

export function toSeries(parameter: Parameter): Series {
  const points = parameter.points.map(p => ({
    date: p.date, value: p.value_numeric, value_raw: p.value_raw, unit: p.unit,
    ref_low: p.ref_low, ref_high: p.ref_high, status: p.status,
    direction: directionOf(p), distance_pct: rangeDistancePercent(p),
  }));
  return { key: parameter.key, name: parameter.name, unit: parameter.points.at(-1)?.unit ?? null, mixed_units: unitsDiffer(parameter.points), points };
}

export const buildSeries = (rows: TrendRow[]): Series[] => buildParameters(rows).map(toSeries);

/** A test counts as persistent when it is outside its range, in the same direction, in at least `min` reports. */
export function persistentFindings(series: Series[], min = 2): PersistentFinding[] {
  const out: PersistentFinding[] = [];
  for (const s of series) {
    for (const direction of ["low", "high"] as const) {
      const hits = s.points.filter(p => p.direction === direction);
      if (hits.length < min) continue;
      out.push({
        key: s.key, name: s.name, direction,
        outside_count: hits.length, total_count: s.points.length,
        first_outside: hits[0]!.date, last_outside: hits.at(-1)!.date,
        latest_direction: s.points.at(-1)?.direction ?? "unknown",
        drift: driftOf(s),
      });
    }
  }
  return out.sort((a, b) => b.outside_count - a.outside_count || a.name.localeCompare(b.name));
}

/** Compares the last two points' distance from range; mixed units are never compared. */
export function driftOf(s: Series): PersistentFinding["drift"] {
  if (s.mixed_units) return "single";
  const d = s.points.flatMap(p => p.distance_pct == null ? [] : [Math.abs(p.distance_pct)]);
  const prev = d.at(-2), last = d.at(-1);
  if (prev == null || last == null) return "single";
  if (Math.abs(last - prev) < 2) return "steady";
  return last < prev ? "toward_range" : "away_from_range";
}

/** Tests outside their range in only the latest report, so single new abnormalities still count. */
export function latestOutside(series: Series[]) {
  return series.flatMap(s => {
    const last = s.points.at(-1);
    return last && (last.direction === "low" || last.direction === "high") ? [{ key: s.key, name: s.name, direction: last.direction, date: last.date }] : [];
  });
}

export function monthLabel(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}
