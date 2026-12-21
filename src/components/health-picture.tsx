import { useMemo, useState } from "react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, ClipboardCopy, FileSearch, FileText, Link2, Loader2, MapPin, Pill, Printer, RefreshCw, Sparkles, Stethoscope, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { STATUS_STYLE } from "@/components/status-badge";
import { TrendsLineChart } from "@/components/trends-line-chart";
import { findConnectedClusters, type ClusterMatch } from "@/lib/clinical-clusters";
import { RECORD_KIND_LABEL, recordEvents, type RecordEvent } from "@/lib/clinical-records";
import { healthRecordsQuery } from "@/lib/health-records-query";
import { generateHealthPicture } from "@/lib/health-picture.functions";
import type { HealthPicture } from "@/lib/health-picture";
import { buildSeries, monthLabel, type SeriesPoint } from "@/lib/longitudinal";
import { normalizeStatus, STATUS_LABEL } from "@/lib/result-status";
import { trendsQuery } from "@/lib/trends-query";
import { AboutYou } from "@/components/about-you-summary";
import { TestPanelList } from "@/components/test-panel-list";
import { DoctorFinder } from "@/components/doctor-finder";
import { specialtiesIn } from "@/lib/doctors";
import type { profileLines } from "@/lib/patient-profile";
import { buildParameters, fullDate, shortDate } from "@/lib/trends-presentation";
import { activeScope, memberArg } from "@/lib/active-person";
import { personKey } from "@/lib/family";

const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`rounded-xl border border-border bg-card p-5 shadow-card ${className}`}>{children}</div>;
const H2 = ({ children, sub }: { children: React.ReactNode; sub?: string }) => <div><h2 className="text-xl font-semibold">{children}</h2>{sub && <p className="text-sm text-muted-foreground">{sub}</p>}</div>;
const STRENGTH: Record<"strong" | "moderate" | "weak", { label: string; className: string }> = {
  strong: { label: "Strong evidence", className: "border-primary/30 bg-primary text-primary-foreground" },
  moderate: { label: "Moderate evidence", className: "border-primary/25 bg-accent text-primary" },
  weak: { label: "Weak evidence", className: "border-border bg-muted text-foreground" },
};

/** Cross-report view: code links related results instantly; the AI ranking loads after. Sections fold so the page stays short. */
export function HealthPicturePage({ about = [] }: { about?: ReturnType<typeof profileLines> }) {
  const { data: rows } = useSuspenseQuery(trendsQuery());
  const { data: records } = useSuspenseQuery(healthRecordsQuery());
  const series = useMemo(() => buildSeries(rows), [rows]);
  const events = useMemo(() => recordEvents(records), [records]);
  const clusters = useMemo(() => findConnectedClusters(series, events), [series, events]);
  const dates = useMemo(() => [...new Set([...series.flatMap(s => s.points.map(p => p.date)), ...events.map(e => e.date)])].sort(), [series, events]);
  const fingerprint = useMemo(() => [...new Set([...rows.map(r => r.report_id), ...records.map(r => r.id)])].sort().join(",") + `:${rows.length}:${events.length}`, [rows, records, events]);
  const hasData = rows.length > 0 || events.length > 0;
  const generate = useServerFn(generateHealthPicture);
  const ai = useQuery({
    queryKey: ["health-picture", personKey(activeScope().personId), fingerprint],
    enabled: hasData,
    staleTime: Infinity, gcTime: Infinity, retry: false, refetchOnWindowFocus: false,
    queryFn: async (): Promise<HealthPicture> => { const r = await generate({ data: memberArg() }); if (!r.ok) throw new Error(r.error); return r.picture; },
  });
  const picture = ai.data;
  // Only the first finding and the top cause start open.
  const [openFindings, setOpenFindings] = useState<Set<string>>(() => new Set(clusters[0] ? [clusters[0].id] : []));
  const [openCauses, setOpenCauses] = useState<Set<number>>(() => new Set([0]));
  const toggle = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; };
  const allOpen = clusters.length > 0 && clusters.every(c => openFindings.has(c.id));
  const tests = picture?.tests_to_upload ?? [];
  const top = picture?.likely_causes[0];

  if (!hasData) return <div className="space-y-4 py-12 text-center"><FileText className="mx-auto size-10 text-primary" aria-hidden /><h2 className="text-xl font-semibold">Nothing to connect yet</h2><p className="text-muted-foreground">Upload lab reports, prescriptions, imaging, endoscopy or biopsy reports and we'll connect them.</p><Button asChild><Link to="/upload"><Upload aria-hidden />Upload report</Link></Button></div>;

  return <section aria-labelledby="hp-heading" className="space-y-8">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 id="hp-heading" className="flex items-center gap-2 text-3xl font-semibold"><Sparkles className="size-6 text-primary" aria-hidden />Health picture</h1>
        <p className="mt-1 text-muted-foreground">Connected across {dates.length} report date{dates.length === 1 ? "" : "s"}{dates.length > 1 ? `, ${fullDate(dates[0]!)} to ${fullDate(dates.at(-1)!)}` : ""}.</p>
      </div>
      <div className="flex gap-2 print:hidden">
        {picture && <Button variant="outline" size="sm" onClick={() => window.print()}><Printer aria-hidden />Print for doctor</Button>}
        <Button variant="outline" size="sm" onClick={() => void ai.refetch()} disabled={ai.isFetching}>{ai.isFetching ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}Refresh</Button>
      </div>
    </div>

    {picture && picture.urgent.length > 0 && <div role="note" className="flex gap-3 rounded-xl border border-status-red-fg/30 bg-status-red-bg p-4 text-status-red-fg"><AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /><div><p className="font-semibold">Talk to a doctor promptly</p><p className="mt-1 text-foreground">Your lab marked {picture.urgent.map(u => `${u.test}${u.date ? ` (${fullDate(u.date)})` : ""}`).join(", ")} as critical.</p></div></div>}

    <Card className="space-y-4">
      {picture ? <p className="text-lg font-medium">{picture.headline}</p>
        : ai.isError ? <div role="alert" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p className="flex items-center gap-2"><AlertTriangle className="size-5 shrink-0 text-destructive" aria-hidden />{ai.error.message}</p><Button variant="outline" onClick={() => void ai.refetch()}>Try again</Button></div>
        : <p role="status" className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Connecting results across all your reports…</p>}
      {!clusters.length && <p className="text-muted-foreground">No lab result is outside its range and no record reports an abnormal finding, so there is nothing to connect yet.</p>}
      {(clusters.length > 0 || picture) && <nav aria-label="On this page" className="grid gap-2 sm:grid-cols-3 print:hidden">
        {clusters.length > 0 && <JumpTile href="#findings" label="Connected findings" value={`${clusters.length} ${clusters.length === 1 ? "area" : "areas"}`} />}
        {top && <JumpTile href="#causes" label="Most likely cause" value={top.title} />}
        {tests.length > 0 && <JumpTile href="#tests-to-get" label="Tests to get" value={`${tests.length} ${tests.length === 1 ? "test" : "tests"}`} />}
      </nav>}
    </Card>

    {about.length > 0 && <AboutYou lines={about} />}

    {clusters.length > 0 && <div id="findings" className="scroll-mt-4 space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2"><H2 sub="Related tests side by side, report by report. Tap a card to see the values.">Connected findings</H2>
        {clusters.length > 1 && <Button variant="ghost" size="sm" className="print:hidden" onClick={() => setOpenFindings(allOpen ? new Set() : new Set(clusters.map(c => c.id)))}>{allOpen ? "Collapse all" : "Expand all"}</Button>}</div>
      {clusters.map(c => <ClusterCard key={c.id} cluster={c} rows={rows} open={openFindings.has(c.id)} onToggle={() => setOpenFindings(s => toggle(s, c.id))} hasTests={tests.length > 0} timeline={picture?.connected_findings.find(f => f.cluster_id === c.id)?.timeline} />)}
    </div>}

    {picture && picture.likely_causes.length > 0 && <div id="causes" className="scroll-mt-4 space-y-3">
      <H2 sub="Ranked from most to least likely. A doctor must confirm any cause.">Likely causes</H2>
      <ol className="space-y-3">{picture.likely_causes.map((cause, i) => { const open = openCauses.has(i); return <li key={cause.title}><Card className="space-y-3">
        <button type="button" aria-expanded={open} onClick={() => setOpenCauses(s => toggle(s, i))} className="flex w-full flex-wrap items-center justify-between gap-2 text-left">
          <span className="flex items-center gap-2 text-lg font-semibold"><ChevronDown className={`size-5 shrink-0 text-muted-foreground transition-transform print:hidden ${open ? "rotate-180" : ""}`} aria-hidden /><span className="text-muted-foreground">{i + 1}.</span>{cause.title}</span>
          <span className={`rounded-full border px-2.5 py-0.5 text-sm font-medium ${STRENGTH[cause.strength].className}`}>{STRENGTH[cause.strength].label}</span>
        </button>
        <div className={`space-y-3 ${open ? "" : "hidden print:block"}`}>
          <div className="grid gap-4 md:grid-cols-2">
            <div><p className="font-medium">Points toward it</p><ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">{cause.evidence_for.map(e => <li key={e}>{e}</li>)}</ul></div>
            {cause.evidence_against.length > 0 && <div><p className="font-medium">Points away from it</p><ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">{cause.evidence_against.map(e => <li key={e}>{e}</li>)}</ul></div>}
          </div>
          {cause.what_would_confirm && <p><span className="font-medium">What would confirm it: </span><span className="text-muted-foreground">{cause.what_would_confirm}</span></p>}
        </div>
      </Card></li>; })}</ol>
    </div>}

    {(clusters.length > 0 || picture) && <div className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-accent p-5 sm:flex-row sm:items-center sm:justify-between print:hidden">
      <div><p className="text-lg font-semibold">Narrow this down</p><p className="text-muted-foreground">Answer a few questions, one at a time, and we'll re-rank these causes with your symptoms.</p></div>
      <Button asChild className="shrink-0"><Link to="/symptoms" search={{ from: "insights" }}><Stethoscope aria-hidden />Start symptom check</Link></Button>
    </div>}

    {tests.length > 0 && <div id="tests-to-get" className="scroll-mt-4 space-y-3">
      <H2 sub="What a doctor would usually order next. Get these done and upload the reports to sharpen the picture.">Tests to get</H2>
      <TestPanelList tests={tests} />
    </div>}

    {picture && <NextSteps picture={picture} />}
    <p className="border-t border-border pt-4 text-sm text-muted-foreground">These are likely causes ranked from your reports. They are not a diagnosis, and only a doctor who knows your history and examines you can confirm them.</p>
  </section>;
}

function JumpTile({ href, label, value }: { href: string; label: string; value: string }) {
  return <a href={href} className="rounded-lg border border-border bg-background p-3 transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-primary">
    <span className="block text-sm text-muted-foreground">{label}</span><span className="line-clamp-2 font-semibold text-foreground">{value}</span>
  </a>;
}

function cell(p: SeriesPoint | undefined) {
  if (!p) return null;
  const status = normalizeStatus(p.status);
  const Arrow = p.direction === "low" ? ArrowDown : p.direction === "high" ? ArrowUp : null;
  return { status, Arrow, text: `${p.value ?? p.value_raw ?? "—"}`, label: p.direction === "low" ? "below range" : p.direction === "high" ? "above range" : STATUS_LABEL[status] };
}

function ClusterCard({ cluster, rows, timeline, open, onToggle, hasTests }: { cluster: ClusterMatch; rows: Parameters<typeof buildParameters>[0]; timeline?: string | undefined; open: boolean; onToggle: () => void; hasTests: boolean }) {
  const [chart, setChart] = useState(false);
  const dates = [...new Set(cluster.related.flatMap(r => r.series.points.map(p => p.date)))].sort();
  const parameters = useMemo(() => chart ? buildParameters(rows).filter(p => cluster.related.some(r => r.series.key === p.key)) : [], [chart, rows, cluster]);
  const triggerText = cluster.triggers.map(t => `${t.name} ${t.direction === "low" ? "below" : "above"} range${t.persistent ? ` in ${t.outside_count} reports` : " in the latest report"}`).join(" · ") || "Linked by a finding in your records";
  const hasLabs = cluster.related.length > 0;
  const bodyId = `finding-${cluster.id}`;
  return <Card className="space-y-4">
    <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={onToggle} className="flex w-full items-start gap-2 text-left">
      <ChevronDown className={`mt-1 size-5 shrink-0 text-muted-foreground transition-transform print:hidden ${open ? "rotate-180" : ""}`} aria-hidden />
      <span className="space-y-1">
        <span className="block text-lg font-semibold">{cluster.title}</span>
        <span className="block text-sm font-medium text-primary">{triggerText}</span>
        {timeline && <span className="block text-muted-foreground">{timeline}</span>}
      </span>
    </button>

    <div id={bodyId} className={`space-y-4 ${open ? "" : "hidden print:block"}`}>
    {cluster.events.length > 0 && <RecordEvents events={cluster.events} />}

    {/* Phones: one block per test with a row of dated values. */}
    <div className="space-y-3 md:hidden">{cluster.related.map(r => <div key={r.series.key} className="space-y-1.5">
      <p className="font-medium">{r.series.name}{r.series.unit ? <span className="font-normal text-muted-foreground"> ({r.series.unit})</span> : null}</p>
      <ul className="flex flex-wrap gap-1.5">{r.series.points.map(p => { const c = cell(p)!; return <li key={p.date} className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-sm ${STATUS_STYLE[c.status]}`} aria-label={`${shortDate(p.date)}: ${c.text}, ${c.label}`}><span className="text-xs opacity-80">{monthLabel(p.date)}</span><span className="font-semibold">{c.text}</span>{c.Arrow && <c.Arrow className="size-3.5" aria-hidden />}</li>; })}</ul>
    </div>)}</div>

    {/* Tablet and up: tests down, report dates across. */}
    {hasLabs && <div className="hidden overflow-x-auto md:block">
      <table className="w-full border-separate border-spacing-1 text-sm">
        <thead><tr><th scope="col" className="text-left font-medium text-muted-foreground">Test</th>{dates.map(d => <th key={d} scope="col" className="whitespace-nowrap px-2 text-center font-medium text-muted-foreground">{monthLabel(d)}</th>)}</tr></thead>
        <tbody>
          {cluster.related.map(r => <tr key={r.series.key}>
            <th scope="row" className="whitespace-nowrap pr-3 text-left font-medium">{r.series.name}{r.series.unit && <span className="font-normal text-muted-foreground"> ({r.series.unit})</span>}</th>
            {dates.map(d => { const c = cell(r.series.points.find(p => p.date === d)); return <td key={d} className="text-center">{c ? <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-semibold ${STATUS_STYLE[c.status]}`} title={c.label}>{c.text}{c.Arrow && <c.Arrow className="size-3.5" aria-label={c.label} />}</span> : <span className="text-muted-foreground" aria-label="Not tested">·</span>}</td>; })}
          </tr>)}
        </tbody>
      </table>
    </div>}
    {cluster.missing.length > 0 && hasTests && <a href="#tests-to-get" className="inline-block text-sm font-medium text-primary hover:underline print:hidden">Tests that would complete this picture ↓</a>}

    <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Stethoscope className="size-4" aria-hidden />Usually looked at by: {cluster.specialist}</p>
      {dates.length > 1 && <Button variant="ghost" size="sm" onClick={() => setChart(v => !v)} aria-expanded={chart}><ChevronDown className={`transition-transform ${chart ? "rotate-180" : ""}`} aria-hidden />{chart ? "Hide chart" : "Show chart"}</Button>}
    </div>
    {chart && parameters.length > 0 && <TrendsLineChart parameters={parameters} />}
    </div>
  </Card>;
}

const EVENT_ICON: Record<RecordEvent["type"], typeof Pill> = { finding: FileSearch, condition: Stethoscope, medication: Pill, test_advised: Link2 };
const EVENT_LABEL: Record<RecordEvent["type"], string> = { finding: "Finding", condition: "Doctor noted", medication: "Medicine listed", test_advised: "Test advised" };

/** Findings, conditions and medicines from non-lab records that relate to this cluster, newest first. */
function RecordEvents({ events }: { events: RecordEvent[] }) {
  const [all, setAll] = useState(false);
  const sorted = [...events].reverse();
  const shown = all ? sorted : sorted.slice(0, 4);
  return <div className="space-y-2 rounded-lg bg-muted p-3">
    <p className="text-sm font-medium">From your other records</p>
    <ul className="space-y-1.5">{shown.map((e, i) => { const Icon = EVENT_ICON[e.type]; return <li key={`${e.record_id}-${i}`} className="flex items-start gap-2 text-sm">
      <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <span><Link to="/records/$recordId" params={{ recordId: e.record_id }} className="font-medium text-primary hover:underline">{RECORD_KIND_LABEL[e.record_kind]}, {monthLabel(e.date)}</Link><span className="text-muted-foreground"> · {EVENT_LABEL[e.type]}: </span>{e.text}</span>
    </li>; })}</ul>
    {sorted.length > 4 && <Button variant="link" size="sm" className="h-auto px-0" onClick={() => setAll(v => !v)}>{all ? "Show fewer" : `Show all ${sorted.length}`}</Button>}
  </div>;
}

function NextSteps({ picture }: { picture: HealthPicture }) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const q = picture.questions_for_doctor;
  const [finding, setFinding] = useState(false);
  async function copy() { await navigator.clipboard.writeText(q.map(x => `☐ ${x}`).join("\n")); setCopied(true); setTimeout(() => setCopied(false), 2000); }
  return <div className="grid gap-4 md:grid-cols-2">
    {picture.specialists.length > 0 && <Card className="flex flex-col gap-3"><p className="flex items-center gap-2 font-semibold"><Stethoscope className="size-5 text-primary" aria-hidden />Who to see</p><ul className="flex-1 space-y-1">{picture.specialists.map(s => <li key={s.cluster_id}><span className="font-medium">{s.specialist}</span><span className="text-muted-foreground"> for {s.title.toLowerCase()}</span></li>)}</ul>
      <Button className="self-start print:hidden" onClick={() => setFinding(true)}><MapPin aria-hidden />Find a doctor near me</Button>
      {finding && <DoctorFinder specialties={specialtiesIn(picture.specialists.map(s => s.specialist).join("; "))} onClose={() => setFinding(false)} />}</Card>}
    {picture.seek_care_sooner_if.length > 0 && <Card><p className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="size-5 text-primary" aria-hidden />See a doctor sooner if…</p><ul className="list-disc space-y-1 pl-5">{picture.seek_care_sooner_if.map(x => <li key={x}>{x}</li>)}</ul></Card>}
    {/* Warning signs stay visible; only the longer question list folds. */}
    {q.length > 0 && <Card className="md:col-span-2"><div className="flex flex-wrap items-center justify-between gap-2"><button type="button" aria-expanded={open} aria-controls="doctor-questions" onClick={() => setOpen(v => !v)} className="flex items-center gap-2 text-left font-semibold"><ChevronDown className={`size-5 text-muted-foreground transition-transform print:hidden ${open ? "rotate-180" : ""}`} aria-hidden />Questions for your doctor <span className="font-normal text-muted-foreground">({q.length})</span></button>{open && <Button size="sm" variant="outline" onClick={copy} className="print:hidden"><ClipboardCopy aria-hidden />{copied ? "Copied" : "Copy"}</Button>}</div><ul id="doctor-questions" className={`mt-3 space-y-2 ${open ? "" : "hidden print:block"}`}>{q.map(x => <li key={x}><label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" /><span>{x}</span></label></li>)}</ul></Card>}
  </div>;
}
