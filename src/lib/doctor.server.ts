import { ext, type DoctorProfilesRow } from "@/lib/db-ext";
import type { Role } from "@/lib/doctor";

/** Service-role client typed with the new tables. Only for checks and writes users can't do themselves. */
export async function adminDb() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return ext(supabaseAdmin);
}

/** The account's role from user_roles (no row = patient). Read with the service role so it can't be faked. */
export async function roleOf(userId: string): Promise<Role> {
  const db = await adminDb();
  const { data, error } = await db.from("user_roles").select("role").eq("user_id", userId).maybeSingle();
  if (error) {
    console.error("[roles] lookup failed", error.message);
    return "patient";
  }
  return data?.role ?? "patient";
}

export async function doctorProfileOf(userId: string): Promise<DoctorProfilesRow | null> {
  const db = await adminDb();
  const { data } = await db.from("doctor_profiles").select("*").eq("user_id", userId).maybeSingle();
  return data ?? null;
}

/** An approved doctor, or the reason they can't act yet. */
export async function requireApprovedDoctor(userId: string): Promise<{ ok: true; doctor: DoctorProfilesRow } | { ok: false; error: string }> {
  if (await roleOf(userId) !== "doctor") return { ok: false, error: "This is not a doctor account." };
  const doctor = await doctorProfileOf(userId);
  if (!doctor) return { ok: false, error: "Finish your doctor details first." };
  if (doctor.status !== "approved") return { ok: false, error: "Your registration is still being verified." };
  return { ok: true, doctor };
}

/** Records that a doctor looked at something shared with them; the patient can see this log. */
export async function logAccess(shareId: string, doctorUserId: string, action: string, reportId: string | null = null) {
  const db = await adminDb();
  const now = new Date().toISOString();
  const [{ error }] = await Promise.all([
    db.from("share_access_log").insert({ share_id: shareId, doctor_user_id: doctorUserId, action, report_id: reportId }),
    db.from("doctor_shares").update({ last_viewed_at: now }).eq("id", shareId),
  ]);
  if (error) console.error("[share] access log failed", error.message);
}
