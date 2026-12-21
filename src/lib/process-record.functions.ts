import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";

export type ProcessRecordResult = { ok: true } | { ok: false; error: string };

/**
 * Reads a prescription, imaging, endoscopy, biopsy or other non-lab PDF and saves what it says
 * to reports.summary.record. Lab reports keep using processReport.
 */
export const processRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ report_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ProcessRecordResult> => {
    const { supabase, userId } = context;
    const { data: report, error: readError } = await supabase.from("reports")
      .select("id, user_id, member_id, file_path, report_date, lab_name, status, record_type").eq("id", data.report_id).maybeSingle();
    if (readError || !report || report.user_id !== userId || !report.file_path?.startsWith(`${userId}/`)) return { ok: false, error: "You do not have access to this record." };
    if ((report.record_type ?? "lab_report") === "lab_report") return { ok: false, error: "Lab reports are analysed from the report page." };
    { const { takeQuota } = await import("@/lib/usage.server"); const q = await takeQuota(userId, "read"); if (!q.ok) return { ok: false, error: q.error }; }
    if (report.status === "processing") return { ok: true };
    const { data: claimed, error: claimError } = await supabase.from("reports").update({ status: "processing", summary: { progress: "reading", started_at: new Date().toISOString() } })
      .eq("id", report.id).or("status.is.null,status.in.(uploaded,failed,done)").select("id").maybeSingle();
    if (claimError || !claimed) return { ok: false, error: "This record could not be started. Refresh and try again." };

    let failure = "We couldn't read this record. Check that the PDF is readable, then try again.";
    try {
      const { AiError, aiErrorMessage } = await import("@/lib/ai.server");
      const { stageTimer } = await import("@/lib/report-pipeline.server");
      const { extractRecord } = await import("@/lib/record-pipeline.server");
      const timer = stageTimer(report.id);
      const { data: file, error: downloadError } = await supabase.storage.from("reports").download(report.file_path);
      if (downloadError || !file) throw new Error("Private file download failed");
      if (file.size > 10 * 1024 * 1024) throw new Error("PDF exceeds upload limit");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Error("Invalid PDF");
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
      let record;
      try { record = await extractRecord(bytes, timer); }
      catch (error) { if (error instanceof AiError) failure = aiErrorMessage(error); throw error; }
      const { pageCount, ...stored } = record;
      const { safeReportDate } = await import("@/lib/report-date");
      const { birthDate } = await import("@/lib/health-data.server");
      const dob = await birthDate(supabase, userId, report.member_id);
      const summary: Record<string, Json> = { record: stored, file_hash: hash, pages: pageCount, timings: timer.timings, ai_calls: timer.aiCalls };
      const { error: saveError } = await supabase.from("reports").update({
        status: "done", summary,
        report_date: safeReportDate(report.report_date, { dob }) ?? safeReportDate(stored.record_date, { dob }),
        lab_name: report.lab_name ?? stored.facility,
      }).eq("id", report.id);
      if (saveError) throw saveError;
      return { ok: true };
    } catch (error) {
      console.error("Record reading failed", error instanceof Error ? error.message : String(error));
      await supabase.from("reports").update({ status: "failed", summary: { processing_error: failure } }).eq("id", report.id);
      return { ok: false, error: failure };
    }
  });
