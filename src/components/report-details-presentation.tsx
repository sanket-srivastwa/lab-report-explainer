import { Fragment, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowRight, Minus, ChevronDown, ChevronRight, ScanLine, GitCompareArrows } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { normalizeStatus } from "@/lib/result-status";
import { parseTrend, TREND_LABEL, type Trend, type TrendKind } from "@/lib/records";
import { PANELS, panelFor, closerLook, outsideRange, formatRange, trendCounts, historyPoints, type DisplayResult, type HistoryRow } from "@/lib/report-presentation";

const TREND_ICONS = { closer: ArrowDown, further: ArrowUp, same: ArrowRight, none: Minus };
const TREND_COLORS = { closer: "text-status-green-fg", further: "text-status-yellow-fg", same: "text-primary", none: "text-status-review-fg" };
const COUNT_LABELS = { closer: "Closer to range", further: "Further from range", same: "About the same", none: "No earlier data / not comparable" };
const KINDS: TrendKind[] = ["closer", "further", "same", "none"];
const valueText = (r: DisplayResult) => `${r.value_raw ?? r.value_numeric ?? "Not available"}${r.unit ? ` ${r.unit}` : ""}`;
const rangeText = (r: DisplayResult) => `${formatRange(r.ref_low, r.ref_high)}${r.unit && (r.ref_low != null || r.ref_high != null) ? ` ${r.unit}` : ""}`;
const dateText = (date: string) => new Date(date).toLocaleDateString(undefined, { dateStyle: "medium" });

export function previousText(trend: Trend, unit: string | null) {
  if (!trend.previousValue && !trend.previousDate) return null;
  return `Last time: ${trend.previousValue ?? "Not available"}${trend.previousValue && unit ? ` ${unit}` : ""}${trend.previousDate ? ` on ${dateText(trend.previousDate)}` : ""}`;
}
export function TrendCell({ trend, unit, compact = false }: { trend: Trend; unit: string | null; compact?: boolean }) {
  const Icon = TREND_ICONS[trend.kind];
  const label = TREND_LABEL[trend.kind].replace(/^[↓↑→]\s*/, "");
  return <span className="inline-flex items-center gap-1.5 text-base text-foreground" title={[label, previousText(trend, unit)].filter(Boolean).join(". ")}>
    <Icon className={`size-4 shrink-0 ${TREND_COLORS[trend.kind]}`} aria-hidden />
    <span className={compact ? "sr-only" : ""}>{label}</span>
  </span>;
}

export function ComparisonOverview({ results, onShowAll }: { results: DisplayResult[]; onShowAll: () => void }) {
  return <section aria-labelledby="compare-heading" className="space-y-5">
    <h2 id="compare-heading" className="flex items-center gap-2 text-xl font-semibold text-foreground"><GitCompareArrows className="size-5 text-primary" aria-hidden />Compared with your earlier reports</h2>
    <ComparisonCards results={results} />
    <CloserLookCard results={results} onShowAll={onShowAll} />
  </section>;
}

export function ComparisonCards({ results, overview = false }: { results: DisplayResult[]; overview?: boolean }) {
  const counts = trendCounts(results);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {KINDS.map(kind => {
        const Icon = TREND_ICONS[kind];
        return <div key={kind} className="rounded-xl border border-border bg-card p-4 shadow-card">
          <div className="mb-2 flex items-center justify-between gap-2"><span className="text-3xl font-semibold tabular-nums text-foreground">{counts[kind]}</span><Icon className={`size-5 ${TREND_COLORS[kind]}`} aria-hidden /></div>
          <p className="text-base leading-snug text-muted-foreground">{overview && kind === "none" ? "Not comparable" : COUNT_LABELS[kind]}</p>
        </div>;
      })}
    </div>
  );
}

export function CloserLookCard({ results, onShowAll }: { results: DisplayResult[]; onShowAll: () => void }) {
  const shortlist = closerLook(results);
  const total = results.filter(outsideRange).length;
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
        <h3 className="flex items-center gap-2 text-lg font-semibold text-foreground"><ScanLine className="size-5 text-primary" aria-hidden />Worth a closer look <span className="font-normal text-muted-foreground">({total})</span></h3>
        {total > 0 && <Button asChild variant="link" className="h-auto px-0 text-base"><a href="#report-results" onClick={onShowAll}>Show all<ChevronRight aria-hidden /></a></Button>}
      </div>
      {shortlist.length === 0 ? <p className="px-5 pb-5 text-base text-muted-foreground">{results.length ? "No results outside the provided reference ranges." : "Results will appear after analysis."}</p> : <ul className="divide-y divide-border">
        {shortlist.map(r => <li key={r.id} className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-1"><p className="font-semibold text-foreground">{r.test_name ?? "Unnamed test"}</p><StatusBadge status={normalizeStatus(r.status)} /></div>
          <div className="space-y-1 sm:text-right"><div className="flex flex-wrap items-center gap-2 sm:justify-end"><span className="text-xl font-semibold tabular-nums text-foreground break-words">{valueText(r)}</span><TrendCell trend={parseTrend(r.trend)} unit={r.unit} compact /></div><p className="text-base text-muted-foreground">Range: {rangeText(r)}</p></div>
        </li>)}
      </ul>}
    </div>
  );
}

function Sparkline({ result, history }: { result: DisplayResult; history: HistoryRow[] }) {
  const points = historyPoints(result, history);
  if (points.length === 0) return <span className="text-base text-muted-foreground">No values</span>;
  const values = points.map(p => p.value);
  const min = Math.min(...values), max = Math.max(...values);
  const coords = values.map((value, i) => ({ x: points.length === 1 ? 48 : 6 + i * 84 / (points.length - 1), y: max === min ? 20 : 34 - (value - min) * 28 / (max - min) }));
  const latest = coords[coords.length - 1];
  const label = points.map(p => `${dateText(p.date)}: ${p.value}${result.unit ? ` ${result.unit}` : ""}`).join("; ");
  return <svg viewBox="0 0 96 40" role="img" aria-label={`${result.test_name ?? "Test"} history: ${label}`} className="h-10 w-24 shrink-0 text-primary">
    <title>{label}</title>
    <path d="M 6 36 H 90" stroke="var(--border)" fill="none" />
    {coords.length > 1 && <polyline points={coords.map(p => `${p.x},${p.y}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    {latest && <circle cx={latest.x} cy={latest.y} r="3" fill="currentColor" />}
  </svg>;
}

export function ResultsPanels({ results, history, open, onOpen, renderDetails }: {
  results: DisplayResult[]; history: HistoryRow[]; open: string | null; onOpen: (id: string | null) => void;
  renderDetails: (r: DisplayResult) => ReactNode;
}) {
  const [closed, setClosed] = useState<string[]>([]);
  return <div className="space-y-6">{PANELS.map(panel => {
    const rows = results.filter(r => panelFor(r) === panel);
    if (rows.length === 0) return null;
    const expanded = !closed.includes(panel);
    return <section key={panel} aria-label={panel} className="space-y-3">
      <Button variant="ghost" aria-expanded={expanded} aria-controls={`panel-${PANELS.indexOf(panel)}`} onClick={() => setClosed(expanded ? [...closed, panel] : closed.filter(p => p !== panel))} className="h-auto w-full justify-start gap-3 rounded-lg px-2 py-3 text-lg text-foreground">
        <ChevronDown className={`text-primary transition-transform motion-reduce:transition-none ${expanded ? "" : "-rotate-90"}`} aria-hidden />{panel}<span className="font-normal text-muted-foreground">({rows.length})</span>
      </Button>
      {expanded && <div id={`panel-${PANELS.indexOf(panel)}`}>
        <ul className="space-y-3 md:hidden">{rows.map(r => {
          const isOpen = open === r.id;
          return <li key={r.id} className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
            <Button variant="ghost" aria-expanded={isOpen} onClick={() => onOpen(isOpen ? null : r.id)} className="block h-auto w-full space-y-3 whitespace-normal p-4 text-left text-base">
              <div className="flex items-start justify-between gap-2"><span className="font-semibold">{r.test_name ?? "Unnamed test"}</span><ChevronDown className={`shrink-0 text-muted-foreground ${isOpen ? "rotate-180" : ""}`} aria-hidden /></div>
              <p className="break-words text-2xl font-semibold tabular-nums">{valueText(r)}</p>
              <p className="font-normal text-muted-foreground">Range: {rangeText(r)}</p>
              <StatusBadge status={normalizeStatus(r.status)} />
              <TrendCell trend={parseTrend(r.trend)} unit={r.unit} />
            </Button>
            <div className="flex items-center justify-between gap-2 px-4 pb-3"><span className="text-base text-muted-foreground">History</span><Sparkline result={r} history={history} /></div>
            {isOpen && <div className="space-y-4 border-t border-border bg-muted/40 p-4">{renderDetails(r)}</div>}
          </li>;
        })}</ul>
        <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
          <table className="w-full text-left text-base"><caption className="sr-only">{panel} results</caption>
            <thead className="border-b border-border bg-muted/60 text-muted-foreground"><tr>{["Test", "Value", "Reference range", "Status", "Since last time", "History"].map(label => <th key={label} className="px-4 py-3 font-medium">{label}</th>)}</tr></thead>
            <tbody>{rows.map(r => {
              const isOpen = open === r.id;
              return <Fragment key={r.id}>
                <tr className="cursor-pointer border-b border-border last:border-0 hover:bg-muted/40" onClick={() => onOpen(isOpen ? null : r.id)}>
                  <td className="min-w-40 px-4 py-4"><Button variant="ghost" aria-expanded={isOpen} onClick={e => { e.stopPropagation(); onOpen(isOpen ? null : r.id); }} className="h-auto justify-start whitespace-normal px-0 text-left text-base font-semibold"><ChevronDown className={`text-muted-foreground ${isOpen ? "rotate-180" : ""}`} aria-hidden />{r.test_name ?? "Unnamed test"}</Button></td>
                  <td className="px-4 py-4 text-lg font-semibold tabular-nums text-foreground">{valueText(r)}</td>
                  <td className="min-w-36 px-4 py-4 text-muted-foreground">{rangeText(r)}</td>
                  <td className="px-4 py-4"><StatusBadge status={normalizeStatus(r.status)} /></td>
                  <td className="min-w-40 px-4 py-4"><TrendCell trend={parseTrend(r.trend)} unit={r.unit} /></td>
                  <td className="px-4 py-4"><Sparkline result={r} history={history} /></td>
                </tr>
                {isOpen && <tr className="border-b border-border bg-muted/30"><td colSpan={6} className="space-y-4 px-5 py-5">{renderDetails(r)}</td></tr>}
              </Fragment>;
            })}</tbody>
          </table>
        </div>
      </div>}
    </section>;
  })}</div>;
}