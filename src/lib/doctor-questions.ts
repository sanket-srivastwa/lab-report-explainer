/**
 * A doctor's symptom request holds their own questions, one per line, in symptom_requests.message
 * (max 500 characters in the database). The patient answers each one in their own words.
 */
export const MAX_DOCTOR_QUESTIONS = 5;
export const MAX_QUESTIONS_TEXT = 500;
export const DEFAULT_DOCTOR_QUESTION = "How have you been feeling? Tell me about any symptoms.";

export function splitQuestions(message: string | null | undefined): string[] {
  const qs = (message ?? "").split("\n").map(q => q.trim()).filter(Boolean).slice(0, MAX_DOCTOR_QUESTIONS);
  return qs.length ? qs : [DEFAULT_DOCTOR_QUESTION];
}

/** Questions as stored: trimmed, blanks dropped, one per line; null if there are none. */
export function joinQuestions(questions: string[]): string | null {
  const qs = questions.map(q => q.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, MAX_DOCTOR_QUESTIONS);
  return qs.length ? qs.join("\n") : null;
}
