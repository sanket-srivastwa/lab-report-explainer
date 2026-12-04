import { useState } from "react";
import {
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { normalizeStatus } from "@/lib/result-status";
import { formatRange, outsideRange } from "@/lib/report-presentation";
import {
  fullDate,
  shortDate,
  unitsDiffer,
  SINGLE_REPORT_NOTE,
  type Parameter,
} from "@/lib/trends-presentation";
import { lineChartModel, seriesStyle, type ValueMode } from "@/lib/trends-line-presentation";

export function TrendsLineChart({
  parameters,
  single = false,
}: {
  parameters: Parameter[];
  single?: boolean;
}) {
  const [requestedMode, setMode] = useState<ValueMode>("actual");
  const [hidden, setHidden] = useState<string[]>([]);
  const [hovered, setHovered] = useState<string | null>(null);
  const model = lineChartModel(parameters, requestedMode, single);
  const { mode, unit, plotted, columns, data, domain, band, changedUnits } = model;
  const only = single ? parameters[0] : undefined;
  const latest = only?.points.at(-1);
  const axisTitle =
    mode === "actual" ? unit || latest?.unit || "Value" : "Change since your first report (%)";
  const excluded = parameters.filter((p) => !plotted.includes(p));
  return (
    <section className="min-w-0 space-y-5" aria-label="Report trends chart">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">{only?.name ?? "Results over time"}</h2>
        <div
          className="flex max-w-full flex-wrap gap-1 rounded-lg border border-border bg-card p-1"
          role="group"
          aria-label="Chart values"
        >
          {(
            [
              ["actual", "Actual values"],
              ["change", "Change since first report"],
            ] as const
          ).map(([value, label]) => (
            <span
              key={value}
              title={
                value === "actual" && unit === null && !single
                  ? "Not available when tests use different units"
                  : single && value === "change"
                    ? "Single parameters show actual values"
                    : undefined
              }
            >
              <Button
                size="sm"
                variant={mode === value ? "default" : "ghost"}
                aria-pressed={mode === value}
                disabled={value === "actual" ? unit === null && !single : single}
                onClick={() => setMode(value)}
              >
                {label}
              </Button>
            </span>
          ))}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{axisTitle}</p>
      <div
        className="h-[420px] w-full min-w-0"
        role="region"
        aria-label={`${axisTitle} by report date`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: single ? 32 : 16, right: 28, bottom: 16, left: 4 }}
            onMouseLeave={() => setHovered(null)}
          >
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              type="number"
              dataKey="index"
              domain={columns.length === 1 ? [-0.5, 0.5] : [0, Math.max(1, columns.length - 1)]}
              ticks={columns.map((_, i) => i)}
              tickFormatter={(i) => shortDate(columns[Number(i)]?.date ?? "1970-01-01")}
              stroke="var(--muted-foreground)"
              fontSize={12}
              minTickGap={32}
              tickMargin={14}
              height={48}
              padding={{ left: 18, right: 18 }}
            />
            <YAxis
              domain={domain}
              allowDataOverflow
              width={64}
              stroke="var(--muted-foreground)"
              fontSize={12}
              tickFormatter={(v) =>
                `${Number(v).toLocaleString("en-GB", { maximumFractionDigits: 1 })}${mode === "change" ? "%" : ""}`
              }
            />
            {band && (
              <ReferenceArea
                y1={band[0]}
                y2={band[1]}
                fill="var(--status-green-fg)"
                fillOpacity={0.16}
                stroke="var(--status-green-fg)"
                strokeOpacity={0.4}
              />
            )}
            <Tooltip
              content={({ active, label }) => {
                const column = columns[Number(label)];
                if (!active || !column) return null;
                const entries = plotted.flatMap((p, i) => {
                  const point = p.points.find((pt) => pt.column === column.key);
                  return point &&
                    !hidden.includes(p.key) &&
                    (!hovered || hovered === p.key) &&
                    data[Number(label)]?.values[i] != null
                    ? [{ p, point }]
                    : [];
                });
                if (!entries.length) return null;
                return (
                  <div className="max-h-80 max-w-72 space-y-3 overflow-y-auto rounded-lg border border-border bg-popover p-4 text-popover-foreground shadow-card">
                    <p className="font-medium">{fullDate(column.date)}</p>
                    {entries.map(({ p, point }) => (
                      <div key={p.key} className="space-y-1">
                        <p className="font-semibold">{p.name}</p>
                        <p>
                          {point.value_numeric ?? point.value_raw} {point.unit}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Reference range: {formatRange(point.ref_low, point.ref_high)} {point.unit}
                        </p>
                        <StatusBadge status={normalizeStatus(point.status)} />
                      </div>
                    ))}
                  </div>
                );
              }}
            />
            {plotted.map((parameter, index) => {
              const { color, dash } = seriesStyle(index);
              const dim = hovered != null && hovered !== parameter.key;
              return (
                <Line
                  key={parameter.key}
                  dataKey={`values.${index}`}
                  name={parameter.name}
                  hide={!single && hidden.includes(parameter.key)}
                  type="linear"
                  stroke={unitsDiffer(parameter.points) ? "none" : color}
                  strokeDasharray={dash}
                  strokeWidth={hovered === parameter.key ? 3 : 2}
                  strokeOpacity={dim ? 0.18 : 1}
                  connectNulls={false}
                  isAnimationActive={false}
                  onMouseEnter={() => setHovered(parameter.key)}
                  onMouseLeave={() => setHovered(null)}
                  activeDot={false}
                  dot={(props: {
                    cx?: number;
                    cy?: number;
                    index?: number;
                    value?: number | null;
                  }) => {
                    const { cx, cy, index: rowIndex, value } = props;
                    if (cx == null || cy == null || rowIndex == null || value == null) return <g />;
                    const point = parameter.points.find((p) => p.column === columns[rowIndex]?.key);
                    return (
                      <g
                        key={`${parameter.key}-${rowIndex}`}
                        opacity={dim ? 0.2 : 1}
                        onMouseEnter={() => setHovered(parameter.key)}
                        onMouseLeave={() => setHovered(null)}
                      >
                        {point && outsideRange(point) && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={8}
                            fill="none"
                            stroke={color}
                            strokeWidth={1.5}
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={cy}
                          r={4}
                          fill={color}
                          stroke="var(--card)"
                          strokeWidth={1.5}
                        />
                      </g>
                    );
                  }}
                >
                  {single && (
                    <LabelList
                      dataKey="values.0"
                      position="top"
                      offset={12}
                      fill="var(--foreground)"
                      fontSize={14}
                      formatter={(v: unknown) =>
                        Number(v).toLocaleString("en-GB", { maximumFractionDigits: 2 })
                      }
                    />
                  )}
                </Line>
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {!single && (
        <div
          className="flex flex-wrap justify-center gap-x-3 gap-y-2"
          role="group"
          aria-label="Chart legend"
        >
          {plotted.map((p, index) => {
            const { color, dash } = seriesStyle(index);
            const off = hidden.includes(p.key);
            return (
              <Button
                key={p.key}
                variant="ghost"
                size="sm"
                className={
                  off
                    ? "text-muted-foreground opacity-50"
                    : hovered && hovered !== p.key
                      ? "opacity-40"
                      : ""
                }
                aria-pressed={!off}
                aria-label={`${off ? "Show" : "Hide"} ${p.name}`}
                onClick={() =>
                  setHidden(off ? hidden.filter((key) => key !== p.key) : [...hidden, p.key])
                }
                onMouseEnter={() => setHovered(p.key)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(p.key)}
                onBlur={() => setHovered(null)}
              >
                <svg width="28" height="12" aria-hidden>
                  <line
                    x1="1"
                    y1="6"
                    x2="27"
                    y2="6"
                    stroke={color}
                    strokeWidth="2"
                    strokeDasharray={dash}
                  />
                  <circle cx="14" cy="6" r="3" fill={color} />
                </svg>
                <span className={off ? "line-through" : ""}>{p.name}</span>
              </Button>
            );
          })}
        </div>
      )}
      <div className="space-y-2 text-sm text-muted-foreground">
        {single && (
          <p>
            Reference range: {formatRange(latest?.ref_low ?? null, latest?.ref_high ?? null)}{" "}
            {latest?.unit}
          </p>
        )}
        {unit === null && !single && (
          <p>
            Different tests use different units, so each line shows how that result changed since
            your first report. Hover to see actual values.
          </p>
        )}
        {excluded.length > 0 && (
          <p>
            No comparable non-zero first value for {excluded.map((p) => p.name).join(", ")}; these
            tests are not plotted.
          </p>
        )}
        {changedUnits.length > 0 && (
          <p>
            Units differ between reports for {changedUnits.map((p) => p.name).join(", ")}, so those
            points aren't joined.
          </p>
        )}
        {columns.length === 1 && <p>{SINGLE_REPORT_NOTE}</p>}
        {plotted.length === 0 && <p>No comparable values to chart.</p>}
      </div>
    </section>
  );
}
