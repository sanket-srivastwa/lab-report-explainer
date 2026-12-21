/**
 * Doctor-like symptom interview. The AI picks the next question and re-ranks likely causes;
 * code owns everything safety-critical: the emergency screen, red-flag detection after every
 * answer, the answer options, the question cap and the wording filter.
 */
import { z } from "zod";
import { cleanHealthText } from "@/lib/health-picture";
import type { ClusterMatch } from "@/lib/clinical-clusters";
import { monthLabel, type Series } from "@/lib/longitudinal";
import { unsuitableQuestion, type ProfilePayload } from "@/lib/patient-profile";
import { groupIntoPanels, type PanelTest } from "@/lib/test-panels";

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
/** When the AI gives no summary: lead with the top cause rather than an empty thank-you. */
const fallbackSummary = (causes: { title: string }[]) => {
  const top = causes.map(c => cleanHealthText(c.title)).find(Boolean);
  return top ? `Your answers fit best with ${/^[A-Z][a-z]/.test(top) ? top.charAt(0).toLowerCase() + top.slice(1) : top}. Discuss this with a doctor.` : "Your answers didn't point to one clear cause. A doctor can examine you and suggest the right tests.";
};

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
  // A typed answer (not one of the buttons) is checked like any free text.
  const typed = ALL_FIXED.has(a.answer) ? [] : redFlagsInText(a.answer);
  const fromText = a.note ? redFlagsInText(a.note) : [];
  return [...new Set([...fromQuestion, ...typed, ...fromText])];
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
const ALL_FIXED = new Set(Object.values(FIXED_OPTIONS).flat());
export function optionsFor(type: AnswerType, aiOptions: string[]): string[] {
  if (type !== "choice") return FIXED_OPTIONS[type];
  const own = [...new Set(aiOptions.map(o => o.trim()).filter(Boolean))].slice(0, 6);
  return own.length >= 2 ? [...own.filter(o => o !== "Not sure"), "Not sure"] : FIXED_OPTIONS.yes_no;
}

/** `about` is the agenda item (report value) the question was about, so code can count questions per value. */
export type InterviewAnswer = { question: string; answer: string; note?: string | undefined; about?: string | undefined };
export const MAX_QUESTIONS = 12;
export const MAX_QUESTIONS_EXTENDED = 15;
export const MIN_QUESTIONS = 10;
/** About two questions per out-of-range value plus a couple on the complaint, between 10 and 15. */
export const maxQuestions = (agendaLength: number) => Math.min(MAX_QUESTIONS_EXTENDED, Math.max(MIN_QUESTIONS, agendaLength * 2 + 2));
export const QUESTIONS_PER_ITEM = 2;
export const MAX_AGENDA = 8;
export const MAX_COMPLAINT = 500;
/** Longest answer a patient can type in their own words. */
export const MAX_ANSWER = 300;

/** The report the patient just uploaded, summarised in code (values never come from the AI). */
export type FocusItem = { item: string; value: string | null; unit: string | null; range: string | null; direction: "low" | "high" | "abnormal"; critical: boolean };
export type FocusSummary = { id: string; is_lab: boolean; label: string; date: string | null; abnormal: FocusItem[]; impression: string | null };

/** One report value the interview must explore, built in code. `history` describes earlier reports. */
export type AgendaItem = FocusItem & { history: string | null };

const nameKey = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z0-9]/g, "");
const sameName = (a: string, b: string) => { const x = nameKey(a), y = nameKey(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };
const valueText = (v: number | null, raw: string | null) => v != null ? String(v) : raw;
function historyOf(s: Series | undefined, skipDate: string | null): string | null {
  if (!s) return null;
  const pts = s.points.filter(p => p.date !== skipDate);
  if (!pts.length) return null;
  const outside = pts.filter(p => p.direction === "low" || p.direction === "high").length;
  const values = pts.slice(-4).map(p => `${monthLabel(p.date)} ${valueText(p.value, p.value_raw) ?? "?"}${p.direction === "low" ? " (low)" : p.direction === "high" ? " (high)" : ""}`).join(", ");
  return `${outside ? `Outside range in ${outside} earlier report${outside === 1 ? "" : "s"}` : "In range in earlier reports"}: ${values}`;
}

/**
 * The values the interview works through, most important first. With a focus report (just
 * uploaded): its abnormal values, critical first, each with earlier history. Otherwise: the
 * results that opened connected clusters (persistent first), then abnormal record findings.
 */
export function buildAgenda({ focus, clusters, series }: { focus: FocusSummary | null; clusters: ClusterMatch[]; series: Series[] }): AgendaItem[] {
  if (focus) {
    return focus.abnormal.slice(0, MAX_AGENDA).map(f => ({ ...f, history: historyOf(series.find(s => sameName(s.name, f.item)), focus.date) }));
  }
  const items: AgendaItem[] = [];
  const triggers = clusters.flatMap(c => c.triggers.map(t => ({ t, s: c.related.find(r => r.member === t.member)?.series })))
    .sort((a, b) => Number(b.t.persistent) - Number(a.t.persistent) || b.t.outside_count - a.t.outside_count);
  for (const { t, s } of triggers) {
    if (items.some(i => sameName(i.item, t.name))) continue;
    const last = s?.points.at(-1);
    const range = s && last ? (last.ref_low != null && last.ref_high != null ? `${last.ref_low}–${last.ref_high}` : last.ref_low != null ? `≥ ${last.ref_low}` : last.ref_high != null ? `≤ ${last.ref_high}` : null) : null;
    items.push({ item: t.name, value: last ? valueText(last.value, last.value_raw) : null, unit: s?.unit ?? null, range, direction: t.direction, critical: last?.status === "red", history: historyOf(s, last?.date ?? null) });
  }
  for (const c of clusters) for (const e of c.events) {
    if (!e.abnormal || (e.type !== "finding" && e.type !== "condition") || items.some(i => sameName(i.item, e.text))) continue;
    items.push({ item: e.text.slice(0, 120), value: null, unit: null, range: null, direction: "abnormal", critical: false, history: `${monthLabel(e.date)} record` });
  }
  return items.slice(0, MAX_AGENDA);
}

/** How many answered questions were about each agenda item. */
export const answeredAbout = (agenda: AgendaItem[], answers: InterviewAnswer[]) =>
  agenda.map(a => answers.filter(x => x.about && sameName(x.about, a.item)).length);
/** The value the next question must be about: the first one with fewer than two answered questions. */
export function currentTarget(agenda: AgendaItem[], answers: InterviewAnswer[]): AgendaItem | null {
  const counts = answeredAbout(agenda, answers);
  return agenda.find((_, i) => counts[i]! < QUESTIONS_PER_ITEM) ?? null;
}
/** Matches the AI's `about` to an agenda item; anything unknown becomes the code-chosen target. */
export function resolveAbout(about: string | null | undefined, agenda: AgendaItem[], target: AgendaItem | null): AgendaItem | null {
  return (about ? agenda.find(a => sameName(a.item, about)) : undefined) ?? target;
}

export const interviewInputSchema = z.object({
  complaint: z.string().max(MAX_COMPLAINT).nullable(),
  emergency: z.array(z.string()).max(EMERGENCY_SIGNS.length),
  answers: z.array(z.object({ question: z.string().max(300), answer: z.string().max(MAX_ANSWER), note: z.string().max(300).optional(), about: z.string().max(200).optional() })).max(MAX_QUESTIONS_EXTENDED + 2),
  focus_report_id: z.string().uuid().nullable().optional(),
  /** Which person on the account (null or missing = the account holder). */
  member_id: z.string().uuid().nullable().optional(),
});
export type InterviewInput = z.infer<typeof interviewInputSchema>;

// ---- AI output ----

const causeSchema = z.object({ title: z.string(), strength: z.enum(["strong", "moderate", "weak"]), change: z.enum(["new", "up", "down", "same"]) });
export const interviewStepSchema = z.object({
  done: z.boolean(),
  question: z.object({ text: z.string(), why_asking: z.string(), answer_type: z.enum(ANSWER_TYPES), options: z.array(z.string()), about: z.string().nullable().optional() }).nullable(),
  working_causes: z.array(causeSchema),
  result: z.object({
    summary: z.string(),
    value_insights: z.array(z.object({ item: z.string(), meaning: z.string() })),
    likely_causes: z.array(z.object({ title: z.string(), strength: z.enum(["strong", "moderate", "weak"]), evidence_for: z.array(z.string()), evidence_against: z.array(z.string()), what_would_confirm: z.string() })),
    tests_to_upload: z.array(z.object({ test: z.string(), reason: z.string(), kind: z.enum(["lab", "imaging", "procedure"]).optional(), includes: z.array(z.string()).optional() })),
    specialist_to_consider: z.string().nullable(),
    seek_care_sooner_if: z.array(z.string()),
  }).nullable(),
});
export type InterviewStepAi = z.infer<typeof interviewStepSchema>;

export type InterviewStep =
  | { kind: "urgent"; signs: EmergencySign[] }
  | { kind: "question"; text: string; why_asking: string; answer_type: AnswerType; options: string[]; working_causes: z.infer<typeof causeSchema>[]; about: AgendaItem | null; agenda_index: number | null; agenda_total: number }
  | { kind: "done"; working_causes: z.infer<typeof causeSchema>[]; result: Omit<NonNullable<InterviewStepAi["result"]>, "tests_to_upload"> & { tests_to_upload: PanelTest[] }; focus: FocusSummary | null };

export type StepContext = { agenda?: AgendaItem[]; target?: AgendaItem | null; profile?: ProfilePayload | null };

const cleanList = (xs: string[]) => xs.map(cleanHealthText).filter((x): x is string => !!x);

/** Applies the cap, the fixed answer options and the wording filter to the AI's step. */
const QUESTION_START = /^(do|does|did|have|has|had|are|is|was|were|how|when|what|which|where|who|any|can|could|would|will|in|over|since|after|before|during)\b/i;
const TEST_WORDS = /\b(mcv|mch|mchc|rdw|hct|pcv|tlc|wbc|rbc|esr|crp|alt|ast|sgpt|sgot|alp|ggt|tsh|t3|t4|ft3|ft4|hba1c|ldl|hdl|vldl|egfr|bun|inr|psa|ferritin|transferrin|tibc|haemoglobin|hemoglobin|platelet|creatinine|bilirubin|triglyceride|cholesterol|albumin|globulin|eosinophil|neutrophil|lymphocyte|monocyte|basophil|indices|absorption|malabsorption|inflammation|bone marrow|values?|report|result)s?\b/i;
const NUMBER_UNIT = /\d(\.\d+)?\s*(%|fl|pg|g\/dl|mg\/dl|mmol|µ|iu|u\/l|ng|nmol|pmol|cells)|\d+\.\d+/i;
/**
 * Why a question can't be answered by a patient, or null when it can: it must be a question about
 * something they feel or know (symptoms, diet, habits, history), not their test values or causes.
 */
export function unanswerableQuestion(text: string, agenda: { item: string }[] = []): string | null {
  const t = text.trim();
  if (!t.endsWith("?") || !QUESTION_START.test(t)) return "it is not a question";
  if (/^your\b/i.test(t)) return "it is a statement about a result";
  if (NUMBER_UNIT.test(t)) return "it quotes a test value";
  if (TEST_WORDS.test(t)) return "it asks about a test or a medical mechanism";
  const k = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const words = t.split(/[^A-Za-z0-9]+/).map(k).filter(w => w.length >= 2);
  if (agenda.some(a => { const name = k(a.item.replace(/\(.*?\)/g, "")); const abbr = /\(([^)]+)\)/.exec(a.item)?.[1]; return (name.length >= 3 && k(t).includes(name)) || (!!abbr && words.includes(k(abbr))); })) return "it names a test";
  return null;
}
/** Used when the AI keeps asking about values: a symptom question a patient can always answer. */
export const FALLBACK_QUESTION = "Have you noticed any change in how you feel lately, such as tiredness, weakness, aches, or changes in appetite, sleep or weight?";

export function sanitizeStep(raw: InterviewStepAi, answered: number, cap = MAX_QUESTIONS, focus: FocusSummary | null = null, { agenda = [], target = null, profile = null }: StepContext = {}): InterviewStep {
  const working_causes = raw.working_causes.slice(0, 5).flatMap(c => { const t = cleanHealthText(c.title); return t ? [{ ...c, title: t }] : []; });
  const q = raw.question;
  const text = q ? cleanHealthText(q.text) : null;
  if (!raw.done && q && text && answered < cap && !unsuitableQuestion(text, profile)) {
    // Last line of defence: a question about test values is swapped for one about how the patient feels.
    if (unanswerableQuestion(text, agenda)) {
      const about = resolveAbout(q.about, agenda, target);
      const agenda_index = about ? agenda.indexOf(about) : null;
      return { kind: "question", text: FALLBACK_QUESTION, why_asking: cleanHealthText(q.why_asking) ?? "", answer_type: "yes_no", options: optionsFor("yes_no", []), working_causes, about, agenda_index: agenda_index != null && agenda_index >= 0 ? agenda_index : null, agenda_total: agenda.length };
    }
    const about = resolveAbout(q.about, agenda, target);
    const agenda_index = about ? agenda.indexOf(about) : null;
    return { kind: "question", text, why_asking: cleanHealthText(q.why_asking) ?? "", answer_type: q.answer_type, options: optionsFor(q.answer_type, q.options), working_causes, about, agenda_index: agenda_index != null && agenda_index >= 0 ? agenda_index : null, agenda_total: agenda.length };
  }
  const r = raw.result;
  return {
    kind: "done", working_causes, focus,
    result: {
      summary: cleanHealthText(r?.summary) ?? fallbackSummary(r?.likely_causes ?? []),
      value_insights: (r?.value_insights ?? []).slice(0, 10).flatMap(v => { const item = cleanHealthText(v.item); const meaning = cleanHealthText(v.meaning); return item && meaning ? [{ item, meaning }] : []; }),
      likely_causes: (r?.likely_causes ?? []).slice(0, 5).flatMap(c => { const title = cleanHealthText(c.title); const evidence_for = cleanList(c.evidence_for); return title && evidence_for.length ? [{ ...c, title, evidence_for, evidence_against: cleanList(c.evidence_against), what_would_confirm: cleanHealthText(c.what_would_confirm) ?? "" }] : []; }),
      tests_to_upload: groupIntoPanels((r?.tests_to_upload ?? []).slice(0, 10).flatMap(t => { const test = cleanHealthText(t.test); const reason = cleanHealthText(t.reason); return test && reason ? [{ test, reason, kind: t.kind, includes: cleanList(t.includes ?? []) }] : []; })).slice(0, 6),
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
