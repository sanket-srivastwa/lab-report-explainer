import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeInsights } from "@/lib/insights";
import { generateInsightsJson } from "@/lib/insights.server";
import { usableRows } from "@/lib/value-safety";

export type GenerateInsightsResult = { ok: true } | { ok: false; error: string };

export const generateInsights = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ report_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<GenerateInsightsResult> => {
    const { supabase, userId } = context;
    const { data: report } = await supabase.from("reports").select("id, user_id, status, report_date, created_at").eq("id", data.report_id).maybeSingle();
    if (!report || report.user_id !== userId) return { ok: false, error: "You do not have access to this report." };
    if (report.status !== "done") return { ok: false, error: "Insights are available once the report has been analysed." };
    const cols = "test_key, test_name, value_raw, value_numeric, unit, ref_low, ref_high, status, trend";
    const { data: results, error } = await supabase.from("results").select(cols).eq("report_id", report.id);
    if (error || !results?.length) return { ok: false, error: "There are no results to look at yet." };
    // Misread values (impossible for that unit) are left out of the AI's view.
    const usable = usableRows(results);
    { const { takeQuota } = await import("@/lib/usage.server"); const q = await takeQuota(userId, "insights"); if (!q.ok) return { ok: false, error: q.error }; }
    let previous: { date: string | null; results: unknown[] } | null = null;
    const when = report.report_date ?? report.created_at?.slice(0, 10);
    if (when) {
      const { data: prev } = await supabase.from("reports").select("id, report_date")
        .eq("user_id", userId).eq("status", "done").eq("record_type", "lab_report").neq("id", report.id)
        .lt("report_date", when).order("report_date", { ascending: false }).limit(1).maybeSingle();
      if (prev) {
        const { data: pr } = await supabase.from("results").select(cols).eq("report_id", prev.id);
        previous = { date: prev.report_date, results: usableRows(pr ?? []).map(({ trend: _t, ...r }) => r) };
      }
    }
    try {
      const raw = await generateInsightsJson({ report_date: report.report_date, results: usable, previous_report: previous });
      const insights = sanitizeInsights(raw);
      const { error: saveError } = await supabase.from("reports").update({ insights, insights_generated_at: new Date().toISOString() }).eq("id", report.id);
      if (saveError) throw saveError;
      return { ok: true };
    } catch (e) {
      console.error("Insights generation failed", e instanceof Error ? e.message : String(e));
      return { ok: false, error: "We couldn't prepare insights right now. Please try again." };
    }
  });
