import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const DELETE_CONFIRM_WORD = "DELETE";

/** Deletes the signed-in user's own account only; the id comes from their session, never from the browser. */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ confirm: z.literal(DELETE_CONFIRM_WORD) }).parse(d))
  .handler(async ({ context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { deleteAccountData } = await import("@/lib/account.server");
    try {
      const r = await deleteAccountData(supabaseAdmin as never, context.userId);
      if (r.ok) return r;
      console.error("[account] delete failed", { step: r.step });
    } catch (e) {
      console.error("[account] delete crashed", e instanceof Error ? e.message : String(e));
    }
    return { ok: false, error: "We couldn't delete your account. Please try again, and contact us if it keeps failing." };
  });
