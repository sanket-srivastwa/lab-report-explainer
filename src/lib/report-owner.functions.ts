import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { displayName } from "@/lib/profile";
import { profilePayload, readProfile } from "@/lib/patient-profile";
import { checkSamePerson, mismatchText, nameTokens, readReportNames, REPORT_NAMES_KEY, type Holder } from "@/lib/same-person";

export const OWNER_CHECK_MAX = 20;
export type NotMine = { id: string; label: string; is_lab: boolean; message: string; name: string | null };
export type OwnerCheckResult = { ok: true; checked: number; skipped: number; not_mine: NotMine[] } | { ok: false; error: string };

/**
 * Same-person check for reports uploaded before the guardrail existed: reads the patient details
 * off the user's most recent reports and lists the ones that look like someone else's.
 * Nothing is deleted here; the user decides per report.
 */
export const checkMyReports = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<OwnerCheckResult> => {
    const { supabase, userId } = context;
    const { data: reports, error } = await supabase.from("reports").select("id, file_path, title, lab_name, report_date, record_type")
      .eq("user_id", userId).is("member_id", null).eq("status", "done").not("file_path", "is", null).order("created_at", { ascending: false }).limit(OWNER_CHECK_MAX);
    if (error) return { ok: false, error: "We couldn't load your reports." };
    const { data: u } = await supabase.auth.getUser();
    const meta: Record<string, unknown> = u.user?.user_metadata ?? {};
    const account = displayName(meta) || null;
    const profile = profilePayload(readProfile(meta));
    const holder: Holder = { names: [account, ...readReportNames(meta)].filter((n): n is string => !!n), sex: profile?.sex === "male" ? "male" : profile?.sex === "female" ? "female" : null, age_years: profile?.age_years ?? null };
    const { takeQuota } = await import("@/lib/usage.server");
    const { detectRecordType } = await import("@/lib/detect-record.server");
    const not_mine: NotMine[] = [];
    let checked = 0, skipped = 0;
    for (const r of reports ?? []) {
      if (!r.file_path?.startsWith(`${userId}/`)) { skipped++; continue; }
      const q = await takeQuota(userId, "detect");
      if (!q.ok) { if (!checked) return { ok: false, error: q.error }; skipped += (reports?.length ?? 0) - checked - skipped; break; }
      try {
        const { data: file } = await supabase.storage.from("reports").download(r.file_path);
        if (!file) { skipped++; continue; }
        const { patient } = await detectRecordType(new Uint8Array(await file.arrayBuffer()));
        checked++;
        const label = r.title || r.lab_name || (r.report_date ? `Report of ${r.report_date}` : "A report");
        const m = checkSamePerson(patient ?? null, holder);
        if (m) not_mine.push({ id: r.id, label, is_lab: (r.record_type ?? "lab_report") === "lab_report", message: mismatchText(label, m, account), name: patient?.name?.trim() || null });
      } catch (e) {
        skipped++;
        console.error("[owner-check] report skipped", e instanceof Error ? e.message : String(e));
      }
    }
    return { ok: true, checked, skipped, not_mine };
  });

/** "It's mine": remember a name printed on the user's reports so later checks accept it. */
export const rememberMyName = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ name: z.string().min(1).max(120) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const { data: u } = await context.supabase.auth.getUser();
    const known = readReportNames(u.user?.user_metadata);
    const key = nameTokens(data.name).join(" ");
    if (!key) return { ok: false };
    if (known.some(k => nameTokens(k).join(" ") === key)) return { ok: true };
    const { error } = await context.supabase.auth.updateUser({ data: { [REPORT_NAMES_KEY]: [...known, data.name.trim()].slice(-10) } });
    return { ok: !error };
  });
