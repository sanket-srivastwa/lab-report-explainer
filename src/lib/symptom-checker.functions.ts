import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { interviewInputSchema, maxQuestions, sanitizeStep, urgentSigns, type FocusSummary, type InterviewStep } from "@/lib/symptom-checker";

/** waiting: the report is still being read (ask again shortly); report_failed: it could not be read (continue with symptoms only). */
export type NextQuestionResult = { ok: true; step: InterviewStep } | { ok: false; error: string; waiting?: boolean; report_failed?: boolean };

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
    const { loadHealthData, loadFocusReport } = await import("@/lib/health-data.server");
    const { healthPicturePayload } = await import("@/lib/health-picture");
    const { generateInterviewStep } = await import("@/lib/symptom-checker.server");
    let focus: FocusSummary | null = null;
    if (data.focus_report_id) {
      const loaded = await loadFocusReport(supabase, userId, data.focus_report_id);
      if (!loaded) return { ok: false, error: "We couldn't find that report." };
      if (loaded.status === "processing" || loaded.status === "uploaded") return { ok: false, error: "Your report is still being read.", waiting: true };
      if (loaded.status !== "done") return { ok: false, error: "We couldn't read this report, so we can't use it for the questions.", report_failed: true };
      focus = loaded.summary;
    }
    const cap = maxQuestions(focus?.abnormal.length ?? 0);
    let reports: unknown = null;
    try {
      const { rows, events } = await loadHealthData(supabase, userId);
      if (rows.length || events.length) reports = healthPicturePayload(rows, events).payload;
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Could not load your reports." };
    }
    if (!reports && !focus && !data.complaint) return { ok: false, error: "Tell us what's bothering you, or upload a report first." };
    try {
      const focus_report = focus && { type: focus.is_lab ? "lab report" : focus.label, date: focus.date, out_of_range_or_abnormal: focus.abnormal, impression: focus.impression };
      const raw = await generateInterviewStep({ focus_report, reports, complaint: data.complaint, answers: data.answers, question_limit: cap, must_finish: data.answers.length >= cap });
      return { ok: true, step: sanitizeStep(raw, data.answers.length, cap, focus) };
    } catch (e) {
      console.error("Symptom interview step failed", e instanceof Error ? e.message : String(e));
      return { ok: false, error: "We couldn't prepare the next question. Please try again." };
    }
  });
