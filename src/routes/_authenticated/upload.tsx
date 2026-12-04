import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { processReport } from "@/lib/process-report.functions";
import { useState } from "react";
import { ArrowLeft, FileUp, Loader2, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { validatePdf } from "@/lib/upload-rules";
import { Input } from "@/components/ui/input";
import { RECORD_TYPES, RECORD_TYPE_LABEL, type RecordType } from "@/lib/records";

export const Route = createFileRoute("/_authenticated/upload")({
  head: () => ({
    meta: [
      { title: "Upload report · AI Lab Report Explainer" },
      { name: "description", content: "Upload a lab report PDF to get it explained." },
      { property: "og:title", content: "Upload report · AI Lab Report Explainer" },
      { property: "og:description", content: "Upload a lab report PDF to get it explained." },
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
  const [busy, setBusy] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [title, setTitle] = useState("");
  const [recordType, setRecordType] = useState<RecordType>("lab_report");
  const [reportDate, setReportDate] = useState("");
  const process = useServerFn(processReport);

  function pick(f: File | undefined) {
    setError(null);
    if (!f) return setFile(null);
    const problem = validatePdf(f);
    if (problem) { setFile(null); setError(problem); return; }
    setFile(f);
  }

  async function handleUpload() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const path = `${user.id}/${crypto.randomUUID()}.pdf`;
      const { error: upErr } = await supabase.storage.from("reports").upload(path, file, { contentType: "application/pdf" });
      if (upErr) throw new Error("The file could not be uploaded. Please try again.");

      const { data: report, error: insErr } = await supabase
        .from("reports")
        .insert({ user_id: user.id, file_path: path, status: "uploaded", record_type: recordType, title: title.trim() || null, report_date: reportDate || null })
        .select("id")
        .single();
      if (insErr || !report) throw new Error("The report could not be saved. Please try again.");

      // Analysis is performed directly; the saved report retains any failure details.
      if (recordType === "lab_report") {
        setAnalysing(true);
        try {
          await process({ data: { report_id: report.id, file_path: path } });
        } catch {
          // ignore
        }
      }

      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      await queryClient.invalidateQueries({ queryKey: ["records"] });
      await queryClient.invalidateQueries({ queryKey: ["report", report.id] });
      if (recordType === "lab_report") navigate({ to: "/reports/$reportId", params: { reportId: report.id } });
      else navigate({ to: "/records" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
      setAnalysing(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Link to="/my-reports" className="inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to reports
      </Link>
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Upload a lab report</h1>
        <p className="text-base text-muted-foreground">PDF only, up to 10 MB.</p>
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
          aria-label="Lab report PDF"
          disabled={busy}
          onChange={(e) => pick(e.target.files?.[0])}
        />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1 sm:col-span-2">
          <span className="text-base font-medium text-foreground">Title <span className="font-normal text-muted-foreground">(optional)</span></span>
          <Input value={title} maxLength={120} disabled={busy} placeholder="e.g. Annual check-up" onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="text-base font-medium text-foreground">Record type</span>
          <select value={recordType} disabled={busy} onChange={(e) => setRecordType(e.target.value as RecordType)}
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-base text-foreground">
            {RECORD_TYPES.map((t) => <option key={t} value={t}>{RECORD_TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-base font-medium text-foreground">Report date <span className="font-normal text-muted-foreground">(optional)</span></span>
          <Input type="date" value={reportDate} disabled={busy} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setReportDate(e.target.value)} />
        </label>
      </div>

      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-base text-destructive">{error}</p>}

      <Button className="w-full" disabled={!file || busy} onClick={handleUpload}>
        {busy ? <><Loader2 className="size-4 animate-spin" /> {analysing ? "Analysing…" : "Uploading…"}</> : "Upload report"}
      </Button>
    </div>
  );
}
