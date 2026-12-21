import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ext } from "@/lib/db-ext";
import { shareState } from "@/lib/doctor";
import { joinQuestions, MAX_DOCTOR_QUESTIONS, MAX_QUESTIONS_TEXT } from "@/lib/doctor-questions";

const uuid = z.string().uuid();
export const MAX_REQUEST_MESSAGE = MAX_QUESTIONS_TEXT;
/** Enough for a few separate questions without flooding the patient. */
export const MAX_OPEN_REQUESTS = 5;
type Result = { ok: true } | { ok: false; error: string };

/**
 * Doctor: send the patient their own questions (up to MAX_DOCTOR_QUESTIONS) about the person shared with them.
 * Several can be open at once (up to MAX_OPEN_REQUESTS), each answered separately.
 */
export const requestSymptomCheck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ share_id: uuid, questions: z.array(z.string().trim().max(MAX_REQUEST_MESSAGE)).min(1).max(MAX_DOCTOR_QUESTIONS) }).parse(d))
  .handler(async ({ data, context }): Promise<Result> => {
    const { requireApprovedDoctor, adminDb } = await import("@/lib/doctor.server");
    const gate = await requireApprovedDoctor(context.userId);
    if (!gate.ok) return gate;
    const { data: share } = await ext(context.supabase).from("doctor_shares").select("*").eq("id", data.share_id).eq("doctor_user_id", context.userId).maybeSingle();
    if (!share || shareState(share) !== "active") return { ok: false, error: "This patient's sharing has ended or was stopped." };
    const db = await adminDb();
    const message = joinQuestions(data.questions);
    if (!message) return { ok: false, error: "Write at least one question." };
    if (message.length > MAX_REQUEST_MESSAGE) return { ok: false, error: `Keep the questions under ${MAX_REQUEST_MESSAGE} characters in total.` };
    const { count } = await db.from("symptom_requests").select("id", { count: "exact", head: true }).eq("share_id", share.id).eq("status", "open");
    if ((count ?? 0) >= MAX_OPEN_REQUESTS) return { ok: false, error: `You already have ${MAX_OPEN_REQUESTS} requests waiting for this patient. Withdraw one or wait for answers.` };
    const { error } = await db.from("symptom_requests").insert({
      share_id: share.id, doctor_user_id: context.userId, patient_user_id: share.patient_user_id, member_id: share.member_id,
      doctor_name: gate.doctor.full_name, patient_name: share.patient_name, message, status: "open",
    });
    if (error) { console.error("[symptom-request] could not save", error.message); return { ok: false, error: "Could not send the request. Please try again." }; }
    return { ok: true };
  });

/** Doctor: withdraw a request the patient hasn't answered. */
export const cancelSymptomRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ request_id: uuid }).parse(d))
  .handler(async ({ data, context }): Promise<Result> => {
    const { adminDb } = await import("@/lib/doctor.server");
    const db = await adminDb();
    const { error, count } = await db.from("symptom_requests").update({ status: "cancelled" }, { count: "exact" })
      .eq("id", data.request_id).eq("doctor_user_id", context.userId).eq("status", "open");
    if (error || !count) return { ok: false, error: "Could not withdraw the request." };
    return { ok: true };
  });

/**
 * Patient: link a finished symptom check to the doctor's request. Only checks the patient saved for the
 * same person count, and only while the share is active; the doctor then sees just that check.
 */
export const answerSymptomRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ request_id: uuid, symptom_check_id: uuid }).parse(d))
  .handler(async ({ data, context }): Promise<Result> => {
    const { adminDb } = await import("@/lib/doctor.server");
    const db = await adminDb();
    const { data: request } = await db.from("symptom_requests").select("*").eq("id", data.request_id).eq("patient_user_id", context.userId).eq("status", "open").maybeSingle();
    if (!request) return { ok: false, error: "This request was already answered or withdrawn." };
    const { data: check } = await ext(context.supabase).from("symptom_checks").select("id, member_id").eq("id", data.symptom_check_id).eq("user_id", context.userId).maybeSingle();
    if (!check || check.member_id !== request.member_id) return { ok: false, error: "That check is for a different person." };
    const { data: share } = await db.from("doctor_shares").select("*").eq("id", request.share_id).maybeSingle();
    if (!share || shareState(share) !== "active") return { ok: false, error: "Sharing with this doctor has ended." };
    const { error } = await db.from("symptom_requests").update({ status: "done", symptom_check_id: check.id, completed_at: new Date().toISOString() }).eq("id", request.id);
    if (error) return { ok: false, error: "Could not send your answers to the doctor." };
    return { ok: true };
  });
