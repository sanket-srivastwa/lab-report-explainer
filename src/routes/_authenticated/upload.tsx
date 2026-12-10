import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { processReport } from "@/lib/process-report.functions";
import { processRecord } from "@/lib/process-record.functions";
import { useState } from "react";
import { ImmersiveShell } from "@/components/immersive-shell";
import { ArrowLeft, CheckCircle2, FileSearch, FileUp, Loader2, Lock, Stethoscope } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { sha256Hex } from "@/lib/upload-rules";
import { Input } from "@/components/ui/input";
import { ACCEPT, checkSelection, ConvertError, toPdf, type PickedKind } from "@/lib/file-convert";
import { detectRecord, setRecordType } from "@/lib/detect-record.functions";
import { TYPE_NAME, type Detection } from "@/lib/detect-record";
import { normalizeRecordType, RECORD_TYPES, type RecordType } from "@/lib/records";

export const Route = createFileRoute("/_authenticated/upload")({
  head: () => ({
    meta: [
      { title: "Upload report · AI Lab Report Explainer" },
      { name: "description", content: "Upload lab reports, prescriptions, imaging, endoscopy and biopsy reports." },
      { property: "og:title", content: "Upload report · AI Lab Report Explainer" },
      { property: "og:description", content: "Upload lab reports, prescriptions, imaging, endoscopy and biopsy reports." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: UploadPage,
});

type Phase = "idle" | "preparing" | "ready" | "uploading" | "detecting" | "confirm";
const PHASE_TEXT: Partial<Record<Phase, string>> = {
  preparing: "Preparing your file…",
  uploading: "Uploading…",
  detecting: "Working out what kind of report this is…",
};
const TYPE_HINT: Record<RecordType, string> = {
  lab_report: "Blood, urine or other test results with values",
  prescription: "Medicines a doctor prescribed",
  imaging: "X-ray, ultrasound, CT, MRI, echo, ECG",
  other: "Endoscopy, biopsy, discharge summary, doctor's note",
};

function UploadPage() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>("idle");
  const [picked, setPicked] = useState<{ names: string[]; pages: number; kind: PickedKind; bytes: Uint8Array } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{ id: string; label: string; isLab: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState("");
  const [reportDate, setReportDate] = useState("");
  const [pending, setPending] = useState<{ id: string; path: string; detection: Detection | null } | null>(null);
  const [uploaded, setUploaded] = useState<{ id: string; isLab: boolean; readAs: string } | null>(null);
  const process = useServerFn(processReport);
  const readRecord = useServerFn(processRecord);
  const detect = useServerFn(detectRecord);
  const saveType = useServerFn(setRecordType);
  const busy = phase === "preparing" || phase === "uploading" || phase === "detecting";

  function reset() { setPhase("idle"); setPicked(null); setError(null); setHash(null); setDuplicate(null); setPending(null); setUploaded(null); setTitle(""); setReportDate(""); }

  async function pick(list: FileList | File[] | null | undefined) {
    const files = Array.from(list ?? []);
    setError(null); setDuplicate(null); setHash(null); setPicked(null);
    if (!files.length) { setPhase("idle"); return; }
    const problem = checkSelection(files);
    if (problem) { setError(problem); setPhase("idle"); return; }
    setPhase("preparing");
    try {
      const { bytes, pages, kind } = await toPdf(files);
      const digest = await sha256Hex(bytes.slice().buffer);
      setHash(digest);
      const { data: match } = await supabase.from("reports").select("id, title, lab_name, report_date, record_type")
        .eq("status", "done").eq("summary->>file_hash", digest)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (match) setDuplicate({ id: match.id, isLab: normalizeRecordType(match.record_type) === "lab_report", label: match.title || match.lab_name || (match.report_date ? new Date(match.report_date).toLocaleDateString(undefined, { dateStyle: "medium" }) : "an earlier report") });
      setPicked({ names: files.map(f => f.name), pages, kind, bytes });
      setPhase("ready");
    } catch (e) {
      setError(e instanceof ConvertError ? e.message : "This file couldn't be prepared. Please try another one.");
      setPhase("idle");
    }
  }

  /** Starts reading in the background with the right pipeline, then shows what to do next. */
  function start(id: string, path: string, type: RecordType, description: string | null) {
    if (type === "lab_report") {
      const refresh = () => { for (const key of [["reports"], ["records"], ["report", id], ["results", id], ["report-display-history"], ["trend-points"]]) void queryClient.invalidateQueries({ queryKey: key }); };
      process({ data: { report_id: id, file_path: path } }).catch(() => undefined).finally(refresh);
    } else {
      const refresh = () => { for (const key of [["reports"], ["records"], ["record", id], ["health-records"]]) void queryClient.invalidateQueries({ queryKey: key }); };
      readRecord({ data: { report_id: id } }).catch(() => undefined).finally(refresh);
    }
    void queryClient.invalidateQueries({ queryKey: ["reports"] });
    void queryClient.invalidateQueries({ queryKey: ["records"] });
    setPending(null);
    setPhase("idle");
    setUploaded({ id, isLab: type === "lab_report", readAs: description ? `${TYPE_NAME[type]}: ${description}` : TYPE_NAME[type] });
  }

  async function handleUpload() {
    if (!picked || busy) return;
    setError(null);
    setPhase("uploading");
    try {
      const path = `${user.id}/${crypto.randomUUID()}.pdf`;
      const { error: upErr } = await supabase.storage.from("reports").upload(path, new Blob([picked.bytes.slice()], { type: "application/pdf" }), { contentType: "application/pdf" });
      if (upErr) throw new Error("The file could not be uploaded. Please try again.");
      const { data: report, error: insErr } = await supabase.from("reports")
        .insert({ user_id: user.id, file_path: path, status: "uploaded", record_type: "lab_report", title: title.trim() || null, report_date: reportDate || null }).select("id").single();
      if (insErr || !report) throw new Error("The report could not be saved. Please try again.");

      setPhase("detecting");
      const r = await detect({ data: { report_id: report.id } }).catch(() => null);
      if (r?.ok && r.confident) { start(report.id, path, r.detection.type, r.detection.description); return; }
      // Not sure: ask, with the best guess picked.
      setPending({ id: report.id, path, detection: r?.ok ? r.detection : null });
      setPhase("confirm");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setPhase("ready");
    }
  }

  async function confirmType(type: RecordType) {
    if (!pending) return;
    setError(null);
    const r = await saveType({ data: { report_id: pending.id, type } }).catch(() => null);
    if (!r?.ok) { setError("That couldn't be saved. Please try again."); return; }
    start(pending.id, pending.path, type, pending.detection?.type === type ? pending.detection.description : null);
  }

  if (uploaded) return <NextStep id={uploaded.id} isLab={uploaded.isLab} readAs={uploaded.readAs} onAnother={reset} />;

  if (phase === "confirm" && pending) return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-foreground">What kind of report is this?</h1>
        <p className="text-base text-muted-foreground">{pending.detection?.description ? <>It looks like: <span className="font-medium text-foreground">{pending.detection.description}</span>. </> : null}We weren't sure, so please pick one. It decides how the report is read.</p>
      </div>
      <div role="radiogroup" aria-label="Record type" className="grid gap-3 sm:grid-cols-2">
        {RECORD_TYPES.map(t => {
          const best = pending.detection?.type === t && (pending.detection?.confidence ?? 0) > 0;
          return <button key={t} type="button" role="radio" aria-checked={best} onClick={() => void confirmType(t)}
            className={`flex flex-col gap-1 rounded-xl border p-4 text-left transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-primary ${best ? "border-primary bg-accent" : "border-border bg-card"}`}>
            <span className="font-semibold text-foreground">{TYPE_NAME[t]}{best && <span className="ml-2 text-sm font-normal text-primary">Our best guess</span>}</span>
            <span className="text-sm text-muted-foreground">{TYPE_HINT[t]}</span>
          </button>;
        })}
      </div>
      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-base text-destructive">{error}</p>}
    </div>
  );

  const names = picked?.names ?? [];
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Link to="/my-reports" className="inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to reports
      </Link>
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Upload a report</h1>
        <p className="text-base text-muted-foreground">Any medical report: lab tests, prescriptions, scans, endoscopy, biopsy or discharge summaries. We'll work out what it is.</p>
      </div>

      <label
        onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); if (!busy) void pick(e.dataTransfer.files); }}
        className={`flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${dragging ? "border-primary bg-accent" : "border-border bg-card hover:border-primary"} ${busy ? "pointer-events-none opacity-70" : ""}`}>
        {phase === "preparing" ? <Loader2 className="size-10 animate-spin text-primary" aria-hidden /> : picked ? <CheckCircle2 className="size-10 text-primary" aria-hidden /> : <FileUp className="size-10 text-primary" aria-hidden />}
        <span className="text-lg font-medium text-foreground">
          {names.length === 1 ? names[0] : names.length > 1 ? `${names.length} photos` : "Choose a file or drop it here"}
        </span>
        <span className="text-sm text-muted-foreground">
          {picked ? `${picked.pages} page${picked.pages === 1 ? "" : "s"} · tap to choose a different file` : "PDF, Word (.docx) or photos (JPG, PNG). Several photos of one report are joined together."}
        </span>
        <input type="file" accept={ACCEPT} multiple className="sr-only" aria-label="Report file" disabled={busy}
          onChange={e => { void pick(e.target.files); e.target.value = ""; }} />
      </label>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <label className="space-y-1">
          <span className="text-base font-medium text-foreground">Report name <span className="font-normal text-muted-foreground">(optional)</span></span>
          <Input value={title} maxLength={120} disabled={busy} placeholder="e.g. Annual check-up" onChange={e => setTitle(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="text-base font-medium text-foreground">Report date <span className="font-normal text-muted-foreground">(optional)</span></span>
          <Input type="date" value={reportDate} disabled={busy} max={new Date().toISOString().slice(0, 10)} onChange={e => setReportDate(e.target.value)} />
        </label>
      </div>
      <p className="-mt-2 text-sm text-muted-foreground">Leave these empty and we'll read the date and lab name from the report.</p>

      <p className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="size-4 shrink-0" aria-hidden />Private: only you can see your records.</p>

      {busy && PHASE_TEXT[phase] && <p role="status" className="flex items-center gap-2 text-base text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />{PHASE_TEXT[phase]}</p>}

      {duplicate && (
        <div role="status" className="space-y-3 rounded-2xl border border-border bg-accent p-4 text-accent-foreground">
          <p className="font-medium">You've uploaded this file before ({duplicate.label}).</p>
          <p className="text-base">You can open the results from that upload instead of reading it again.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button asChild>{duplicate.isLab ? <Link to="/reports/$reportId" params={{ reportId: duplicate.id }}>Use previous results</Link> : <Link to="/records/$recordId" params={{ recordId: duplicate.id }}>Use previous results</Link>}</Button>
            <Button variant="outline" onClick={() => setDuplicate(null)}>Read it again</Button>
          </div>
        </div>
      )}

      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-base text-destructive">{error}</p>}

      {picked && !duplicate && <Button size="lg" className="w-full" disabled={busy} onClick={() => void handleUpload()}>
        {busy && phase !== "preparing" ? <><Loader2 className="size-4 animate-spin" aria-hidden />{phase === "detecting" ? "Reading…" : "Uploading…"}</> : <><FileUp aria-hidden />Upload and read</>}
      </Button>}
    </div>
  );
}

/** Shown after every upload, full-screen: read the report on its own, or add symptoms so both are analysed together. */
function NextStep({ id, isLab, readAs, onAnother }: { id: string; isLab: boolean; readAs: string; onAnother: () => void }) {
  const navigate = useNavigate();
  const analyse = () => isLab ? navigate({ to: "/reports/$reportId", params: { reportId: id } }) : navigate({ to: "/records/$recordId", params: { recordId: id } });
  const card = "group flex flex-col gap-3 rounded-3xl border p-7 text-left transition-all duration-300 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-primary";
  return (
    <ImmersiveShell title="Report uploaded" stepKey="next" onClose={() => void analyse()} closeLabel="Close and open my report"
      footer={<p className="text-center"><Button variant="link" className="text-muted-foreground" onClick={onAnother}>Upload another report</Button></p>}>
      <div className="space-y-8">
        <div className="space-y-3 text-center">
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/15 shadow-[0_0_50px_-10px] shadow-primary"><CheckCircle2 className="size-8 text-primary" aria-hidden /></div>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">We're reading your report</h2>
          <p className="text-sm font-medium text-primary">Read as: {readAs}</p>
          <p className="text-lg text-muted-foreground">What would you like to do next?</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <button type="button" onClick={() => void navigate({ to: "/symptoms", search: { report: id } })} className={`${card} animate-emerge border-primary bg-primary/15 shadow-[0_0_40px_-12px] shadow-primary/70`}>
            <Stethoscope className="size-9 text-primary transition-transform group-hover:scale-110" aria-hidden />
            <span className="text-xl font-semibold">Add my symptoms too</span>
            <span className="text-muted-foreground">A few questions about the results outside range, one at a time. Then your report and symptoms are analysed together.</span>
          </button>
          <button type="button" onClick={() => void analyse()} className={`${card} animate-emerge-late border-white/15 bg-white/[0.04] hover:border-white/35`}>
            <FileSearch className="size-9 text-primary transition-transform group-hover:scale-110" aria-hidden />
            <span className="text-xl font-semibold">Just analyse my report</span>
            <span className="text-muted-foreground">See every result explained, what's outside range and how it compares with earlier reports.</span>
          </button>
        </div>
      </div>
    </ImmersiveShell>
  );
}
