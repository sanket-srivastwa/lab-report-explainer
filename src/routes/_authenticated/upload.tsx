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
import { sha256Hex, validatePageCount, validatePdf } from "@/lib/upload-rules";
import { Input } from "@/components/ui/input";
import { RECORD_TYPES, RECORD_TYPE_OPTION, type RecordType } from "@/lib/records";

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

function UploadPage() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [hash, setHash] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{ id: string; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [title, setTitle] = useState("");
  const [recordType, setRecordType] = useState<RecordType>("lab_report");
  const [reportDate, setReportDate] = useState("");
  const [uploaded, setUploaded] = useState<{ id: string; isLab: boolean } | null>(null);
  const process = useServerFn(processReport);
  const readRecord = useServerFn(processRecord);

  async function pick(f: File | undefined) {
    setError(null);
    setDuplicate(null);
    setHash(null);
    if (!f) return setFile(null);
    const problem = validatePdf(f);
    if (problem) { setFile(null); setError(problem); return; }
    setChecking(true);
    try {
      const buffer = await f.arrayBuffer();
      const { PDFDocument } = await import("pdf-lib");
      let pages: number;
      try { pages = (await PDFDocument.load(buffer, { ignoreEncryption: true, updateMetadata: false })).getPageCount(); }
      catch { setFile(null); setError("This PDF couldn't be opened. Please choose another file."); return; }
      const tooMany = validatePageCount(pages);
      if (tooMany) { setFile(null); setError(tooMany); return; }
      const digest = await sha256Hex(buffer);
      setHash(digest);
      const { data: match } = await supabase.from("reports").select("id, title, lab_name, report_date")
        .eq("status", "done").eq("record_type", "lab_report").eq("summary->>file_hash", digest)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (match) setDuplicate({ id: match.id, label: match.title || match.lab_name || (match.report_date ? new Date(match.report_date).toLocaleDateString(undefined, { dateStyle: "medium" }) : "an earlier report") });
      setFile(f);
    } finally { setChecking(false); }
  }

  async function handleUpload() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const path = `${user.id}/${crypto.randomUUID()}.pdf`;
      const uploadStart = performance.now();
      const { error: upErr } = await supabase.storage.from("reports").upload(path, file, { contentType: "application/pdf" });
      console.info("[report-timing]", JSON.stringify({ stage: "file_upload", ms: Math.round(performance.now() - uploadStart), hash }));
      if (upErr) throw new Error("The file could not be uploaded. Please try again.");

      const { data: report, error: insErr } = await supabase
        .from("reports")
        .insert({ user_id: user.id, file_path: path, status: "uploaded", record_type: recordType, title: title.trim() || null, report_date: reportDate || null })
        .select("id")
        .single();
      if (insErr || !report) throw new Error("The report could not be saved. Please try again.");

      // Analysis runs in the background; the details page shows its progress and any failure.
      if (recordType === "lab_report") {
        setAnalysing(true);
        const refresh = () => {
          for (const key of [["reports"], ["records"], ["report", report.id], ["results", report.id], ["report-display-history"], ["trend-points"]]) void queryClient.invalidateQueries({ queryKey: key });
        };
        process({ data: { report_id: report.id, file_path: path } }).catch(() => undefined).finally(refresh);
      } else {
        // Prescriptions, imaging, endoscopy and biopsy reports are read in the background too.
        const refresh = () => { for (const key of [["reports"], ["records"], ["record", report.id], ["health-records"]]) void queryClient.invalidateQueries({ queryKey: key }); };
        readRecord({ data: { report_id: report.id } }).catch(() => undefined).finally(refresh);
      }

      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      await queryClient.invalidateQueries({ queryKey: ["records"] });
      await queryClient.invalidateQueries({ queryKey: ["report", report.id] });
      // Reading has started in the background; let the user choose what to do next.
      setUploaded({ id: report.id, isLab: recordType === "lab_report" });
      setBusy(false);
      setAnalysing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
      setAnalysing(false);
    }
  }

  if (uploaded) return <NextStep {...uploaded} onAnother={() => { setUploaded(null); setFile(null); setHash(null); setTitle(""); setReportDate(""); }} />;

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Link to="/my-reports" className="inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to reports
      </Link>
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Upload a report</h1>
        <p className="text-base text-muted-foreground">Lab reports, prescriptions, imaging (X-ray, MRI, CT, ultrasound), endoscopy and biopsy reports. PDF only, up to 10 MB.</p>
      </div>

      <p className="flex items-center gap-2 rounded-2xl bg-accent px-4 py-3 text-base text-accent-foreground">
        <Lock className="size-4 shrink-0" aria-hidden />
        Your records are private and only visible to you
      </p>

      <label className="flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed border-border bg-card p-10 text-center transition-colors hover:border-primary">
        <FileUp className="size-10 text-primary" aria-hidden />
        <span className="font-medium text-foreground">{file ? file.name : "Choose a PDF file"}</span>
        {file && <span className="text-base text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</span>}
        <input
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          aria-label="Report PDF"
          disabled={busy}
          onChange={(e) => { void pick(e.target.files?.[0]); }}
        />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1 sm:col-span-2">
          <span className="text-base font-medium text-foreground">Title <span className="font-normal text-muted-foreground">(optional)</span></span>
          <Input value={title} maxLength={120} disabled={busy} placeholder="e.g. Annual check-up" onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="space-y-1 sm:col-span-2">
          <span className="text-base font-medium text-foreground">Record type</span>
          <select value={recordType} disabled={busy} onChange={(e) => setRecordType(e.target.value as RecordType)}
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-base text-foreground">
            {RECORD_TYPES.map((t) => <option key={t} value={t}>{RECORD_TYPE_OPTION[t]}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-base font-medium text-foreground">Report date <span className="font-normal text-muted-foreground">(optional)</span></span>
          <Input type="date" value={reportDate} disabled={busy} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setReportDate(e.target.value)} />
        </label>
      </div>

      {checking && <p role="status" className="flex items-center gap-2 text-base text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden /> Checking your file…</p>}

      {duplicate && (
        <div role="status" className="space-y-3 rounded-2xl border border-border bg-accent p-4 text-accent-foreground">
          <p className="font-medium">You've uploaded this file before ({duplicate.label}).</p>
          <p className="text-base">You can open the results from that upload instead of reading it again.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button asChild><Link to="/reports/$reportId" params={{ reportId: duplicate.id }}>Use previous results</Link></Button>
            <Button variant="outline" onClick={() => setDuplicate(null)}>Analyse again</Button>
          </div>
        </div>
      )}

      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-base text-destructive">{error}</p>}

      <Button className="w-full" disabled={!file || busy || checking || !!duplicate} onClick={handleUpload}>
        {busy ? <><Loader2 className="size-4 animate-spin" /> {analysing ? "Analysing…" : "Uploading…"}</> : "Upload report"}
      </Button>
    </div>
  );
}

/** Shown after every upload, full-screen: read the report on its own, or add symptoms so both are analysed together. */
function NextStep({ id, isLab, onAnother }: { id: string; isLab: boolean; onAnother: () => void }) {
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
