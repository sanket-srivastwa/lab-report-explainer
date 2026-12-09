/**
 * Doctor-like symptom interview. The AI picks the next question and re-ranks likely causes;
 * code owns everything safety-critical: the emergency screen, red-flag detection after every
 * answer, the answer options, the question cap and the wording filter.
 */
import { z } from "zod";
import { cleanHealthText } from "@/lib/health-picture";

// ---- emergency screen (asked by code before any AI question) ----

export const EMERGENCY_SIGNS = [
  { id: "chest_pain", label: "Chest pain, pressure or tightness" },
  { id: "breathless", label: "Severe breathlessness, or breathless at rest" },
  { id: "faint", label: "Fainting or nearly fainting" },
  { id: "gi_bleed", label: "Vomiting blood, or black, tarry or bloody stools" },
  { id: "stroke", label: "Sudden weakness, numbness, face drooping or trouble speaking" },
  { id: "headache", label: "Sudden, severe headache, the worst you've had" },
  { id: "fever_confusion", label: "High fever with confusion, stiff neck or a spreading rash" },
  { id: "self_harm", label: "Thoughts of harming yourself" },
] as const;
export type EmergencySign = (typeof EMERGENCY_SIGNS)[number]["id"];

/** Phrases that mean urgent care when the patient says they have them (in a complaint or a "yes" answer). */
const RED_FLAGS: { id: EmergencySign; pattern: RegExp }[] = [
  { id: "chest_pain", pattern: /\bchest (pain|pressure|tightness|discomfort)\b|\bpain in (my|the) chest\b/i },
  { id: "breathless", pattern: /\b(breathless(ness)? at rest|can'?t breathe|cannot breathe|struggling to breathe|severe(ly)? (short of breath|breathless))\b/i },
  { id: "faint", pattern: /\b(fainted|fainting (episodes?|spells?)|passed out|blacked out|loss of consciousness|lost consciousness|collapsed)\b/i },
  { id: "gi_bleed", pattern: /\b(vomit(ing|ed)? blood|blood in (my )?vomit|black,? (tarry )?stools?|tarry stools?|blood in (my |the )?stools?|bloody stools?|rectal bleeding|melaena|melena|haematemesis|hematemesis)\b/i },
  { id: "stroke", pattern: /\b(sudden (weakness|numbness)|face droop\w*|slurred speech|trouble speaking|one side of (my|the) body)\b/i },
  { id: "headache", pattern: /\b(worst headache|thunderclap|sudden(,)? severe headache)\b/i },
  { id: "fever_confusion", pattern: /\b(stiff neck|(sudden|new) confusion|suddenly confused|spreading rash|non-?blanching rash)\b/i },
  { id: "self_harm", pattern: /\b(suicid\w*|kill myself|harm(ing)? myself|end my life|self[- ]harm)\b/i },
];
const NEGATED = /\b(no|not|never|without|denies|don'?t|doesn'?t|didn'?t|haven'?t)\b[^.,;]{0,30}$/i;

/** Red flags the patient reported in free text, ignoring simple negations like "no chest pain". */
export function redFlagsInText(text: string): EmergencySign[] {
  const found = new Set<EmergencySign>();
  for (const { id, pattern } of RED_FLAGS) {
    const m = pattern.exec(text);
    if (m && !NEGATED.test(text.slice(0, m.index))) found.add(id);
  }
  return [...found];
}

export const YES_LIKE = new Set(["Yes", "Sometimes", "Often", "Moderate", "Severe"]);
/** Red flags raised by an answered question: the question names a red-flag symptom and the answer is affirmative, or the patient typed one. */
export function redFlagsInAnswer(a: InterviewAnswer): EmergencySign[] {
  const fromQuestion = YES_LIKE.has(a.answer) ? redFlagsInText(a.question) : [];
  const fromText = a.note ? redFlagsInText(a.note) : [];
  return [...new Set([...fromQuestion, ...fromText])];
}

// ---- answers ----

export const ANSWER_TYPES = ["yes_no", "frequency", "severity", "duration", "choice"] as const;
export type AnswerType = (typeof ANSWER_TYPES)[number];
export const FIXED_OPTIONS: Record<Exclude<AnswerType, "choice">, string[]> = {
  yes_no: ["Yes", "No", "Sometimes", "Not sure"],
  frequency: ["Never", "Rarely", "Sometimes", "Often", "Not sure"],
  severity: ["None", "Mild", "Moderate", "Severe", "Not sure"],
  duration: ["Less than a week", "1–4 weeks", "1–6 months", "More than 6 months", "Not sure"],
};
export function optionsFor(type: AnswerType, aiOptions: string[]): string[] {
  if (type !== "choice") return FIXED_OPTIONS[type];
  const own = [...new Set(aiOptions.map(o => o.trim()).filter(Boolean))].slice(0, 6);
  return own.length >= 2 ? [...own.filter(o => o !== "Not sure"), "Not sure"] : FIXED_OPTIONS.yes_no;
}

export type InterviewAnswer = { question: string; answer: string; note?: string | undefined };
export const MAX_QUESTIONS = 12;
/** Reports with many abnormal values get a few more questions so each one can be explored. */
export const MAX_QUESTIONS_EXTENDED = 15;
export const maxQuestions = (abnormalCount: number) => abnormalCount > 4 ? MAX_QUESTIONS_EXTENDED : MAX_QUESTIONS;
export const MAX_COMPLAINT = 500;

/** The report the patient just uploaded, summarised in code (values never come from the AI). */
export type FocusItem = { item: string; value: string | null; unit: string | null; range: string | null; direction: "low" | "high" | "abnormal"; critical: boolean };
export type FocusSummary = { id: string; is_lab: boolean; label: string; date: string | null; abnormal: FocusItem[]; impression: string | null };

export const interviewInputSchema = z.object({
  complaint: z.string().max(MAX_COMPLAINT).nullable(),
  emergency: z.array(z.string()).max(EMERGENCY_SIGNS.length),
  answers: z.array(z.object({ question: z.string().max(300), answer: z.string().max(120), note: z.string().max(300).optional() })).max(MAX_QUESTIONS_EXTENDED + 2),
  focus_report_id: z.string().uuid().nullable().optional(),
});
export type InterviewInput = z.infer<typeof interviewInputSchema>;

// ---- AI output ----

const causeSchema = z.object({ title: z.string(), strength: z.enum(["strong", "moderate", "weak"]), change: z.enum(["new", "up", "down", "same"]) });
export const interviewStepSchema = z.object({
  done: z.boolean(),
  question: z.object({ text: z.string(), why_asking: z.string(), answer_type: z.enum(ANSWER_TYPES), options: z.array(z.string()) }).nullable(),
  working_causes: z.array(causeSchema),
  result: z.object({
    summary: z.string(),
    value_insights: z.array(z.object({ item: z.string(), meaning: z.string() })),
    likely_causes: z.array(z.object({ title: z.string(), strength: z.enum(["strong", "moderate", "weak"]), evidence_for: z.array(z.string()), evidence_against: z.array(z.string()), what_would_confirm: z.string() })),
    tests_to_upload: z.array(z.object({ test: z.string(), reason: z.string() })),
    specialist_to_consider: z.string().nullable(),
    seek_care_sooner_if: z.array(z.string()),
  }).nullable(),
});
export type InterviewStepAi = z.infer<typeof interviewStepSchema>;

export type InterviewStep =
  | { kind: "urgent"; signs: EmergencySign[] }
  | { kind: "question"; text: string; why_asking: string; answer_type: AnswerType; options: string[]; working_causes: z.infer<typeof causeSchema>[] }
  | { kind: "done"; working_causes: z.infer<typeof causeSchema>[]; result: NonNullable<InterviewStepAi["result"]>; focus: FocusSummary | null };

const cleanList = (xs: string[]) => xs.map(cleanHealthText).filter((x): x is string => !!x);

/** Applies the cap, the fixed answer options and the wording filter to the AI's step. */
export function sanitizeStep(raw: InterviewStepAi, answered: number, cap = MAX_QUESTIONS, focus: FocusSummary | null = null): InterviewStep {
  const working_causes = raw.working_causes.slice(0, 5).flatMap(c => { const t = cleanHealthText(c.title); return t ? [{ ...c, title: t }] : []; });
  const q = raw.question;
  const text = q ? cleanHealthText(q.text) : null;
  if (!raw.done && q && text && answered < cap) {
    return { kind: "question", text, why_asking: cleanHealthText(q.why_asking) ?? "", answer_type: q.answer_type, options: optionsFor(q.answer_type, q.options), working_causes };
  }
  const r = raw.result;
  return {
    kind: "done", working_causes, focus,
    result: {
      summary: cleanHealthText(r?.summary) ?? "Thanks for answering. Here is how your answers fit with your reports.",
      value_insights: (r?.value_insights ?? []).slice(0, 10).flatMap(v => { const item = cleanHealthText(v.item); const meaning = cleanHealthText(v.meaning); return item && meaning ? [{ item, meaning }] : []; }),
      likely_causes: (r?.likely_causes ?? []).slice(0, 5).flatMap(c => { const title = cleanHealthText(c.title); const evidence_for = cleanList(c.evidence_for); return title && evidence_for.length ? [{ ...c, title, evidence_for, evidence_against: cleanList(c.evidence_against), what_would_confirm: cleanHealthText(c.what_would_confirm) ?? "" }] : []; }),
      tests_to_upload: (r?.tests_to_upload ?? []).slice(0, 6).flatMap(t => { const test = cleanHealthText(t.test); const reason = cleanHealthText(t.reason); return test && reason ? [{ test, reason }] : []; }),
      specialist_to_consider: cleanHealthText(r?.specialist_to_consider),
      seek_care_sooner_if: cleanList(r?.seek_care_sooner_if ?? []).slice(0, 5),
    },
  };
}

/** Code-side safety check before any AI call: emergency screen, complaint text and every answer so far. */
export function urgentSigns(input: InterviewInput): EmergencySign[] {
  const ids = new Set(EMERGENCY_SIGNS.map(s => s.id as string));
  return [...new Set([
    ...input.emergency.filter((e): e is EmergencySign => ids.has(e)),
    ...(input.complaint ? redFlagsInText(input.complaint) : []),
    ...input.answers.flatMap(redFlagsInAnswer),
  ])];
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** The AI's explanation for one focus item, matched by name in either direction ("Hb" ↔ "Haemoglobin (Hb)"). */
export function insightFor(item: FocusItem, insights: { item: string; meaning: string }[]) {
  const k = key(item.item);
  return insights.find(v => { const o = key(v.item); return !!o && !!k && (o === k || o.includes(k) || k.includes(o)); });
}
