import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { healthPicturePayload, sanitizeHealthPicture, type HealthPicture } from "@/lib/health-picture";
import { generateHealthPictureJson } from "@/lib/health-picture.server";
import type { TrendRow } from "@/lib/trends-presentation";

export type GenerateHealthPictureResult = { ok: true; picture: HealthPicture } | { ok: false; error: string };

/**
 * Reads every finished lab result for the signed-in user (RLS limits rows to their own),
 * links them in code, and asks the AI to rank likely causes. Nothing is saved yet: the
 * health_pictures table still has to be added through Lovable.
 */
export const generateHealthPicture = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GenerateHealthPictureResult> => {
    const { supabase, userId } = context;
    const rows: TrendRow[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from("results")
        .select("id, report_id, test_key, test_name, value_numeric, value_raw, unit, ref_low, ref_high, status, trend, reports!inner(report_date, created_at, user_id, status)")
        .eq("reports.user_id", userId).eq("reports.status", "done")
        .order("id").range(offset, offset + 999);
      if (error) return { ok: false, error: "Could not load your results." };
      rows.push(...data.map(({ reports, ...r }) => ({ ...r, reports: { report_date: reports.report_date, created_at: reports.created_at } })));
      if (data.length < 1000) break;
    }
    if (!rows.length) return { ok: false, error: "Upload a lab report to build your health picture." };
    const { payload, clusters, urgent, reportCount } = healthPicturePayload(rows);
    try {
      const raw = await generateHealthPictureJson(payload);
      const specialists = clusters.map(c => ({ cluster_id: c.id, title: c.title, specialist: c.specialist }));
      return { ok: true, picture: sanitizeHealthPicture(raw, clusters, { urgent, specialists, generated_at: new Date().toISOString(), report_count: reportCount }) };
    } catch (e) {
      console.error("Health picture generation failed", e instanceof Error ? e.message : String(e));
      return { ok: false, error: "We couldn't connect your results right now. Please try again." };
    }
  });
