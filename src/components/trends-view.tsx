import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowRight, Minus, LineChart, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { STATUS_ICON, STATUS_STYLE, StatusBadge } from "@/components/status-badge";
import { TrendsChart } from "@/components/trends-chart";
import { normalizeStatus, STATUS_LABEL, RESULT_STATUSES } from "@/lib/result-status";
import { PANELS, formatRange } from "@/lib/report-presentation";
import { parseTrend, TREND_LABEL } from "@/lib/records";
import { buildParameters, fullDate, parameterSummary, reportColumns, unitsDiffer, type TrendRow, type Parameter } from "@/lib/trends-presentation";

function LatestChange({ parameter }: { parameter: Parameter }) {
  const kind = unitsDiffer(parameter.points) ? "none" : parseTrend(parameter.points.at(-1)?.trend).kind;
  const Icon = { closer: ArrowDown, further: ArrowUp, same: ArrowRight, none: Minus }[kind];
  const color = kind === "closer" ? "text-status-green-fg" : kind === "further" ? "text-status-yellow-fg" : "text-muted-foreground";
  return <span className={`inline-flex items-center gap-2 ${color}`} title={TREND_LABEL[kind]}><Icon className="size-4 shrink-0" aria-hidden /><span className="text-sm">{TREND_LABEL[kind].replace(/^[↓↑→] /, "")}</span></span>;
}

export function TrendsView({ rows, selectedKey, onSelect }: { rows: TrendRow[]; selectedKey?: string; onSelect: (key: string) => void }) {
  const [grouped, setGrouped] = useState(true);
  const parameters = buildParameters(rows);
  const selected = parameters.find(p => p.key === selectedKey);
  const columns = reportColumns(parameters);
  const groups = grouped ? PANELS.map(panel => ({ name: panel, parameters: parameters.filter(p => p.panel === panel) })).filter(g => g.parameters.length) : [{ name: "All parameters", parameters }];
  return <div className="min-w-0 space-y-8">
    <h1 className="text-2xl font-semibold text-foreground">Trends</h1>
    <div className="flex flex-wrap items-end gap-x-8 gap-y-4 border-b border-border pb-6">
      <div className="w-full space-y-2 sm:w-80">
        <label htmlFor="trend-parameter" className="font-medium">Parameter</label>
        <Select value={selected?.key ?? "all"} onValueChange={key => onSelect(key === "all" ? "" : key)}>
          <SelectTrigger id="trend-parameter" className="h-11 bg-card text-base"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all" className="text-base">All parameters</SelectItem>{parameters.map(p => <SelectItem key={p.key} value={p.key} className="text-base">{p.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="flex h-11 items-center gap-3"><Switch id="group-panels" checked={grouped} onCheckedChange={setGrouped} /><label htmlFor="group-panels" className="font-medium">Group by panel</label></div>
    </div>
    {!parameters.length ? <div className="py-14 text-center"><LineChart className="mx-auto size-10 text-muted-foreground" aria-hidden /><p className="mt-4 font-medium">No results to chart yet</p><p className="mt-2 text-muted-foreground">Your results will appear after a report is analysed.</p></div>
      : selected ? <section aria-label={`${selected.name} details`} className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm text-muted-foreground">{selected.panel}</p><h2 className="mt-1 text-xl font-semibold">{selected.name}</h2></div><p className="text-2xl font-semibold tabular-nums">{selected.points.at(-1)?.value_numeric ?? selected.points.at(-1)?.value_raw ?? "Not provided"}<span className="ml-2 text-base font-normal text-muted-foreground">{selected.points.at(-1)?.unit}</span></p></div>
        <TrendsChart parameter={selected} />
        <p className="border-l-2 border-primary pl-4 text-foreground">{parameterSummary(selected)}</p>
        <div className="overflow-x-auto rounded-xl border border-border" role="region" aria-label="Values by report" tabIndex={0}>
          <table className="w-full text-left"><caption className="sr-only">{selected.name} results by report, oldest to newest</caption><thead className="bg-muted text-sm text-muted-foreground"><tr>{["Date", "Value", "Unit", "Reference range", "Status"].map(label => <th key={label} className="whitespace-nowrap px-4 py-3 font-medium" scope="col">{label}</th>)}</tr></thead>
            <tbody>{selected.points.map(p => <tr key={p.id} className="border-t border-border bg-card"><th scope="row" className="whitespace-nowrap px-4 py-4 font-normal">{fullDate(p.date)}</th><td className="px-4 py-4 font-semibold tabular-nums">{p.value_numeric ?? p.value_raw ?? "Not provided"}</td><td className="px-4 py-4">{p.unit || "Not provided"}</td><td className="whitespace-nowrap px-4 py-4">{formatRange(p.ref_low, p.ref_high)}</td><td className="px-4 py-4"><StatusBadge status={normalizeStatus(p.status)} /></td></tr>)}</tbody>
          </table>
        </div>
      </section> : <>
        <section className="space-y-4" aria-labelledby="status-grid-heading">
          <div className="flex flex-wrap items-end justify-between gap-4"><h2 id="status-grid-heading" className="text-xl font-semibold">Results over time</h2><p className="text-sm text-muted-foreground">{columns.length} {columns.length === 1 ? "report" : "reports"} · {parameters.length} parameters</p></div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">{RESULT_STATUSES.map(status => { const Icon = STATUS_ICON[status]; return <span key={status} className={`inline-flex items-center gap-1.5 text-sm ${STATUS_STYLE[status]} rounded-md px-2 py-1`}><Icon className="size-4" aria-hidden />{STATUS_LABEL[status]}</span>; })}</div>
          <div className="max-w-full overflow-x-auto rounded-xl border border-border" role="region" aria-label="Status grid by report date" tabIndex={0}>
            <table className="w-full border-separate border-spacing-0 text-left"><caption className="sr-only">Test values and statuses across reports, oldest to newest</caption>
              <thead><tr className="bg-muted text-sm text-muted-foreground"><th className="sticky left-0 z-10 min-w-36 bg-muted px-4 py-4 font-medium" scope="col">Parameter</th>{columns.map(c => <th key={c.key} className="min-w-32 whitespace-nowrap px-3 py-4 text-center font-medium" scope="col">{fullDate(c.date)}</th>)}<th className="min-w-44 px-4 py-4 font-medium" scope="col">Latest change</th></tr></thead>
              {groups.map(group => <tbody key={group.name}>
                {grouped && <tr><th colSpan={columns.length + 2} scope="rowgroup" className="border-t border-border bg-secondary px-4 py-3 text-sm font-semibold text-primary">{group.name}</th></tr>}
                {group.parameters.map(parameter => <tr key={parameter.key}>
                  <th scope="row" className="sticky left-0 z-10 border-t border-border bg-card px-3 py-3"><Button variant="ghost" className="h-auto max-w-48 whitespace-normal px-1 text-left text-base font-medium" onClick={() => onSelect(parameter.key)}>{parameter.name}</Button></th>
                  {columns.map(column => { const point = parameter.points.find(p => p.column === column.key); const status = normalizeStatus(point?.status); const Icon = STATUS_ICON[status]; return <td key={column.key} className="border-t border-border bg-card p-1.5">{point ? <div className={`flex min-h-16 flex-col items-center justify-center rounded-md px-2 py-2 ${STATUS_STYLE[status]}`} title={`${parameter.name}: ${point.value_numeric ?? point.value_raw ?? "Not provided"} ${point.unit ?? ""} · ${STATUS_LABEL[status]}`}><span className="flex items-center gap-1.5 font-semibold tabular-nums"><Icon className="size-4 shrink-0" aria-hidden />{point.value_numeric ?? point.value_raw ?? "Not provided"}</span><span className="text-xs">{point.unit}<span className="sr-only"> · {STATUS_LABEL[status]}</span></span></div> : <span className="block px-2 text-center text-sm text-muted-foreground">No result</span>}</td>; })}
                  <td className="border-t border-border bg-card px-4 py-3"><LatestChange parameter={parameter} /></td>
                </tr>)}
              </tbody>)}
            </table>
          </div>
        </section>
        <section className="space-y-6" aria-labelledby="parameter-charts-heading"><h2 id="parameter-charts-heading" className="text-xl font-semibold">Parameter trends</h2>{groups.map(group => <div key={group.name} className="space-y-3">
          {grouped && <h3 className="font-medium text-primary">{group.name}</h3>}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">{group.parameters.map(parameter => { const latest = parameter.points.at(-1); return <Button key={parameter.key} variant="outline" className="block h-auto w-full min-w-0 whitespace-normal rounded-xl bg-card p-5 text-left shadow-card hover:bg-card" onClick={() => onSelect(parameter.key)} aria-label={`View ${parameter.name} trends`}>
            <span className="mb-4 flex items-start justify-between gap-3"><span className="min-w-0"><span className="block text-base font-semibold">{parameter.name}</span><span className="mt-1 block text-sm text-muted-foreground">{latest?.unit || "Unit not provided"}</span></span><span className="flex shrink-0 items-center gap-2"><span className="text-xl font-semibold tabular-nums">{latest?.value_numeric ?? latest?.value_raw ?? "Not provided"}</span><ChevronRight className="size-4 text-primary" aria-hidden /></span></span>
            <TrendsChart parameter={parameter} compact />
          </Button>; })}</div>
        </div>)}</section>
      </>}
  </div>;
}