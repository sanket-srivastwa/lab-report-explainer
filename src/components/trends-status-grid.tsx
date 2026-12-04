import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowRight, Minus, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { STATUS_ICON, STATUS_STYLE } from "@/components/status-badge";
import { normalizeStatus, STATUS_LABEL, RESULT_STATUSES } from "@/lib/result-status";
import { PANELS } from "@/lib/report-presentation";
import { parseTrend, TREND_LABEL } from "@/lib/records";
import { gridVisibleParameters } from "@/lib/reports-overview";
import { fullDate, reportColumns, unitsDiffer, type Parameter } from "@/lib/trends-presentation";

export function LatestChange({ parameter, latestReportId }: { parameter: Parameter; latestReportId?: string }) {
  const latest = latestReportId ? parameter.points.find(p => p.report_id === latestReportId) : parameter.points.at(-1);
  const kind = unitsDiffer(parameter.points) ? "none" : parseTrend(latest?.trend).kind;
  const Icon = { closer: ArrowDown, further: ArrowUp, same: ArrowRight, none: Minus }[kind];
  const color = kind === "closer" ? "text-status-green-fg" : kind === "further" ? "text-status-yellow-fg" : "text-muted-foreground";
  return <span className={`inline-flex items-center gap-2 ${color}`} title={TREND_LABEL[kind]}><Icon className="size-4 shrink-0" aria-hidden /><span className="text-sm">{TREND_LABEL[kind].replace(/^[↓↑→] /, "")}</span></span>;
}

export function TrendsStatusGrid({ parameters, grouped = true, onSelect, collapsedByDefault = false, latestReportId, reportDates }: {
  parameters: Parameter[]; grouped?: boolean; onSelect?: (key: string) => void;
  collapsedByDefault?: boolean; latestReportId?: string;
  reportDates?: { key: string; date: string; created: string }[];
}) {
  const [closed, setClosed] = useState<string[]>(collapsedByDefault ? [...PANELS] : []);
  const columns = reportDates ?? reportColumns(parameters);
  const groups = grouped ? PANELS.map(panel => ({ name: panel, parameters: parameters.filter(p => p.panel === panel) })).filter(g => g.parameters.length) : [{ name: "All parameters", parameters }];
  return (
        <section className="space-y-4" aria-labelledby="status-grid-heading">
          <div className="flex flex-wrap items-end justify-between gap-4"><h2 id="status-grid-heading" className="text-xl font-semibold">Results over time</h2><p className="text-sm text-muted-foreground">{columns.length} {columns.length === 1 ? "report" : "reports"} · {parameters.length} parameters</p></div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">{RESULT_STATUSES.map(status => { const Icon = STATUS_ICON[status]; return <span key={status} className={`inline-flex items-center gap-1.5 text-sm ${STATUS_STYLE[status]} rounded-md px-2 py-1`}><Icon className="size-4" aria-hidden />{STATUS_LABEL[status]}</span>; })}</div>
          <div className="max-w-full overflow-x-auto rounded-xl border border-border" role="region" aria-label="Status grid by report date" tabIndex={0}>
            <table className="w-full border-separate border-spacing-0 text-left"><caption className="sr-only">Test values and statuses across reports, oldest to newest</caption>
              <thead><tr className="bg-muted text-sm text-muted-foreground"><th className="sticky left-0 z-10 min-w-36 bg-muted px-4 py-4 font-medium" scope="col">Parameter</th>{columns.map(c => <th key={c.key} className="min-w-32 whitespace-nowrap px-3 py-4 text-center font-medium" scope="col">{fullDate(c.date)}</th>)}<th className="min-w-44 px-4 py-4 font-medium" scope="col">Latest change</th></tr></thead>
              {groups.map(group => <tbody key={group.name}>
                {grouped && <tr><th colSpan={columns.length + 2} scope="rowgroup" className="border-t border-border bg-secondary px-4 py-2 text-sm font-semibold text-primary"><Button variant="ghost" className="h-auto justify-start text-base" aria-expanded={!closed.includes(group.name)} onClick={() => setClosed(closed.includes(group.name) ? closed.filter(p => p !== group.name) : [...closed, group.name])}><ChevronDown className={closed.includes(group.name) ? "-rotate-90" : ""} aria-hidden />{group.name}<span className="text-muted-foreground">({group.parameters.length})</span></Button></th></tr>}
                {gridVisibleParameters(group.parameters, closed.includes(group.name), latestReportId).map(parameter => <tr key={parameter.key}>
                  <th scope="row" className="sticky left-0 z-10 border-t border-border bg-card px-3 py-3">{onSelect ? <Button variant="ghost" className="h-auto max-w-48 whitespace-normal px-1 text-left text-base font-medium" onClick={() => onSelect(parameter.key)}>{parameter.name}</Button> : <span className="font-medium">{parameter.name}</span>}</th>
                  {columns.map(column => { const point = parameter.points.find(p => p.column === column.key); const status = normalizeStatus(point?.status); const Icon = STATUS_ICON[status]; return <td key={column.key} className="border-t border-border bg-card p-1.5">{point ? <div className={`flex min-h-16 flex-col items-center justify-center rounded-md px-2 py-2 ${STATUS_STYLE[status]}`} title={`${parameter.name}: ${point.value_numeric ?? point.value_raw ?? "Not provided"} ${point.unit ?? ""} · ${STATUS_LABEL[status]}`}><span className="flex items-center gap-1.5 font-semibold tabular-nums"><Icon className="size-4 shrink-0" aria-hidden />{point.value_numeric ?? point.value_raw ?? "Not provided"}</span><span className="text-xs">{point.unit}<span className="sr-only"> · {STATUS_LABEL[status]}</span></span></div> : <span className="block px-2 text-center text-sm text-muted-foreground">No result</span>}</td>; })}
                  <td className="border-t border-border bg-card px-4 py-3"><LatestChange parameter={parameter} {...(latestReportId ? { latestReportId } : {})} /></td>
                </tr>)}
              </tbody>)}
            </table>
          </div>
        </section>
  );
}
