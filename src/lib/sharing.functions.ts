import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { expiryFor, normalizeShareCode, SHARE_DURATIONS, shareState, type PublicDoctor, type ShareDuration, type ShareState } from "@/lib/doctor";

const uuid = z.string().uuid();
const durationIds = SHARE_DURATIONS.map(d => d.id) as [ShareDuration, ...ShareDuration[]];

/** Patient enters the code their doctor gave them; shows who it is before anything is shared. */
export const findDoctorByCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ code: z.string().max(20) }).parse(d))
  .handler(async ({ data }): Promise<{ ok: true; doctor: PublicDoctor } | { ok: false; error: string }> => {
    const code = normalizeShareCode(data.code);
    if (!code) return { ok: false, error: "A clinic code has 6 letters and numbers. Please check it with your doctor." };
    const { adminDb } = await import("@/lib/doctor.server");
    const db = await adminDb();
    const { data: d } = await db.from("doctor_profiles").select("user_id, full_name, specialty, clinic_name, city, registration_number, council, status").eq("share_code", code).maybeSingle();
    if (!d || d.status !== "approved") return { ok: false, error: "We couldn't find a verified doctor with that code. Please check it with your doctor." };
    const { status: _status, ...doctor } = d;
    return { ok: true, doctor };
  });

export const shareInputSchema = z.object({
  code: z.string().max(20),
  member_id: uuid.nullable(),
  /** null: every report of that person, now and later. */
  report_ids: z.array(uuid).max(500).nullable(),
  include_symptoms: z.boolean(),
  duration: z.enum(durationIds),
});
export type ShareInput = z.infer<typeof shareInputSchema>;

/** Shares one person's records with one verified doctor. Sharing again with the same doctor updates the share. */
export const shareWithDoctor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => shareInputSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; share_id: string } | { ok: false; error: string }> => {
    const { supabase, userId } = context;
    const code = normalizeShareCode(data.code);
    if (!code) return { ok: false, error: "Please check the clinic code." };
    const { adminDb, roleOf } = await import("@/lib/doctor.server");
    if (await roleOf(userId) !== "patient") return { ok: false, error: "Only patient accounts can share records." };
    const db = await adminDb();
    const { data: doctor } = await db.from("doctor_profiles").select("user_id, status").eq("share_code", code).maybeSingle();
    if (!doctor || doctor.status !== "approved") return { ok: false, error: "We couldn't find a verified doctor with that code." };
    if (doctor.user_id === userId) return { ok: false, error: "You can't share with your own account." };

    const { loadPerson } = await import("@/lib/family.server");
    const person = await loadPerson(supabase, userId, data.member_id);
    if (!person) return { ok: false, error: "We couldn't find that family member." };
    if (data.report_ids?.length) {
      // Only that person's own reports can be picked.
      const { data: rows } = await supabase.from("reports").select("id").eq("user_id", userId)
        .filter("member_id", data.member_id ? "eq" : "is", data.member_id).in("id", data.report_ids);
      if ((rows ?? []).length !== new Set(data.report_ids).size) return { ok: false, error: "Some of those reports couldn't be found." };
    }
    const { profilePayload } = await import("@/lib/patient-profile");
    const fields = {
      patient_name: person.name || "Patient",
      profile_snapshot: profilePayload(person.profile) as never,
      report_ids: data.report_ids?.length ? [...new Set(data.report_ids)] : null,
      include_symptoms: data.include_symptoms,
      expires_at: expiryFor(data.duration),
      revoked_at: null,
    };
    let q = db.from("doctor_shares").select("id").eq("patient_user_id", userId).eq("doctor_user_id", doctor.user_id).is("revoked_at", null);
    q = data.member_id ? q.eq("member_id", data.member_id) : q.is("member_id", null);
    const { data: existing } = await q.maybeSingle();
    if (existing) {
      const { error } = await db.from("doctor_shares").update(fields).eq("id", existing.id);
      return error ? { ok: false, error: "Could not update the share." } : { ok: true, share_id: existing.id };
    }
    const { data: created, error } = await db.from("doctor_shares").insert({ patient_user_id: userId, member_id: data.member_id, doctor_user_id: doctor.user_id, ...fields }).select("id").single();
    if (error || !created) return { ok: false, error: "Could not share right now. Please try again." };
    console.info("[share] created");
    return { ok: true, share_id: created.id };
  });

export type MyShare = {
  id: string; member_id: string | null; patient_name: string; doctor: { full_name: string; specialty: string; clinic_name: string; city: string };
  report_count: number | null; include_symptoms: boolean; expires_at: string | null; created_at: string | null;
  last_viewed_at: string | null; state: ShareState;
  access: { action: string; at: string | null }[];
};

/** The patient's shares (every person on the account), with the doctor's name and who looked when. */
export const listMyShares = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; shares: MyShare[] } | { ok: false; error: string }> => {
    const { adminDb } = await import("@/lib/doctor.server");
    const db = await adminDb();
    const { data, error } = await db.from("doctor_shares").select("*").eq("patient_user_id", context.userId).order("created_at", { ascending: false }).limit(100);
    if (error) return { ok: false, error: "Could not load your shares." };
    const rows = data ?? [];
    const doctorIds = [...new Set(rows.map(r => r.doctor_user_id))];
    const { data: doctors } = doctorIds.length ? await db.from("doctor_profiles").select("user_id, full_name, specialty, clinic_name, city").in("user_id", doctorIds) : { data: [] };
    const { data: logs } = rows.length ? await db.from("share_access_log").select("share_id, action, created_at").in("share_id", rows.map(r => r.id)).order("created_at", { ascending: false }).limit(500) : { data: [] };
    return {
      ok: true,
      shares: rows.map(r => {
        const d = doctors?.find(x => x.user_id === r.doctor_user_id);
        return {
          id: r.id, member_id: r.member_id, patient_name: r.patient_name,
          doctor: { full_name: d?.full_name ?? "Doctor", specialty: d?.specialty ?? "", clinic_name: d?.clinic_name ?? "", city: d?.city ?? "" },
          report_count: r.report_ids?.length ?? null, include_symptoms: r.include_symptoms, expires_at: r.expires_at,
          created_at: r.created_at, last_viewed_at: r.last_viewed_at, state: shareState(r),
          access: (logs ?? []).filter(l => l.share_id === r.id).slice(0, 20).map(l => ({ action: l.action, at: l.created_at })),
        };
      }),
    };
  });

/** Stops a share at once: the doctor can no longer open anything from it. */
export const stopSharing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ share_id: uuid }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const { adminDb } = await import("@/lib/doctor.server");
    const db = await adminDb();
    const { error } = await db.from("doctor_shares").update({ revoked_at: new Date().toISOString() }).eq("id", data.share_id).eq("patient_user_id", context.userId);
    return { ok: !error };
  });
