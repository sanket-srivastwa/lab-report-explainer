import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { doctorProfileSchema, generateShareCode, type Role } from "@/lib/doctor";
import type { DoctorProfilesRow } from "@/lib/db-ext";

export type MyAccount = { role: Role; doctor: DoctorProfilesRow | null };

/** The signed-in account's role and, for doctors, their registration details and status. */
export const getMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MyAccount> => {
    const { roleOf, doctorProfileOf } = await import("@/lib/doctor.server");
    const role = await roleOf(context.userId);
    return { role, doctor: role === "doctor" || role === "admin" ? await doctorProfileOf(context.userId) : null };
  });

/**
 * A doctor sends their registration details. The account becomes a doctor account straight away,
 * but sees no patient data until the owner verifies the registration and approves it.
 */
export const registerDoctor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => doctorProfileSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const { adminDb, roleOf } = await import("@/lib/doctor.server");
    const db = await adminDb();
    const role = await roleOf(context.userId);
    // The owner's account reviews doctors; it must not also become one (that would hide the admin page).
    if (role === "admin") return { ok: false, error: "This is the site owner's account. Please sign up for the doctor profile with another email." };
    if (role === "patient") {
      // Keep the two personas apart: an account with its own health reports can't become a doctor account.
      const { count } = await context.supabase.from("reports").select("id", { count: "exact", head: true }).eq("user_id", context.userId);
      if (count) return { ok: false, error: "This account already has health reports. Please create a separate account with another email for your doctor profile." };
      const { error } = await db.from("user_roles").upsert({ user_id: context.userId, role: "doctor" }, { onConflict: "user_id" });
      if (error) return { ok: false, error: "We couldn't save your details. Please try again." };
    }
    const { error } = await db.from("doctor_profiles").upsert({
      user_id: context.userId, ...data, status: "pending", rejection_reason: null, reviewed_at: null,
    }, { onConflict: "user_id" });
    if (error) return { ok: false, error: "We couldn't save your details. Please try again." };
    console.info("[doctor] registration submitted for review");
    return { ok: true };
  });

export type ReviewItem = DoctorProfilesRow & { email: string | null };

/** Owner only: doctors waiting for verification (and recent decisions). */
export const listDoctorsForReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; doctors: ReviewItem[] } | { ok: false; error: string }> => {
    const { adminDb, roleOf } = await import("@/lib/doctor.server");
    if (await roleOf(context.userId) !== "admin") return { ok: false, error: "Only the site owner can see this page." };
    const db = await adminDb();
    const { data, error } = await db.from("doctor_profiles").select("*").order("created_at", { ascending: false }).limit(200);
    if (error) return { ok: false, error: "Could not load doctors." };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const doctors = await Promise.all((data ?? []).map(async d => {
      const { data: u } = await supabaseAdmin.auth.admin.getUserById(d.user_id);
      return { ...d, email: u.user?.email ?? null };
    }));
    return { ok: true, doctors };
  });

/** Owner only: approve (gives the doctor their clinic code) or reject with a reason the doctor sees. */
export const reviewDoctor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ user_id: z.string().uuid(), decision: z.enum(["approved", "rejected"]), reason: z.string().trim().max(300).optional() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const { adminDb, roleOf } = await import("@/lib/doctor.server");
    if (await roleOf(context.userId) !== "admin") return { ok: false, error: "Only the site owner can do this." };
    const db = await adminDb();
    if (data.decision === "rejected") {
      const { error } = await db.from("doctor_profiles").update({ status: "rejected", rejection_reason: data.reason || "We couldn't verify your registration.", reviewed_at: new Date().toISOString() }).eq("user_id", data.user_id);
      return error ? { ok: false, error: "Could not save." } : { ok: true };
    }
    const { data: current } = await db.from("doctor_profiles").select("share_code").eq("user_id", data.user_id).maybeSingle();
    let code = current?.share_code ?? null;
    for (let attempt = 0; !code && attempt < 8; attempt++) {
      const candidate = generateShareCode();
      const { count } = await db.from("doctor_profiles").select("user_id", { count: "exact", head: true }).eq("share_code", candidate);
      if (!count) code = candidate;
    }
    if (!code) return { ok: false, error: "Could not create a clinic code. Please try again." };
    const { error } = await db.from("doctor_profiles").update({ status: "approved", share_code: code, rejection_reason: null, reviewed_at: new Date().toISOString() }).eq("user_id", data.user_id);
    return error ? { ok: false, error: "Could not save." } : { ok: true };
  });
