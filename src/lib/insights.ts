import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";

export const insightsSchema = z.object({
  headline: z.string(),
  urgent_note: z.string().nullable(),
  patterns: z.array(z.object({ title: z.string(), tests_involved: z.array(z.string()), explanation: z.string() })),
  possible_explanations: z.array(z.object({ title: z.string(), confidence: z.enum(["low", "moderate"]), based_on: z.array(z.string()), why_it_may_apply: z.string(), what_would_help_clarify: z.string() })),
  tests_to_discuss: z.array(z.object({ test: z.string(), reason: z.string() })),
  changes_since_last_report: z.string().nullable(),
  general_lifestyle_ideas: z.array(z.string()),
  questions_for_doctor: z.array(z.string()),
  seek_care_sooner_if: z.array(z.string()),
  limits: z.string(),
});
export type Insights = z.infer<typeof insightsSchema> & { stale?: boolean };

// Sentences that break the wording rules are dropped, never shown.
const BANNED = [/\bdiagnos\w*/i, /\byou have\b/i, /\bbetter\b/i, /\bworse\b/i, /\b\d+(\.\d+)?\s?(mg|mcg|µg|iu|g)\b(?!\s*\/)/i, /\b(prescri\w*|dose|dosage|supplement\w*|medication|medicine|tablet|pill)s?\b/i];
export const breaksWordingRules = (s: string) => BANNED.some(r => r.test(s));
export function cleanText(s: string | null) {
  if (!s) return null;
  const kept = (s.match(/[^.!?]+[.!?]*/g) ?? [s]).filter(p => !breaksWordingRules(p)).join("").trim();
  return kept || null;
}
const cleanList = (xs: string[]) => xs.map(cleanText).filter((x): x is string => !!x);

export function sanitizeInsights(raw: z.infer<typeof insightsSchema>): Insights {
  return {
    headline: cleanText(raw.headline) ?? "Here are some patterns across your results to discuss with your doctor.",
    urgent_note: cleanText(raw.urgent_note),
    patterns: raw.patterns.flatMap(p => { const e = cleanText(p.explanation); const t = cleanText(p.title); return e && t ? [{ ...p, title: t, explanation: e }] : []; }),
    possible_explanations: raw.possible_explanations.slice(0, 3).flatMap(p => { const t = cleanText(p.title); const w = cleanText(p.why_it_may_apply); return t && w ? [{ ...p, title: t, why_it_may_apply: w, what_would_help_clarify: cleanText(p.what_would_help_clarify) ?? "" }] : []; }),
    tests_to_discuss: raw.tests_to_discuss.slice(0, 4).flatMap(t => { const r = cleanText(t.reason); return r ? [{ ...t, reason: r }] : []; }),
    changes_since_last_report: cleanText(raw.changes_since_last_report),
    general_lifestyle_ideas: cleanList(raw.general_lifestyle_ideas),
    questions_for_doctor: cleanList(raw.questions_for_doctor),
    seek_care_sooner_if: cleanList(raw.seek_care_sooner_if),
    limits: "These are possible explanations based only on your lab values; a doctor must confirm them.",
  };
}

export function parseInsights(j: Json | null | undefined): Insights | null {
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  const r = insightsSchema.safeParse(j);
  return r.success ? { ...r.data, stale: j["stale"] === true } : null;
}
