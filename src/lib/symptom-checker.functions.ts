import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildAgenda, currentTarget, interviewInputSchema, maxQuestions, sanitizeStep, unanswerableQuestion, urgentSigns, type AgendaItem, type FocusSummary, type InterviewStep } from "@/lib/symptom-checker";
import { unsuitableQuestion } from "@/lib/patient-profile";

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
    const { loadHealthData, loadFocusReport, loadProfile } = await import("@/lib/health-data.server");
    const { healthPicturePayload } = await import("@/lib/health-picture");
    const { generateInterviewStep } = await import("@/lib/symptom-checker.server");
    if (data.member_id) { const { loadPerson } = await import("@/lib/family.server"); if (!await loadPerson(supabase, userId, data.member_id)) return { ok: false, error: "We couldn't find that family member." }; }
    let focus: FocusSummary | null = null;
    if (data.focus_report_id) {
      const loaded = await loadFocusReport(supabase, userId, data.focus_report_id);
      if (!loaded) return { ok: false, error: "We couldn't find that report." };
      if (loaded.status === "processing" || loaded.status === "uploaded") return { ok: false, error: "Your report is still being read.", waiting: true };
      if (loaded.status !== "done") return { ok: false, error: "We couldn't read this report, so we can't use it for the questions.", report_failed: true };
      focus = loaded.summary;
    }
    let reports: unknown = null;
    let agenda: AgendaItem[] = [];
    try {
      const { rows, events } = await loadHealthData(supabase, userId, data.member_id ?? null);
      const built = rows.length || events.length ? healthPicturePayload(rows, events) : null;
      reports = built?.payload ?? null;
      // Code decides which values the questions must cover, so they are always tied to the reports.
      agenda = buildAgenda({ focus, clusters: built?.clusters ?? [], series: built?.series ?? [] });
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Could not load your reports." };
    }
    if (!reports && !focus && !data.complaint) return { ok: false, error: "Tell us what's bothering you, or upload a report first." };
    { const { takeQuota } = await import("@/lib/usage.server"); const q = await takeQuota(userId, "question"); if (!q.ok) return { ok: false, error: q.error }; }
    const cap = maxQuestions(agenda.length);
    const target = currentTarget(agenda, data.answers);
    try {
      const profile = await loadProfile(supabase, userId, data.member_id ?? null).catch(() => null);
      const focus_report = focus && { type: focus.is_lab ? "lab report" : focus.label, date: focus.date, impression: focus.impression };
      const payload = {
        patient: profile, focus_report,
        agenda: agenda.map(({ item, value, unit, range, direction, critical, history }) => ({ item, value, unit, range, direction, critical, history })),
        current_target: target && { item: target.item, value: target.value, unit: target.unit, range: target.range, direction: target.direction, history: target.history },
        reports, complaint: data.complaint, answers: data.answers, question_limit: cap, must_finish: data.answers.length >= cap,
      };
      let raw = await generateInterviewStep(payload);
      // One retry when the question doesn't suit the patient (e.g. periods for a man), or a patient
      // couldn't answer it (about a test value instead of a symptom). sanitizeStep catches a second miss.
      if (!raw.done && raw.question) {
        const q = raw.question.text;
        const why = unsuitableQuestion(q, profile) ? `It does not apply to this patient (sex ${profile?.sex}, age ${profile?.age_years}).`
          : unanswerableQuestion(q, agenda) ? `A patient can't answer it: ${unanswerableQuestion(q, agenda)}. Ask about a symptom they feel, their diet, habits or history instead, with no test names or numbers.` : null;
        if (why) raw = await generateInterviewStep({ ...payload, avoid: `Do not ask: "${q}". ${why}` });
      }
      return { ok: true, step: sanitizeStep(raw, data.answers.length, cap, focus, { agenda, target, profile }) };
    } catch (e) {
      console.error("Symptom interview step failed", e instanceof Error ? e.message : String(e));
      return { ok: false, error: "We couldn't prepare the next question. Please try again." };
    }
  });
