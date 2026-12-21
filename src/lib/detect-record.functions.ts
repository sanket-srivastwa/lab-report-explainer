import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CONFIDENT, type Detection } from "@/lib/detect-record";
import { RECORD_TYPES } from "@/lib/records";
import { fromPersonKey, MAX_FAMILY_MEMBERS, peopleOf, personKey } from "@/lib/family";
import { checkSamePerson, matchPerson, mismatchText, nameTokens, readReportNames, REPORT_NAMES_KEY, type Mismatch, type PersonMatch, type ReportPatient } from "@/lib/same-person";

export type DetectResult =
  | { ok: true; detection: Omit<Detection, "patient">; confident: boolean; moved?: Moved }
  | { ok: false; error: string; limited?: true }
  /** The report is about nobody on the account: it has been deleted (row and file). */
  | { ok: false; error: string; mismatch: Mismatch; discarded: true };

/** The report was filed under another person on the account (member null = the account holder). */
export type Moved = { member_id: string | null; name: string };

/**
 * Guardrail: every report must belong to someone on the account. It is compared with everyone
 * (the holder and their family members). If it is clearly another family member's, it is moved
 * to them; if it fits nobody, it is removed before it is read, so it can't mix into anyone's
 * trends, insights or symptom check. Names on kept reports are remembered for later uploads.
 */
export async function samePersonGuard(
  supabase: SupabaseClient<Database>, userId: string,
  report: { id: string; file_path: string; member_id: string | null },
  patient: ReportPatient | null | undefined, label: string, mine = false,
): Promise<{ blocked: DetectResult } | { moved?: Moved } | null> {
  if (!patient) return null;
  const { loadFamily, loadPerson, rememberMemberName } = await import("@/lib/family.server");
  const me = await loadPerson(supabase, userId, null);
  const family = await loadFamily(supabase, userId);
  const people = peopleOf({ names: me?.names ?? [], profile: me?.profile ?? null }, family);
  const chosenKey = personKey(report.member_id);
  const nameOf = (key: string) => key === "me" ? (me?.name ?? "you") : family.find(m => m.id === key)?.name ?? "this person";
  const match: PersonMatch = mine ? { kind: "chosen", personId: chosenKey } : matchPerson(patient, people, chosenKey);

  if (match.kind === "none") {
    const chosen = people.find(x => x.id === chosenKey);
    const mismatch: Mismatch = (chosen && checkSamePerson(patient, chosen)) || { reason: "name", on_report: patient.name?.trim() || "someone else" };
    await supabase.from("reports").delete().eq("id", report.id);
    const { error } = await supabase.storage.from("reports").remove([report.file_path]);
    if (error) console.error("[detect] removing someone else's file failed", error.message);
    console.info("[detect] report discarded: nobody on the account", { reason: mismatch.reason });
    const text = mismatchText(label, mismatch, nameOf(chosenKey)) + (family.length < MAX_FAMILY_MEMBERS ? " If it belongs to a family member, add them under Family and upload it for them." : "");
    return { blocked: { ok: false, discarded: true, mismatch, error: text } };
  }

  // "ask": it fits several people equally; keep the user's choice and don't learn the name from it.
  const target = match.kind === "other" ? match.personId : chosenKey;
  let moved: Moved | undefined;
  if (match.kind === "other") {
    const member_id = fromPersonKey(target);
    await supabase.from("reports").update({ member_id }).eq("id", report.id).eq("user_id", userId);
    moved = { member_id, name: nameOf(target) };
    console.info("[detect] report moved to another family member");
  }
  const name = patient.name?.trim();
  if (match.kind !== "ask" && name && nameTokens(name).length) {
    const key = (n: string) => nameTokens(n).join(" ");
    if (target === "me") {
      const { data } = await supabase.auth.getUser();
      const known = readReportNames(data.user?.user_metadata);
      if (!known.some(k => key(k) === key(name))) await supabase.auth.updateUser({ data: { [REPORT_NAMES_KEY]: [...known, name].slice(-10) } }).catch(() => undefined);
    } else {
      await rememberMemberName(supabase, userId, target, name, key).catch(() => undefined);
    }
  }
  return moved ? { moved } : null;
}

/** Reads the user's own just-uploaded file, decides its record type and saves it on the report row. */
export const detectRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ report_id: z.string().uuid(), label: z.string().max(200).optional(), mine: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }): Promise<DetectResult> => {
    const { supabase, userId } = context;
    const { data: report } = await supabase.from("reports").select("id, user_id, member_id, file_path, status").eq("id", data.report_id).maybeSingle();
    if (!report || report.user_id !== userId || !report.file_path?.startsWith(`${userId}/`)) return { ok: false, error: "You do not have access to this report." };
    { const { takeQuota } = await import("@/lib/usage.server"); const q = await takeQuota(userId, "detect"); if (!q.ok) return { ok: false, error: q.error, limited: true }; }
    try {
      const { data: file, error } = await supabase.storage.from("reports").download(report.file_path);
      if (error || !file) throw new Error("download failed");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Error("not a PDF");
      const { detectRecordType } = await import("@/lib/detect-record.server");
      const { by, patient, ...detection } = await detectRecordType(bytes);
      const guard = await samePersonGuard(supabase, userId, { id: report.id, file_path: report.file_path, member_id: report.member_id }, patient, data.label ?? "This report", data.mine === true);
      if (guard && "blocked" in guard) return guard.blocked;
      const confident = by === "ai" && detection.confidence >= CONFIDENT;
      if (confident) await supabase.from("reports").update({ record_type: detection.type }).eq("id", report.id).eq("status", "uploaded");
      return { ok: true, detection, confident, ...(guard?.moved ? { moved: guard.moved } : {}) };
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
