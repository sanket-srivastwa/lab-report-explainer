import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { healthPicturePayload, sanitizeHealthPicture, type HealthPicture } from "@/lib/health-picture";

export type GenerateHealthPictureResult = { ok: true; picture: HealthPicture } | { ok: false; error: string };

/**
 * Reads every finished lab result and analysed non-lab record for the signed-in user, links
 * them in code, and asks the AI to rank likely causes. Nothing is saved yet: the
 * health_pictures table still has to be added through Lovable.
 */
export const generateHealthPicture = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { member_id?: string | null } | undefined) => z.object({ member_id: z.string().uuid().nullable().optional() }).parse(d ?? {}))
  .handler(async ({ data: input, context }): Promise<GenerateHealthPictureResult> => {
    const { supabase, userId } = context;
    const member = input.member_id ?? null;
    if (member) { const { loadPerson } = await import("@/lib/family.server"); if (!await loadPerson(supabase, userId, member)) return { ok: false, error: "We couldn't find that family member." }; }
    const { loadHealthData, loadProfile } = await import("@/lib/health-data.server");
    const { generateHealthPictureJson } = await import("@/lib/health-picture.server");
    let data;
    try { data = await loadHealthData(supabase, userId, member); }
    catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Could not load your reports." }; }
    if (!data.rows.length && !data.events.length) return { ok: false, error: "Upload a report to build your health picture." };
    { const { takeQuota } = await import("@/lib/usage.server"); const q = await takeQuota(userId, "insights"); if (!q.ok) return { ok: false, error: q.error }; }
    const { payload, clusters, urgent, reportCount } = healthPicturePayload(data.rows, data.events);
    try {
      const patient = await loadProfile(supabase, userId, member).catch(() => null);
      const raw = await generateHealthPictureJson({ patient, ...payload });
      const specialists = clusters.map(c => ({ cluster_id: c.id, title: c.title, specialist: c.specialist }));
      return { ok: true, picture: sanitizeHealthPicture(raw, clusters, { urgent, specialists, generated_at: new Date().toISOString(), report_count: reportCount }) };
    } catch (e) {
      console.error("Health picture generation failed", e instanceof Error ? e.message : String(e));
      return { ok: false, error: "We couldn't connect your results right now. Please try again." };
    }
  });
