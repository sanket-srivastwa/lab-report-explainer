import { CONSENT_REQUIRED_MESSAGE, hasAiConsent } from "@/lib/ai-consent";
import { DAILY_LIMITS, LIMIT_MESSAGE, readUsage, takeOne, usageDay, type UsageBucket } from "@/lib/usage";

/**
 * Counts one use of `bucket` for this user, or refuses when today's limit is reached or the user
 * hasn't agreed to the AI notice yet.
 * The user id always comes from the verified session (auth middleware), never from the browser.
 * If the counter itself can't be reached, the request is allowed (logged), so a Supabase hiccup
 * doesn't block people.
 */
/** consent: false for doctors, whose AI use is on records patients already agreed to have read by AI. */
export async function takeQuota(userId: string, bucket: UsageBucket, { consent = true }: { consent?: boolean } = {}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (error || !data.user) throw new Error(error?.message ?? "user not found");
    // No AI work until the user has agreed to how reports are read.
    if (consent && !hasAiConsent(data.user.user_metadata)) return { ok: false, error: CONSENT_REQUIRED_MESSAGE };
    const meta = (data.user.app_metadata ?? {}) as Record<string, unknown>;
    const next = takeOne(readUsage(meta, usageDay()), bucket);
    if (!next) {
      console.info("[usage] daily limit reached", { bucket, limit: DAILY_LIMITS[bucket] });
      return { ok: false, error: `${LIMIT_MESSAGE[bucket]} To keep the service fair for everyone, please try again tomorrow.` };
    }
    const { error: saveError } = await supabaseAdmin.auth.admin.updateUserById(userId, { app_metadata: { ...meta, usage: next } });
    if (saveError) throw new Error(saveError.message);
  } catch (e) {
    console.error("[usage] counter unavailable, allowing", { bucket, reason: e instanceof Error ? e.message : String(e) });
  }
  return { ok: true };
}
