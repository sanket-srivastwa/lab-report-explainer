import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { findDoctorsSchema, type FindDoctorsResult } from "@/lib/doctors";

/** Signed-in users only, so the Google bill can't be run up by anyone on the internet. */
export const findDoctors = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => findDoctorsSchema.parse(d))
  .handler(async ({ data, context }): Promise<FindDoctorsResult> => {
    { const { takeQuota } = await import("@/lib/usage.server"); const q = await takeQuota(context.userId, "doctors"); if (!q.ok) return { ok: false, error: q.error }; }
    const { searchDoctors } = await import("@/lib/doctors.server");
    try {
      return await searchDoctors(data);
    } catch (e) {
      // Say why in the server log (keys removed), and give the browser a plain message instead of a crash.
      const scrub = (t: string) => ["GEOAPIFY_API_KEY", "GOOGLE_MAPS_API_KEY"].reduce((x, k) => { const v = process.env[k]?.trim(); return v ? x.split(v).join("[key]") : x; }, t);
      console.error("[doctors] search crashed", scrub(e instanceof Error ? `${e.name}: ${e.message}\n${e.stack ?? ""}` : String(e)).slice(0, 1500));
      return { ok: false, error: "The doctor search didn't work. Please try again later." };
    }
  });
