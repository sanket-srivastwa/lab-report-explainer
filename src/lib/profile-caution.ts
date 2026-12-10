import { ageYears, asksPregnancy, type HealthProfile } from "@/lib/patient-profile";

export type Caution = { id: "child" | "pregnancy"; title: string; text: string };

/**
 * Guardrail: most reference ranges and explanations here are for non-pregnant adults.
 * Code decides from About you when to say so; the AI prompts get the same rule.
 */
export function profileCautions(p: HealthProfile | null, today = new Date()): Caution[] {
  if (!p) return [];
  const age = ageYears(p.dob, today);
  const out: Caution[] = [];
  if (age != null && age < 18) out.push({ id: "child", title: age < 13 ? "Results for a child" : "Results for a teenager",
    text: "Normal ranges for children and teenagers differ from adults, and this app's explanations are written for adults. Please go through these results with a paediatrician." });
  if (asksPregnancy(p.sex, age) && (p.pregnancy === "pregnant" || p.pregnancy === "breastfeeding")) out.push({ id: "pregnancy", title: p.pregnancy === "pregnant" ? "You're pregnant" : "You're breastfeeding",
    text: `Some normal ranges change ${p.pregnancy === "pregnant" ? "in pregnancy" : "while breastfeeding"} (for example thyroid, haemoglobin, blood sugar and liver tests), and the ranges printed on a report may not allow for it. Please check these results with your obstetrician or doctor before acting on them.` });
  return out;
}

/** Added to the AI prompts that see the patient profile. */
export const CAUTION_RULE = `If patient.age_years is under 18, remember adult reference ranges and causes may not apply: say so, prefer causes typical for children, and make specialist_to_consider a paediatrician. If patient.pregnancy is "pregnant" or "breastfeeding", remember thyroid, haemoglobin, blood sugar, liver and other ranges differ, say so where relevant, and name the obstetrician as the doctor to see.`;
