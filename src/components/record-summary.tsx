import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, CheckCircle2, ClipboardList, HelpCircle, Loader2, Pill, RefreshCw, ScanSearch, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { STATUS_STYLE } from "@/components/status-badge";
import { parseRecord, RECORD_KIND_LABEL } from "@/lib/clinical-records";
import { processRecord } from "@/lib/process-record.functions";
import type { Json } from "@/integrations/supabase/types";

const SIGNIFICANCE = {
  abnormal: { style: STATUS_STYLE.yellow, Icon: AlertCircle, label: "Reported as abnormal" },
  normal: { style: STATUS_STYLE.green, Icon: CheckCircle2, label: "Reported as normal" },
  uncertain: { style: STATUS_STYLE.needs_review, Icon: HelpCircle, label: "Not stated" },
} as const;

/** What a non-lab record says, as transcribed from the document (no interpretation). */
export function RecordSummary({ id, status, summary }: { id: string; status: string | null; summary: Json | null }) {
  const record = parseRecord(summary);
  const read = useServerFn(processRecord);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const processing = status === "processing" || busy;
  const failed = status === "failed" && summary && typeof summary === "object" && !Array.isArray(summary) && typeof summary["processing_error"] === "string" ? summary["processing_error"] : null;

  async function run() {
    setBusy(true); setError(null);
    try { const r = await read({ data: { report_id: id } }); if (!r.ok) setError(r.error); }
    catch { setError("We couldn't read this record right now. Please try again."); }
    for (const key of [["record", id], ["records"], ["reports"], ["health-records"]]) await queryClient.invalidateQueries({ queryKey: key });
    setBusy(false);
  }

  if (processing) return <p role="status" className="flex items-center gap-2 rounded-xl border border-border bg-card p-4 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Reading this record… it will be added to your health picture.</p>;
  if (!record) return <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
    <p>{error ?? failed ?? "This record hasn't been read yet. Reading it lets your health picture connect it with your lab results."}</p>
    <Button onClick={run}><Sparkles aria-hidden />{failed || error ? "Try again" : "Read this record"}</Button>
  </div>;

  return <section aria-labelledby="record-summary" className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-card">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="record-summary" className="text-xl font-semibold">{RECORD_KIND_LABEL[record.kind]}{record.procedure ? `: ${record.procedure}` : ""}</h2>
        <p className="text-sm text-muted-foreground">As written in the document{record.facility ? ` from ${record.facility}` : ""}.{record.confidence < 0.7 ? " Parts were hard to read, so check them against the file below." : ""}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant="outline"><Link to="/insights">See health picture</Link></Button>
        <Button size="sm" variant="ghost" onClick={run}><RefreshCw aria-hidden />Read again</Button>
      </div>
    </div>
    {error && <p role="alert" className="text-destructive">{error}</p>}

    {record.impression && <div className="rounded-lg bg-muted p-4"><p className="font-medium">Impression / conclusion</p><p className="mt-1">{record.impression}</p></div>}

    {record.findings.length > 0 && <div className="space-y-2"><p className="flex items-center gap-2 font-medium"><ScanSearch className="size-5 text-primary" aria-hidden />Findings</p>
      <ul className="space-y-2">{record.findings.map((f, i) => { const s = SIGNIFICANCE[f.significance]; return <li key={i} className="flex items-start gap-3 rounded-lg border border-border p-3">
        <span className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${s.style}`}><s.Icon className="size-3.5" aria-hidden />{s.label}</span>
        <span>{f.body_site && <span className="font-medium">{f.body_site}: </span>}{f.finding}</span>
      </li>; })}</ul></div>}

    {record.conditions_noted.length > 0 && <div><p className="font-medium">Conditions the doctor noted</p><ul className="mt-1 flex flex-wrap gap-2">{record.conditions_noted.map(c => <li key={c} className="rounded-full border border-primary/20 bg-accent px-2.5 py-0.5 text-sm font-medium text-primary">{c}</li>)}</ul></div>}

    {record.medications.length > 0 && <div className="space-y-2"><p className="flex items-center gap-2 font-medium"><Pill className="size-5 text-primary" aria-hidden />Medicines on this record</p>
      <ul className="divide-y divide-border rounded-lg border border-border">{record.medications.map((m, i) => <li key={i} className="flex flex-wrap justify-between gap-x-4 gap-y-1 p-3"><span className="font-medium">{m.name}{m.strength ? ` ${m.strength}` : ""}</span><span className="text-muted-foreground">{[m.frequency, m.duration].filter(Boolean).join(" · ") || "—"}</span></li>)}</ul></div>}

    {record.tests_advised.length > 0 && <div><p className="flex items-center gap-2 font-medium"><ClipboardList className="size-5 text-primary" aria-hidden />Tests or follow-up advised</p><ul className="mt-1 list-disc space-y-1 pl-5">{record.tests_advised.map(t => <li key={t}>{t}</li>)}</ul></div>}

    <p className="text-sm text-muted-foreground">This is a transcription of your document, not medical advice. Don't change any medicine without talking to your doctor.</p>
  </section>;
}
