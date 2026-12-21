import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { ext, type DoctorSharesRow } from "@/lib/db-ext";
import { shareState } from "@/lib/doctor";
import type { PatientDetail, PatientSummary } from "@/lib/doctor-portal";

type Client = SupabaseClient<Database>;
const uuid = z.string().uuid();

/** The share, only if it is this doctor's and still active. Reads go through the doctor's own client (RLS). */
async function activeShare(supabase: Client, doctorId: string, shareId: string): Promise<DoctorSharesRow | null> {
  const { data } = await ext(supabase).from("doctor_shares").select("*").eq("id", shareId).eq("doctor_user_id", doctorId).maybeSingle();
  return data && shareState(data) === "active" ? data : null;
}

const personFilter = (memberId: string | null) => [memberId ? "eq" : "is", memberId] as const;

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

/** Every active share with this doctor, with enough to search and filter a long patient list. */
export const listMyPatients = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; patients: PatientSummary[] } | { ok: false; error: string }> => {
    const { supabase, userId } = context;
    const { requireApprovedDoctor } = await import("@/lib/doctor.server");
    const gate = await requireApprovedDoctor(userId);
    if (!gate.ok) return gate;
    const { data: shares, error } = await ext(supabase).from("doctor_shares").select("*").eq("doctor_user_id", userId).order("created_at", { ascending: false }).limit(300);
    if (error) return { ok: false, error: "Could not load your patients." };
    const active = (shares ?? []).filter(s => shareState(s) === "active");
    const patients = await Promise.all(active.map(async (s): Promise<PatientSummary> => {
      const [op, val] = personFilter(s.member_id);
      const { data: reports } = await supabase.from("reports").select("id, report_date, created_at, record_type")
        .eq("user_id", s.patient_user_id).filter("member_id", op, val).eq("status", "done");
      const ids = (reports ?? []).map(r => r.id);
      const { data: results } = ids.length ? await supabase.from("results").select("status").in("report_id", ids) : { data: [] };
      const latest = (reports ?? []).reduce<string | null>((m, r) => { const d = r.report_date ?? r.created_at?.slice(0, 10) ?? null; return d && (!m || d > m) ? d : m; }, null);
      const latestUpload = (reports ?? []).reduce<string | null>((m, r) => r.created_at && (!m || r.created_at > m) ? r.created_at : m, null);
      const p = s.profile_snapshot as { sex?: string; age_years?: number | null; known_conditions?: string | null } | null;
      return {
        share_id: s.id, name: s.patient_name, sex: p?.sex ?? null, age_years: p?.age_years ?? null,
        conditions: p?.known_conditions && p.known_conditions !== "none" ? p.known_conditions.split(/;\s*/) : [],
        shared_at: s.created_at, expires_at: s.expires_at, last_viewed_at: s.last_viewed_at,
        report_count: ids.length, latest_report: latest,
        urgent: (results ?? []).filter(r => r.status === "red").length,
        abnormal: (results ?? []).filter(r => r.status === "yellow" || r.status === "red").length,
        new_since_viewed: !!latestUpload && (!s.last_viewed_at || latestUpload > s.last_viewed_at),
      };
    }));
    return { ok: true, patients };
  });

/** One shared patient: basics, every shared report with raw values, records and prescriptions, symptom checks. */
export const getPatientDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ share_id: uuid }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; patient: PatientDetail } | { ok: false; error: string }> => {
    const { supabase, userId } = context;
    const { requireApprovedDoctor, logAccess } = await import("@/lib/doctor.server");
    const gate = await requireApprovedDoctor(userId);
    if (!gate.ok) return gate;
    const share = await activeShare(supabase, userId, data.share_id);
    if (!share) return { ok: false, error: "This patient's sharing has ended or was stopped." };
    const [op, val] = personFilter(share.member_id);
    const { data: reports, error } = await supabase.from("reports")
      .select("id, title, lab_name, record_type, report_date, created_at, summary, file_path")
      .eq("user_id", share.patient_user_id).filter("member_id", op, val).eq("status", "done").order("report_date", { ascending: false, nullsFirst: false });
    if (error) return { ok: false, error: "Could not load this patient's reports." };
    const labIds = (reports ?? []).filter(r => (r.record_type ?? "lab_report") === "lab_report").map(r => r.id);
    const results: { report_id: string | null; test_name: string | null; test_key: string | null; value_raw: string | null; value_numeric: number | null; unit: string | null; ref_low: number | null; ref_high: number | null; status: string | null }[] = [];
    for (let i = 0; i < labIds.length; i += 50) {
      const { data: rows } = await supabase.from("results").select("report_id, test_name, test_key, value_raw, value_numeric, unit, ref_low, ref_high, status").in("report_id", labIds.slice(i, i + 50)).limit(5000);
      results.push(...(rows ?? []));
    }
    let symptoms: PatientDetail["symptom_checks"] = [];
    if (share.include_symptoms) {
      const { data: checks } = await ext(supabase).from("symptom_checks").select("id, created_at, complaint, answers, result")
        .eq("user_id", share.patient_user_id).filter("member_id", op, val).order("created_at", { ascending: false }).limit(30);
      const { toSavedCheck } = await import("@/lib/symptom-history");
      symptoms = (checks ?? []).map(toSavedCheck);
    }
    const { buildPatientDetail } = await import("@/lib/doctor-portal");
    const profile = await liveProfile(supabase, share);
    await logAccess(share.id, userId, "Viewed records");
    return { ok: true, patient: buildPatientDetail({ share, profile, reports: reports ?? [], results, symptoms }) };
  });

/** A short-lived link to an original file the patient shared. Logged for the patient. */
export const openSharedFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ share_id: uuid, report_id: uuid }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; url: string } | { ok: false; error: string }> => {
    const { supabase, userId } = context;
    const { requireApprovedDoctor, logAccess } = await import("@/lib/doctor.server");
    const gate = await requireApprovedDoctor(userId);
    if (!gate.ok) return gate;
    const share = await activeShare(supabase, userId, data.share_id);
    if (!share) return { ok: false, error: "This patient's sharing has ended or was stopped." };
    // The doctor's own client only returns the row if RLS allows it (shared person, shared report).
    const { data: report } = await supabase.from("reports").select("id, user_id, member_id, file_path").eq("id", data.report_id).maybeSingle();
    if (!report?.file_path || report.user_id !== share.patient_user_id || report.member_id !== share.member_id) return { ok: false, error: "This file isn't shared with you." };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await supabaseAdmin.storage.from("reports").createSignedUrl(report.file_path, 5 * 60);
    if (error || !signed) return { ok: false, error: "Could not open the file." };
    await logAccess(share.id, userId, "Opened an original report", report.id);
    return { ok: true, url: signed.signedUrl };
  });
