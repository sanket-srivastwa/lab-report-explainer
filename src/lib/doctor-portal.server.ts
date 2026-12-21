import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ext, type DoctorSharesRow } from "@/lib/db-ext";
import { shareState } from "@/lib/doctor";
import type { PatientDetail, ResultRow } from "@/lib/doctor-portal";

type Client = SupabaseClient<Database>;

/** The share, only if it is this doctor's and still active. Reads go through the doctor's own client (RLS). */
export async function activeShare(supabase: Client, doctorId: string, shareId: string): Promise<DoctorSharesRow | null> {
  const { data } = await ext(supabase).from("doctor_shares").select("*").eq("id", shareId).eq("doctor_user_id", doctorId).maybeSingle();
  return data && shareState(data) === "active" ? data : null;
}

export const personFilter = (memberId: string | null) => [memberId ? "eq" : "is", memberId] as const;

/** Profile of the shared person, read live: family member through RLS, account holder through auth (service role). */
async function liveProfile(supabase: Client, share: DoctorSharesRow) {
  const { profilePayload, readProfile } = await import("@/lib/patient-profile");
  if (share.member_id) {
    const { toFamilyMember } = await import("@/lib/family");
    const { data } = await ext(supabase).from("family_members").select("*").eq("id", share.member_id).maybeSingle();
    if (data) return profilePayload(toFamilyMember(data).profile);
  } else {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.auth.admin.getUserById(share.patient_user_id);
    const p = profilePayload(readProfile(data.user?.user_metadata));
    if (p) return p;
  }
  return (share.profile_snapshot ?? null) as ReturnType<typeof profilePayload>;
}

/** Every shared record for one patient, read through the doctor's own client (RLS). Does not log: callers do. */
export async function loadPatientDetail(supabase: Client, share: DoctorSharesRow): Promise<{ ok: true; patient: PatientDetail } | { ok: false; error: string }> {
    const [op, val] = personFilter(share.member_id);
    const { data: reports, error } = await supabase.from("reports")
      .select("id, title, lab_name, record_type, report_date, created_at, summary, file_path")
      .eq("user_id", share.patient_user_id).filter("member_id", op, val).eq("status", "done").order("report_date", { ascending: false, nullsFirst: false });
    if (error) return { ok: false, error: "Could not load this patient's reports." };
    const labIds = (reports ?? []).filter(r => (r.record_type ?? "lab_report") === "lab_report").map(r => r.id);
    const results: ResultRow[] = [];
    for (let i = 0; i < labIds.length; i += 50) {
      const { data: rows } = await supabase.from("results").select("id, report_id, test_name, test_key, value_raw, value_numeric, unit, ref_low, ref_high, status, trend").in("report_id", labIds.slice(i, i + 50)).limit(5000);
      results.push(...(rows ?? []));
    }
    // RLS returns every check when the patient shares symptom checks, otherwise only those answered for this doctor's requests.
    const { data: checks } = await ext(supabase).from("symptom_checks").select("id, created_at, complaint, answers, result")
      .eq("user_id", share.patient_user_id).filter("member_id", op, val).order("created_at", { ascending: false }).limit(30);
    const { toSavedCheck } = await import("@/lib/symptom-history");
    const symptoms: PatientDetail["symptom_checks"] = (checks ?? []).map(toSavedCheck);
    const { data: requests } = await ext(supabase).from("symptom_requests").select("id, message, status, created_at, completed_at, symptom_check_id")
      .eq("share_id", share.id).neq("status", "cancelled").order("created_at", { ascending: false }).limit(20);
    const { buildPatientDetail } = await import("@/lib/doctor-portal");
    const profile = await liveProfile(supabase, share);
    return { ok: true, patient: buildPatientDetail({ share, profile, reports: reports ?? [], results, symptoms, requests: requests ?? [] }) };
}

/** Every active share with this doctor, newest first. */
export async function activeShares(supabase: Client, doctorId: string, limit = 300): Promise<DoctorSharesRow[]> {
  const { data } = await ext(supabase).from("doctor_shares").select("*").eq("doctor_user_id", doctorId).order("created_at", { ascending: false }).limit(limit);
  return (data ?? []).filter(s => shareState(s) === "active");
}
