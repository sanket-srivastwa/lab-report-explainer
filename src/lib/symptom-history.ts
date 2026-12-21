import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { activeScope, memberOp, type Scope } from "@/lib/active-person";
import { ext, type SymptomChecksRow } from "@/lib/db-ext";
import { personKey } from "@/lib/family";
import type { InterviewAnswer, InterviewStep } from "@/lib/symptom-checker";

type DoneStep = Extract<InterviewStep, { kind: "done" }>;

/** A finished symptom check, saved for the person it was about (and shareable with their doctor). */
export type SavedSymptomCheck = {
  id: string;
  created_at: string | null;
  complaint: string;
  answers: InterviewAnswer[];
  result: DoneStep["result"] | null;
};

export const NO_COMPLAINT = "Check based on my reports";
export const DOCTOR_ANSWERS_PREFIX = "Questions from ";
/** Answers to a doctor's own questions: saved as a check with no AI result. */
export const isDoctorAnswers = (c: Pick<SavedSymptomCheck, "complaint" | "result">) => !c.result && c.complaint.startsWith(DOCTOR_ANSWERS_PREFIX);

export function toSavedCheck(row: Pick<SymptomChecksRow, "id" | "created_at" | "complaint" | "answers" | "result">): SavedSymptomCheck {
  const answers = Array.isArray(row.answers) ? row.answers as unknown as InterviewAnswer[] : [];
  const result = row.result && typeof row.result === "object" && !Array.isArray(row.result) ? row.result as unknown as DoneStep["result"] : null;
  return { id: row.id, created_at: row.created_at, complaint: row.complaint, answers, result };
}

/** Saves a finished check. A failure (e.g. table not added yet) never interrupts the user. */
export async function saveSymptomCheck(complaint: string | null, answers: InterviewAnswer[], step: DoneStep, scope: Scope = activeScope()): Promise<string | null> {
  if (!scope.userId) return null;
  const { data, error } = await ext(supabase).from("symptom_checks").insert({
    user_id: scope.userId,
    member_id: scope.personId,
    complaint: complaint?.trim() || NO_COMPLAINT,
    answers: answers as never,
    result: step.result as never,
  }).select("id").single();
  if (error) { console.error("[symptoms] could not save the check", error.message); return null; }
  return data.id;
}

export const pastChecksQuery = (scope: Scope = activeScope()) => queryOptions({
  queryKey: ["symptom-checks", personKey(scope.personId)],
  queryFn: async (): Promise<SavedSymptomCheck[]> => {
    if (!scope.userId) return [];
    const { data, error } = await ext(supabase).from("symptom_checks")
      .select("id, created_at, complaint, answers, result")
      .eq("user_id", scope.userId).filter("member_id", memberOp(scope.personId), scope.personId)
      .order("created_at", { ascending: false }).limit(20);
    if (error) { console.error("[symptoms] could not load past checks", error.message); return []; }
    // Answers to a doctor's questions live on the Share page with that doctor, not here.
    return (data ?? []).map(toSavedCheck).filter(c => !isDoctorAnswers(c));
  },
});

export async function deleteSymptomCheck(id: string): Promise<void> {
  const { error } = await ext(supabase).from("symptom_checks").delete().eq("id", id);
  if (error) throw new Error("Could not delete this check. Please try again.");
}
