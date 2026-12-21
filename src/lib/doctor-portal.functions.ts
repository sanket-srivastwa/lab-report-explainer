import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { ext, type DoctorSharesRow } from "@/lib/db-ext";
import { shareState } from "@/lib/doctor";
import type { PatientDetail, PatientSummary, ResultRow } from "@/lib/doctor-portal";

type Client = SupabaseClient<Database>;
const uuid = z.string().uuid();

/** Every active share with this doctor, with enough to search and filter a long patient list. */
export const listMyPatients = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; patients: PatientSummary[] } | { ok: false; error: string }> => {
    const { supabase, userId } = context;
    const { requireApprovedDoctor } = await import("@/lib/doctor.server");
    const { personFilter } = await import("@/lib/doctor-portal.server");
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
    const { activeShare, loadPatientDetail } = await import("@/lib/doctor-portal.server");
    const gate = await requireApprovedDoctor(userId);
    if (!gate.ok) return gate;
    const share = await activeShare(supabase, userId, data.share_id);
    if (!share) return { ok: false, error: "This patient's sharing has ended or was stopped." };
    const loaded = await loadPatientDetail(supabase, share);
    if (!loaded.ok) return loaded;
    await logAccess(share.id, userId, "Viewed records");
    return loaded;
  });

/** A short-lived link to an original file the patient shared. Logged for the patient. */
export const openSharedFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ share_id: uuid, report_id: uuid }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; url: string } | { ok: false; error: string }> => {
    const { supabase, userId } = context;
    const { requireApprovedDoctor, logAccess } = await import("@/lib/doctor.server");
    const { activeShare, loadPatientDetail } = await import("@/lib/doctor-portal.server");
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
