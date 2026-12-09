import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { interviewInputSchema, MAX_QUESTIONS, sanitizeStep, urgentSigns, type InterviewStep } from "@/lib/symptom-checker";

export type NextQuestionResult = { ok: true; step: InterviewStep } | { ok: false; error: string };

/**
 * Stateless: the browser sends the complaint and answers so far; the server reloads the
 * patient's own reports, checks red flags in code first, then asks the AI for the next step.
 * Sessions are not saved until a symptom_sessions table is added through Lovable.
 */
export const nextQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => interviewInputSchema.parse(d))
  .handler(async ({ data, context }): Promise<NextQuestionResult> => {
    const signs = urgentSigns(data);
    if (signs.length) return { ok: true, step: { kind: "urgent", signs } };
    const { supabase, userId } = context;
    const { loadHealthData } = await import("@/lib/health-data.server");
    const { healthPicturePayload } = await import("@/lib/health-picture");
    const { generateInterviewStep } = await import("@/lib/symptom-checker.server");
    let reports: unknown = null;
    try {
      const { rows, events } = await loadHealthData(supabase, userId);
      if (rows.length || events.length) reports = healthPicturePayload(rows, events).payload;
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Could not load your reports." };
    }
    if (!reports && !data.complaint) return { ok: false, error: "Tell us what's bothering you, or upload a report first." };
    try {
      const raw = await generateInterviewStep({ reports, complaint: data.complaint, answers: data.answers, must_finish: data.answers.length >= MAX_QUESTIONS });
      return { ok: true, step: sanitizeStep(raw, data.answers.length) };
    } catch (e) {
      console.error("Symptom interview step failed", e instanceof Error ? e.message : String(e));
      return { ok: false, error: "We couldn't prepare the next question. Please try again." };
    }
  });
