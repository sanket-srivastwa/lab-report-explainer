import { CartesianGrid, LabelList, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatRange } from "@/lib/report-presentation";
import { chartGeometry, fullDate, shortDate, unitsDiffer, MIXED_UNITS_NOTE, SINGLE_REPORT_NOTE, type Parameter } from "@/lib/trends-presentation";

export function TrendsChart({ parameter, compact = false }: { parameter: Parameter; compact?: boolean }) {
  const { domain, band, connect } = chartGeometry(parameter.points);
  const latest = parameter.points.at(-1);
  const numeric = parameter.points.some(p => p.value_numeric != null);
  const mixed = unitsDiffer(parameter.points);
  const dates = parameter.points.map(p => p.date);
  const ticks = parameter.points.map((_, i) => i).filter(i => !compact || i === 0 || i === parameter.points.length - 1 || i % Math.max(1, Math.ceil(parameter.points.length / 4)) === 0);
  const points = parameter.points.map((p, index) => ({ ...p, index }));
  return (
    <div>
      {numeric ? <div className="overflow-x-auto" role="region" aria-label={`${parameter.name} values over time`} {...(!compact ? { tabIndex: 0 } : {})}>
        <div className={compact ? "h-48 w-full" : "h-96 w-full"} style={compact ? undefined : { minWidth: Math.max(300, points.length * 90) }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: compact ? 16 : 35, right: 28, bottom: compact ? 4 : 12, left: 8 }} accessibilityLayer={!compact}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis type="number" dataKey="index" domain={points.length === 1 ? [-0.5, 0.5] : [0, Math.max(1, points.length - 1)]} ticks={ticks} tickFormatter={i => shortDate(dates[Number(i)] ?? "1970-01-01")} stroke="var(--muted-foreground)" fontSize={12} minTickGap={24} height={36} />
              <YAxis domain={domain} allowDataOverflow stroke="var(--muted-foreground)" fontSize={12} width={52} tickFormatter={v => Number(v).toLocaleString("en-GB", { maximumFractionDigits: 2 })} />
              {band && <ReferenceArea y1={band[0]} y2={band[1]} fill="var(--status-green-fg)" fillOpacity={0.16} stroke="var(--status-green-fg)" strokeOpacity={0.35} />}
              <Tooltip labelFormatter={(_, payload) => { const p = payload[0]?.payload as { date?: string } | undefined; return p?.date ? fullDate(p.date) : ""; }} formatter={(value, _, item) => { const p = item.payload as { unit?: string | null }; return [`${value} ${p.unit ?? ""}`.trim(), parameter.name]; }} contentStyle={{ background: "var(--popover)", borderColor: "var(--border)", color: "var(--popover-foreground)", borderRadius: 8 }} />
              <Line type="linear" dataKey="value_numeric" name={parameter.name} stroke={connect ? "var(--primary)" : "none"} strokeWidth={2} connectNulls={false} dot={{ r: compact ? 3 : 5, fill: "var(--primary)", stroke: "var(--card)", strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={false}>
                {!compact && <LabelList dataKey="value_numeric" position="top" offset={12} fill="var(--foreground)" fontSize={14} />}
              </Line>
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div> : <p className="flex h-48 items-center justify-center text-muted-foreground">No numeric values to chart</p>}
      <div className="mt-3 space-y-2 text-sm text-muted-foreground">
        {band && <p className="flex flex-wrap items-center gap-2"><span className="inline-block h-3 w-5 rounded-sm border border-status-green-fg/40 bg-status-green-fg/15" aria-hidden />Reference range{mixed ? " (latest report)" : ""}: {formatRange(latest?.ref_low ?? null, latest?.ref_high ?? null)}{latest?.unit ? ` ${latest.unit}` : ""}</p>}
        {!band && <p>Reference range not provided</p>}
        {mixed && <p>{MIXED_UNITS_NOTE}</p>}
        {new Set(parameter.points.map(p => p.column)).size === 1 && <p>{SINGLE_REPORT_NOTE}</p>}
      </div>
    </div>
  );
}