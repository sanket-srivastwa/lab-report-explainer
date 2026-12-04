import {
  chartGeometry,
  reportColumns,
  unitsDiffer,
  type Parameter,
  type TrendPoint,
} from "@/lib/trends-presentation";

export type ValueMode = "actual" | "change";
const unitOf = (point: TrendPoint) => (point.unit ?? "").trim();
export function sharedUnit(parameters: Parameter[]): string | null {
  const units = new Set(parameters.flatMap((p) => p.points.map(unitOf)));
  return units.size === 1 ? ([...units][0] ?? "") : null;
}
export function baseline(parameter: Parameter): TrendPoint | null {
  const first = parameter.points[0];
  return first?.value_numeric != null &&
    Number.isFinite(first.value_numeric) &&
    first.value_numeric !== 0
    ? first
    : null;
}
export function plottedValue(
  parameter: Parameter,
  point: TrendPoint,
  mode: ValueMode,
): number | null {
  const value = point.value_numeric;
  if (value == null || !Number.isFinite(value)) return null;
  if (mode === "actual") return value;
  const first = baseline(parameter);
  if (!first || first.value_numeric == null || unitOf(first) !== unitOf(point)) return null;
  return ((value - first.value_numeric) / Math.abs(first.value_numeric)) * 100;
}
export function lineChartModel(parameters: Parameter[], requestedMode: ValueMode, single: boolean) {
  const unit = sharedUnit(parameters);
  const mode = single ? "actual" : unit === null ? "change" : requestedMode;
  const plotted = mode === "change" ? parameters.filter((p) => baseline(p) != null) : parameters;
  const columns = reportColumns(parameters);
  const data = columns.map((column, index) => ({
    index,
    values: plotted.map((p) => {
      const point = p.points.find((pt) => pt.column === column.key);
      return point ? plottedValue(p, point, mode) : null;
    }),
  }));
  const values = data.flatMap((row) => row.values.filter((v): v is number => v != null));
  const only = single ? plotted[0] : undefined;
  const geometry = only && mode === "actual" ? chartGeometry(only.points) : null;
  const min = Math.min(0, ...values),
    max = Math.max(1, ...values);
  const pad = Math.max((max - min) * 0.12, 1);
  const domain: [number, number] =
    mode === "actual"
      ? [0, Math.max(max + pad, geometry?.domain[1] ?? 0)]
      : [min < 0 ? min - pad : 0, max + pad];
  const latest = only?.points.at(-1);
  const band: [number, number] | null =
    geometry?.band && latest ? [latest.ref_low ?? domain[0], latest.ref_high ?? domain[1]] : null;
  return {
    mode,
    unit,
    plotted,
    columns,
    data,
    domain,
    band,
    changedUnits: parameters.filter((p) => unitsDiffer(p.points)),
  };
}
export function seriesStyle(index: number) {
  return {
    color: `var(--trend-line-${(index % 12) + 1})`,
    dash: [undefined, "8 4", "2 4", "8 3 2 3"][Math.floor(index / 12) % 4],
  };
}
