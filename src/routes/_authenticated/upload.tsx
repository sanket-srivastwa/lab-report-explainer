import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, FileUp, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { validatePdf } from "@/lib/upload-rules";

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
        .insert({ user_id: user.id, file_path: path, status: "uploaded" })
        .select("id")
        .single();
      if (insErr || !report) throw new Error("The report could not be saved. Please try again.");

      // The processing function may not exist yet; failures here are silent and the status stays 'uploaded'.
      try {
        const { error: fnErr } = await supabase.functions.invoke("process-report", {
          body: { report_id: report.id, file_path: path },
        });
        if (!fnErr) {
          await supabase.from("reports").update({ status: "processing" }).eq("id", report.id);
        }
      } catch {
        // ignore
      }

      await queryClient.invalidateQueries({ queryKey: ["reports"] });
      navigate({ to: "/reports" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Link to="/reports" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to reports
      </Link>
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Upload a lab report</h1>
        <p className="text-sm text-muted-foreground">PDF only, up to 10 MB. Your file is stored privately.</p>
      </div>

      <label className="flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed border-border bg-card p-10 text-center transition-colors hover:border-primary">
        <FileUp className="size-10 text-primary" aria-hidden />
        <span className="font-medium text-foreground">{file ? file.name : "Choose a PDF file"}</span>
        {file && <span className="text-sm text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</span>}
        <input
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          aria-label="Lab report PDF"
          disabled={busy}
          onChange={(e) => pick(e.target.files?.[0])}
        />
      </label>

      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      <Button className="w-full" disabled={!file || busy} onClick={handleUpload}>
        {busy ? <><Loader2 className="size-4 animate-spin" /> Uploading…</> : "Upload report"}
      </Button>
    </div>
  );
}
