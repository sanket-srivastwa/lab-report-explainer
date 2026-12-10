import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarSearch, Loader2, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { findMissingDates, resumeReport, STALE_MS, type DatesResult } from "@/lib/report-fixes.functions";
import { processReport } from "@/lib/process-report.functions";
import { processRecord } from "@/lib/process-record.functions";

const REFRESH = [["reports"], ["records"], ["trend-points"], ["report-display-history"], ["health-records"]];

/** True when a report needs a nudge: never started, or "processing" for too long. */
export function isStuck(r: { status: string | null; created_at: string | null }, now = Date.now()): boolean {
  if (r.status === "uploaded" || r.status == null) return true;
  return r.status === "processing" && !!r.created_at && now - Date.parse(r.created_at) > STALE_MS;
}

/** "Read now" for a report whose reading never started or was cut off. */
export function ResumeButton({ id, status }: { id: string; status: string | null }) {
  const resume = useServerFn(resumeReport);
  const readLab = useServerFn(processReport);
  const readRecord = useServerFn(processRecord);
  const queryClient = useQueryClient();
  const [state, setState] = useState<"idle" | "working" | "busy">("idle");
  const [error, setError] = useState<string | null>(null);
  const refresh = () => { for (const key of REFRESH) void queryClient.invalidateQueries({ queryKey: key }); };
  async function run() {
    setState("working"); setError(null);
    const r = await resume({ data: { report_id: id } }).catch(() => null);
    if (!r?.ok) { setState("idle"); setError(r?.error ?? "That didn't work. Please try again."); refresh(); return; }
    if (r.state === "busy") { setState("busy"); return; }
    if (r.state === "ready") {
      // Reading takes a minute or two; the list polls while it's "processing".
      const read = r.kind === "lab" ? readLab({ data: { report_id: id, file_path: r.file_path } }) : readRecord({ data: { report_id: id } });
      void read.catch(() => undefined).finally(refresh);
      setTimeout(refresh, 1500);
    }
    refresh(); setState("idle");
  }
  return <span className="flex flex-col items-end gap-1">
    <Button size="sm" variant="outline" disabled={state === "working"} onClick={() => void run()}>
      {state === "working" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RotateCw className="size-4" aria-hidden />}{status === "processing" ? "Restart" : "Read now"}
    </Button>
    {state === "busy" && <span className="text-xs text-muted-foreground">Still being read. Check back in a few minutes.</span>}
    {error && <span role="alert" className="max-w-56 text-right text-xs text-destructive">{error}</span>}
  </span>;
}

/** On My reports: finds dates printed on reports that were read without one. */
export function MissingDates({ count }: { count: number }) {
  const find = useServerFn(findMissingDates);
  const queryClient = useQueryClient();
  const [state, setState] = useState<"idle" | "working">("idle");
  const [result, setResult] = useState<Extract<DatesResult, { ok: true }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!count && !result) return null;
  async function run() {
    setState("working"); setError(null);
    const r = await find().catch(() => null);
    setState("idle");
    if (!r?.ok) { setError(r?.error ?? "That didn't work. Please try again."); return; }
    setResult(r);
    for (const key of REFRESH) void queryClient.invalidateQueries({ queryKey: key });
  }
  return (
    <section aria-labelledby="missing-dates" className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-50 p-4 text-amber-950 dark:bg-amber-400/10 dark:text-amber-100">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="missing-dates" className="flex items-center gap-2 font-semibold"><CalendarSearch className="size-5" aria-hidden />{result ? `Found the date on ${result.fixed} report${result.fixed === 1 ? "" : "s"}` : `${count} report${count === 1 ? " has" : "s have"} no date`}</h2>
          {!result && <p className="text-sm">Charts put {count === 1 ? "it" : "them"} on the day you uploaded, so trends look wrong. We can look for the date printed on each report.</p>}
        </div>
        {!result && <Button variant="outline" className="shrink-0 bg-transparent" disabled={state === "working"} onClick={() => void run()}>{state === "working" && <Loader2 className="size-4 animate-spin" aria-hidden />}Find the dates</Button>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {result && result.missing.length > 0 && <div className="text-sm">
        <p>No date could be found on {result.missing.length === 1 ? "this one (it may be a scan)" : "these (they may be scans)"}. Open {result.missing.length === 1 ? "it" : "each"} and choose <strong>Add the date</strong>:</p>
        <ul className="mt-1 list-disc pl-6">{result.missing.map(m => <li key={m.id}>{m.is_lab
          ? <Link to="/reports/$reportId" params={{ reportId: m.id }} className="underline underline-offset-2">{m.label}</Link>
          : <Link to="/records/$recordId" params={{ recordId: m.id }} className="underline underline-offset-2">{m.label}</Link>}</li>)}</ul>
      </div>}
    </section>
  );
}
