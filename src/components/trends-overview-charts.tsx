import { useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Switch } from "@/components/ui/switch";
import { STATUS_LABEL } from "@/lib/result-status";
import { formatRange } from "@/lib/report-presentation";
import { everOutside, fullDate, rangeDistancePercent, reportColumns, shortDate, statusCountsByReport, unitsDiffer, type Parameter } from "@/lib/trends-presentation";

const SEGMENTS = [
  { key: "green", label: STATUS_LABEL.green, fill: "var(--status-green-fg)" },
  { key: "yellow", label: STATUS_LABEL.yellow, fill: "var(--status-yellow-fg)" },
  { key: "red", label: "Urgent", fill: "var(--status-red-fg)" },
  { key: "needs_review", label: "Needs review", fill: "var(--muted-foreground)" },
] as const;
const LINE_COLORS = ["oklch(0.5 0.07 195)", "oklch(0.55 0.03 230)", "oklch(0.62 0.06 185)", "oklch(0.45 0.02 250)", "oklch(0.58 0.05 205)"];

export function StatusBarChart({ parameters }: { parameters: Parameter[] }) {
  const data = statusCountsByReport(parameters).map(d => ({ ...d, label: shortDate(d.date) }));
  return <section className="rounded-xl border border-border bg-card p-5 shadow-card" aria-labelledby="status-bars-heading">
    <h2 id="status-bars-heading" className="text-xl font-semibold">Results by status</h2>
    <div className="mt-4 h-80 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" stroke="var(--muted-foreground)" fontSize={12} tickMargin={10} />
          <YAxis allowDecimals={false} stroke="var(--muted-foreground)" fontSize={12} width={36} />
          <Tooltip labelFormatter={(_, p) => { const d = p[0]?.payload as { date?: string } | undefined; return d?.date ? fullDate(d.date) : ""; }} contentStyle={{ background: "var(--popover)", borderColor: "var(--border)", borderRadius: 8 }} />
          <Legend wrapperStyle={{ fontSize: 14, paddingTop: 8 }} />
          {SEGMENTS.map(s => <Bar key={s.key} dataKey={s.key} name={s.label} stackId="status" fill={s.fill} maxBarSize={64} isAnimationActive={false}>
            <LabelList dataKey={s.key} position="center" fill="white" fontSize={13} fontWeight={600} formatter={(v: unknown) => (Number(v) > 0 ? String(v) : "")} />
          </Bar>)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  </section>;
}

export function RangeDistanceChart({ parameters }: { parameters: Parameter[] }) {
  const [showAll, setShowAll] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const shown = showAll ? parameters : parameters.filter(everOutside);
  const columns = reportColumns(parameters);
  const data = columns.map((c, index) => {
    const row: Record<string, number | string | null> = { index, date: c.date };
    for (const p of shown) { const pt = p.points.find(x => x.column === c.key); row[p.key] = pt ? rangeDistancePercent(pt) : null; }
    return row;
  });
  const active = hovered ?? selected;
  const mixed = shown.filter(p => unitsDiffer(p.points));
  return <section className="rounded-xl border border-border bg-card p-5 shadow-card" aria-labelledby="distance-heading">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h2 id="distance-heading" className="text-xl font-semibold">How far from the reference range</h2>
      <div className="flex items-center gap-3"><Switch id="show-all-params" checked={showAll} onCheckedChange={setShowAll} /><label htmlFor="show-all-params" className="font-medium">Show all parameters</label></div>
    </div>
    {!shown.length ? <p className="py-12 text-center text-muted-foreground">All shown results were within range in every report.</p> : <div className="mt-4 h-96 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 16, right: 24, bottom: 8, left: 8 }} onMouseLeave={() => setHovered(null)}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis type="number" dataKey="index" domain={columns.length === 1 ? [-0.5, 0.5] : [0, Math.max(1, columns.length - 1)]} ticks={columns.map((_, i) => i)} tickFormatter={i => shortDate(columns[Number(i)]?.date ?? "1970-01-01")} stroke="var(--muted-foreground)" fontSize={12} tickMargin={10} padding={{ left: 12, right: 12 }} />
          <YAxis stroke="var(--muted-foreground)" fontSize={12} width={60} tickFormatter={v => `${v}%`} label={{ value: "% outside the reference range", angle: -90, position: "insideLeft", offset: 0, style: { fontSize: 12, fill: "var(--muted-foreground)", textAnchor: "middle" } }} />
          <ReferenceArea y1={-3} y2={3} fill="var(--status-green-fg)" fillOpacity={0.14} label={{ value: "Within range", position: "insideTopLeft", fontSize: 12, fill: "var(--status-green-fg)" }} />
          <ReferenceLine y={0} stroke="var(--status-green-fg)" strokeOpacity={0.5} />
          <Tooltip content={({ active: on, label }) => {
            if (!on || label == null) return null;
            const col = columns[Number(label)];
            const list = (active ? shown.filter(p => p.key === active) : shown).flatMap(p => { const pt = p.points.find(x => x.column === col?.key); return pt ? [{ p, pt }] : []; }).slice(0, 6);
            if (!col || !list.length) return null;
            return <div className="rounded-lg border border-border bg-popover p-3 text-sm shadow-card"><p className="font-medium">{fullDate(col.date)}</p>
              {list.map(({ p, pt }) => <p key={p.key} className="mt-1"><span className="font-medium">{p.name}</span>: {pt.value_numeric ?? pt.value_raw ?? "Not provided"} {pt.unit ?? ""} · Range {formatRange(pt.ref_low, pt.ref_high)}</p>)}</div>;
          }} />
          {shown.map((p, i) => { const dim = active != null && active !== p.key; const joined = !unitsDiffer(p.points); const color = LINE_COLORS[i % LINE_COLORS.length];
            return <Line key={p.key} type="linear" dataKey={p.key} name={p.name} stroke={joined ? (active === p.key ? "var(--primary)" : color) : "none"} strokeWidth={active === p.key ? 3 : 1.75} strokeOpacity={dim ? 0.2 : 1} connectNulls={false} isAnimationActive={false}
              dot={{ r: active === p.key ? 5 : 3, fill: active === p.key ? "var(--primary)" : color, fillOpacity: dim ? 0.25 : 1, stroke: "var(--card)" }} activeDot={{ r: 6, onMouseEnter: () => setHovered(p.key), onClick: () => setSelected(selected === p.key ? null : p.key) }}
              onMouseEnter={() => setHovered(p.key)} onClick={() => setSelected(selected === p.key ? null : p.key)} />; })}
        </LineChart>
      </ResponsiveContainer>
    </div>}
    {shown.length > 0 && <div className="mt-3 flex flex-wrap gap-2" aria-label="Highlight a parameter">{shown.map(p => <button key={p.key} type="button" aria-pressed={selected === p.key} onMouseEnter={() => setHovered(p.key)} onMouseLeave={() => setHovered(null)} onClick={() => setSelected(selected === p.key ? null : p.key)} className={`rounded-full border px-3 py-1 text-sm ${selected === p.key ? "border-primary bg-secondary text-primary" : "border-border text-muted-foreground"}`}>{p.name}</button>)}</div>}
    <div className="mt-3 space-y-1 text-sm text-muted-foreground">
      <p>Lines moving toward 0 are moving closer to range.</p>
      {mixed.length > 0 && <p>Units differ between reports for {mixed.map(p => p.name).join(", ")}, so those points aren't joined.</p>}
      <p>Different tests use different units, so this chart shows distance from range rather than raw values.</p>
    </div>
  </section>;
}
