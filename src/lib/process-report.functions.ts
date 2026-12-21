import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";

export type ProcessReportResult = { ok: true; message: string } | { ok: false; status: number; error: string };

const asObject = (j: Json | null | undefined): Record<string, Json | undefined> => (j && typeof j === "object" && !Array.isArray(j) ? j : {});

export const processReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ report_id: z.string().uuid(), file_path: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }): Promise<ProcessReportResult> => {
    const { supabase, userId } = context;
    const { data: report, error: readError } = await supabase.from("reports")
      .select("id, user_id, member_id, file_path, report_date, status, record_type").eq("id", data.report_id).maybeSingle();
    if (readError || !report || report.user_id !== userId || report.file_path !== data.file_path || !data.file_path.startsWith(`${userId}/`)) {
      return { ok: false, status: 403, error: "You do not have access to this report." };
    }
    if (report.record_type !== "lab_report") return { ok: false, status: 400, error: "Only lab reports can be analysed." };
    { const { takeQuota } = await import("@/lib/usage.server"); const q = await takeQuota(userId, "read"); if (!q.ok) return { ok: false, status: 429, error: q.error }; }
    if (report.status === "done" || report.status === "processing") return { ok: true, message: "This report is already analysed or being processed." };
    const { data: claimed, error: claimError } = await supabase.from("reports").update({ status: "processing", summary: { progress: "reading", started_at: new Date().toISOString() } })
      .eq("id", report.id).in("status", ["uploaded", "failed"]).select("id").maybeSingle();
    if (claimError || !claimed) return { ok: false, status: 409, error: "This report could not be started. Refresh and try again." };
    const { stageTimer, extractReport, explainBatch, loadKnowledge, saveKnowledge } = await import("@/lib/report-pipeline.server");
    const timer = stageTimer(report.id);
    let failure = "We couldn't analyse this PDF. Check that it contains readable lab results, then try again.";
    let inserted: import("@/lib/report-pipeline.server").ExplainRow[] = [];
    let summary: Record<string, Json> = {};
    try {
      const { AiError, aiErrorMessage } = await import("@/lib/ai.server");
      const { classifyResult, compareResult } = await import("@/lib/report-analysis");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const bytes = await timer.time("file_download", async () => {
        const { data: file, error: downloadError } = await supabase.storage.from("reports").download(data.file_path);
        if (downloadError || !file) throw new Error("Private file download failed");
        if (file.size > 10 * 1024 * 1024) throw new Error("PDF exceeds upload limit");
        return new Uint8Array(await file.arrayBuffer());
      });
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Error("Invalid PDF");
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
      const { data: aliases, error: aliasError } = await supabaseAdmin.from("test_aliases").select("alias, test_key, canonical_name").order("alias").limit(1000);
      if (aliasError) throw aliasError;
      let extracted;
      try {
        extracted = await extractReport(bytes, aliases ?? [], timer);
      } catch (error) {
        if (error instanceof AiError) {
          console.error("Report AI request failed", { code: error.code, status: error.status, message: error.message });
          failure = aiErrorMessage(error);
        }
        throw error;
      }
      await supabase.from("reports").update({ summary: { progress: "checking" } }).eq("id", report.id);
      // Dates in the future, before 1950 or before the patient's birth are dropped (they'd misorder trends).
      const { safeReportDate } = await import("@/lib/report-date");
      const { birthDate } = await import("@/lib/health-data.server");
      const dob = await birthDate(supabase, userId, report.member_id);
      const date = safeReportDate(report.report_date, { dob }) ?? safeReportDate(extracted.report_date, { dob });
      const previous: import("@/lib/report-analysis").PreviousResult[] = [];
      if (date) await timer.time("history_read", async () => {
        for (let offset = 0; ; offset += 100) {
          const { data: earlier, error } = await supabase.from("reports")
            .select("id, report_date, results(test_key, value_numeric, value_raw, unit)")
            .eq("user_id", userId).eq("status", "done").eq("record_type", "lab_report")
            .not("file_path", "is", null).lt("report_date", date).order("report_date", { ascending: false }).order("id").range(offset, offset + 99);
          if (error) throw error;
          for (const old of earlier ?? []) if (old.report_date) for (const row of old.results) previous.push({ ...row, date: old.report_date });
          if (!earlier || earlier.length < 100) break;
        }
      });
      const flagged = await timer.time("flagging", () => extracted.results.map(({ critical_flag, ...row }) => ({ ...row, report_id: report.id, status: classifyResult({ ...row, critical_flag }), critical_flag })));
      const rows = await timer.time("trend_calculation", () => flagged.map(({ critical_flag, ...row }) => ({ ...row, trend: compareResult({ ...row, critical_flag }, date, previous) })));
      const compared = rows.filter(r => r.trend.direction !== "not_comparable").length;
      const points = rows.filter(r => r.trend.direction !== "not_comparable").map(r => `${r.test_name}: ${r.trend.direction === "closer_to_range" ? "Closer to range" : r.trend.direction === "further_from_range" ? "Further from range" : "About the same"}. Previously ${r.trend.previous_value} ${r.unit ?? ""} on ${r.trend.previous_date}.`);
      summary = { text: compared ? `${compared} test results compared with earlier reports using this report's lab reference ranges.` : date ? "Results are compared with this report's lab reference ranges. No earlier comparable results are available." : "Results are compared with this report's lab reference ranges. A report date is needed for comparisons over time.", points, file_hash: hash, pages: extracted.pageCount, pages_sent: extracted.sentPages, unread_pages: extracted.failedPages };
      inserted = await timer.time("database_writes", async () => {
        const { error: clearError } = await supabase.from("results").delete().eq("report_id", report.id);
        if (clearError) throw clearError;
        const unread = (key: string) => key.startsWith("unread_page_");
        const { data: saved, error: insertError } = await supabase.from("results")
          .insert(rows.map(r => unread(r.test_key) ? { ...r, explanation: { meaning: "This page could not be read automatically. Please check it in your PDF." } } : r))
          .select("id, test_key, test_name, value_raw, unit, ref_low, ref_high, status");
        if (insertError) throw insertError;
        const { error: updateError } = await supabase.from("reports").update({ status: "done", lab_name: extracted.lab_name, report_date: date, summary: { ...summary, progress: "explaining", explanations: "pending", explanations_started_at: new Date().toISOString(), timings: timer.timings, ai_calls: timer.aiCalls } }).eq("id", report.id);
        if (updateError) throw updateError;
        return (saved ?? []).filter(r => !(r.test_key && unread(r.test_key)));
      });
    } catch {
      await supabase.from("reports").update({ status: "failed", summary: { processing_error: failure } }).eq("id", report.id);
      return { ok: false, status: 502, error: failure };
    }

    // Results are visible now; explanations fill in batch by batch.
    let explanations: "done" | "failed" = "done";
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { mapLimit, MAX_PARALLEL_CHUNKS } = await import("@/lib/report-pipeline");
      const known = await loadKnowledge(supabaseAdmin, [...new Set(inserted.map(r => r.test_key).filter((k): k is string => !!k))]);
      const batches: (typeof inserted)[] = [];
      for (let i = 0; i < inserted.length; i += 6) batches.push(inserted.slice(i, i + 6));
      await timer.time("ai_explanations", () => mapLimit(batches, MAX_PARALLEL_CHUNKS, async batch => {
        try {
          const { explanations: out, learned } = await explainBatch(batch, known, timer);
          for (const [k, v] of learned) known.set(k, v);
          await saveKnowledge(supabaseAdmin, learned);
          await timer.time("database_writes", () => Promise.all([...out].map(([id, explanation]) => supabase.from("results").update({ explanation }).eq("id", id).is("explanation", null))));
        } catch (error) {
          explanations = "failed";
          console.error("Explanation batch failed", error instanceof Error ? error.message : String(error));
        }
      }));
    } catch { explanations = "failed"; }
    await supabase.from("reports").update({ summary: { ...summary, explanations, timings: timer.timings, ai_calls: timer.aiCalls } }).eq("id", report.id);
    // A new report makes earlier insights' comparison text out of date.
    const { data: older } = await supabase.from("reports").select("id, insights").eq("user_id", userId).neq("id", report.id).not("insights", "is", null);
    await Promise.all((older ?? []).map(o => supabase.from("reports").update({ insights: { ...asObject(o.insights), stale: true } }).eq("id", o.id)));
    console.log("[report-timing]", JSON.stringify({ report: report.id, total: timer.timings, ai_calls: timer.aiCalls }));
    return { ok: true, message: "Report analysed." };
  });

/** Generates one row's explanation when it is expanded and still missing. */
export const explainResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ result_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase.from("results")
      .select("id, test_key, test_name, value_raw, unit, ref_low, ref_high, status, explanation").eq("id", data.result_id).maybeSingle();
    if (error || !row) return { ok: false };
    if (Object.keys(asObject(row.explanation)).length) return { ok: true };
    { const { takeQuota } = await import("@/lib/usage.server"); if (!(await takeQuota(userId, "explain")).ok) return { ok: false }; }
    try {
      const { stageTimer, explainBatch, loadKnowledge, saveKnowledge } = await import("@/lib/report-pipeline.server");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const known = await loadKnowledge(supabaseAdmin, row.test_key ? [row.test_key] : []);
      const { explanations, learned } = await explainBatch([row], known, stageTimer(`result:${row.id}`));
      await saveKnowledge(supabaseAdmin, learned);
      const explanation = explanations.get(row.id);
      if (!explanation) return { ok: false };
      await supabase.from("results").update({ explanation }).eq("id", row.id).is("explanation", null);
      return { ok: true };
    } catch (error) {
      console.error("On-demand explanation failed", error instanceof Error ? error.message : String(error));
      return { ok: false };
    }
  });
