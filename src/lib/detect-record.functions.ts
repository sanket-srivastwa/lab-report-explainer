import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CONFIDENT, type Detection } from "@/lib/detect-record";
import { RECORD_TYPES } from "@/lib/records";
import { displayName } from "@/lib/profile";
import { profilePayload, readProfile } from "@/lib/patient-profile";
import { checkSamePerson, mismatchText, nameTokens, readReportNames, REPORT_NAMES_KEY, type Mismatch, type ReportPatient } from "@/lib/same-person";

export type DetectResult =
  | { ok: true; detection: Omit<Detection, "patient">; confident: boolean }
  | { ok: false; error: string; limited?: true }
  /** The report is someone else's: it has been deleted (row and file). */
  | { ok: false; error: string; mismatch: Mismatch; discarded: true };

/**
 * Guardrail: a report about someone else is removed straight away, before it is read, so it
 * can't mix into this user's trends, insights or symptom check. Names on kept reports are
 * remembered (auth metadata) so later uploads are compared with them too.
 */
export async function samePersonGuard(supabase: SupabaseClient<Database>, report: { id: string; file_path: string }, patient: ReportPatient | null | undefined, label: string, mine = false): Promise<DetectResult | null> {
  if (!patient) return null;
  const { data } = await supabase.auth.getUser();
  const meta: Record<string, unknown> = data.user?.user_metadata ?? {};
  const account = displayName(meta) || null;
  const known = readReportNames(meta);
  const profile = profilePayload(readProfile(meta));
  // "It's mine": the user confirmed this report is theirs after a removal; trust them and learn the name.
  const mismatch = mine ? null : checkSamePerson(patient, { names: [account, ...known].filter((n): n is string => !!n), sex: profile?.sex === "male" || profile?.sex === "female" ? profile.sex : null, age_years: profile?.age_years ?? null });
  if (mismatch) {
    await supabase.from("reports").delete().eq("id", report.id);
    const { error } = await supabase.storage.from("reports").remove([report.file_path]);
    if (error) console.error("[detect] removing someone else's file failed", error.message);
    console.info("[detect] report discarded: not the account holder", { reason: mismatch.reason });
    return { ok: false, discarded: true, mismatch, error: mismatchText(label, mismatch, account) };
  }
  const name = patient.name?.trim();
  if (name && nameTokens(name).length && !known.some(k => nameTokens(k).join(" ") === nameTokens(name).join(" "))) {
    await supabase.auth.updateUser({ data: { [REPORT_NAMES_KEY]: [...known, name].slice(-10) } }).catch(() => undefined);
  }
  return null;
}

/** Reads the user's own just-uploaded file, decides its record type and saves it on the report row. */
export const detectRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ report_id: z.string().uuid(), label: z.string().max(200).optional(), mine: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }): Promise<DetectResult> => {
    const { supabase, userId } = context;
    const { data: report } = await supabase.from("reports").select("id, user_id, file_path, status").eq("id", data.report_id).maybeSingle();
    if (!report || report.user_id !== userId || !report.file_path?.startsWith(`${userId}/`)) return { ok: false, error: "You do not have access to this report." };
    { const { takeQuota } = await import("@/lib/usage.server"); const q = await takeQuota(userId, "detect"); if (!q.ok) return { ok: false, error: q.error, limited: true }; }
    try {
      const { data: file, error } = await supabase.storage.from("reports").download(report.file_path);
      if (error || !file) throw new Error("download failed");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Error("not a PDF");
      const { detectRecordType } = await import("@/lib/detect-record.server");
      const { by, patient, ...detection } = await detectRecordType(bytes);
      const blocked = await samePersonGuard(supabase, { id: report.id, file_path: report.file_path }, patient, data.label ?? "This report", data.mine === true);
      if (blocked) return blocked;
      const confident = by === "ai" && detection.confidence >= CONFIDENT;
      if (confident) await supabase.from("reports").update({ record_type: detection.type }).eq("id", report.id).eq("status", "uploaded");
      return { ok: true, detection, confident };
    } catch (e) {
      console.error("[detect] failed", e instanceof Error ? e.message : String(e));
      return { ok: false, error: "We couldn't tell what kind of report this is." };
    }
  });

/** Saves a type the user picked themselves (when detection wasn't sure). */
export const setRecordType = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ report_id: z.string().uuid(), type: z.enum(RECORD_TYPES) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const { error } = await context.supabase.from("reports").update({ record_type: data.type }).eq("id", data.report_id).eq("user_id", context.userId).eq("status", "uploaded");
    return { ok: !error };
  });
