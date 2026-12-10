/**
 * The patient's health profile ("About you"). Stored in Supabase Auth user metadata under
 * `health_profile` (no schema change); read only through readProfile so old or partial
 * metadata is tolerated. Sex, date of birth, height and weight are required once.
 */
import { z } from "zod";

export const SEX_OPTIONS = [{ id: "female", label: "Female" }, { id: "male", label: "Male" }, { id: "prefer_not", label: "Prefer not to say" }] as const;
export const PREGNANCY_OPTIONS = [{ id: "no", label: "Not pregnant" }, { id: "pregnant", label: "Pregnant" }, { id: "breastfeeding", label: "Breastfeeding" }, { id: "prefer_not", label: "Prefer not to say" }] as const;
export const SMOKING_OPTIONS = [{ id: "never", label: "Never" }, { id: "former", label: "Used to" }, { id: "current", label: "Yes, currently" }] as const;
export const ALCOHOL_OPTIONS = [{ id: "none", label: "None" }, { id: "occasional", label: "Occasionally" }, { id: "regular", label: "Regularly" }] as const;
export const CONDITION_CHIPS = ["Diabetes", "High blood pressure", "Thyroid problem", "Asthma", "PCOS", "Heart disease", "Kidney disease"] as const;
export const FAMILY_CHIPS = ["Diabetes", "Heart disease", "Thyroid problem", "Anaemia", "Cancer", "Kidney disease"] as const;
export const MAX_TEXT = 300;

const ids = <T extends readonly { id: string }[]>(o: T) => o.map(x => x.id) as [T[number]["id"], ...T[number]["id"][]];
const text = z.string().trim().max(MAX_TEXT);
const chips = (allowed: readonly string[]) => z.array(z.string()).max(allowed.length).transform(xs => [...new Set(xs.filter(x => allowed.includes(x)))]);

export const healthProfileSchema = z.object({
  sex: z.enum(ids(SEX_OPTIONS)),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter your date of birth."),
  height_cm: z.number().min(40, "Height looks too small.").max(250, "Height looks too large."),
  weight_kg: z.number().min(2, "Weight looks too small.").max(300, "Weight looks too large."),
  pregnancy: z.enum(ids(PREGNANCY_OPTIONS)).nullable().default(null),
  conditions: chips(CONDITION_CHIPS).default([]),
  conditions_other: text.default(""),
  no_conditions: z.boolean().default(false),
  allergies: text.default(""),
  no_allergies: z.boolean().default(false),
  medicines: text.default(""),
  no_medicines: z.boolean().default(false),
  smoking: z.enum(ids(SMOKING_OPTIONS)).nullable().default(null),
  alcohol: z.enum(ids(ALCOHOL_OPTIONS)).nullable().default(null),
  family_history: chips(FAMILY_CHIPS).default([]),
}).superRefine((p, ctx) => {
  const age = ageYears(p.dob);
  if (age == null || age < 0 || age > 120) ctx.addIssue({ code: "custom", path: ["dob"], message: "Enter a real date of birth in the past." });
});
export type HealthProfile = z.infer<typeof healthProfileSchema>;

/** Whole years on `today` (UTC), or null for an invalid date. */
export function ageYears(dob: string, today = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const born = new Date(Date.UTC(y, mo - 1, d));
  if (born.getUTCFullYear() !== y || born.getUTCMonth() !== mo - 1 || born.getUTCDate() !== d || born > today) return null;
  let age = today.getUTCFullYear() - y;
  if (today.getUTCMonth() < mo - 1 || (today.getUTCMonth() === mo - 1 && today.getUTCDate() < d)) age -= 1;
  return age;
}
export type AgeGroup = "child" | "teen" | "adult" | "senior";
export const ageGroup = (age: number): AgeGroup => age < 13 ? "child" : age < 18 ? "teen" : age < 65 ? "adult" : "senior";
export const AGE_GROUP_LABEL: Record<AgeGroup, string> = { child: "Child", teen: "Teenager", adult: "Adult", senior: "Senior citizen" };
export const bmi = (heightCm: number, weightKg: number) => Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10;
export const bmiLabel = (b: number) => b < 18.5 ? "below the healthy range" : b < 25 ? "in the healthy range" : b < 30 ? "above the healthy range" : "well above the healthy range";
/** Pregnancy is asked only where it can apply. */
export const asksPregnancy = (sex: string | null | undefined, age: number | null) => sex === "female" && age != null && age >= 12 && age <= 55;

/** The saved profile, or null when it is missing or incomplete (then the About-you step is shown). */
export function readProfile(metadata: Record<string, unknown> | null | undefined): HealthProfile | null {
  const r = healthProfileSchema.safeParse(metadata?.["health_profile"]);
  return r.success ? r.data : null;
}
export const profileComplete = (metadata: Record<string, unknown> | null | undefined) => readProfile(metadata) !== null;

/** What the AI sees: age instead of the birth date, and only answered fields. */
export function profilePayload(p: HealthProfile | null, today = new Date()) {
  if (!p) return null;
  const age = ageYears(p.dob, today);
  const list = (none: boolean, chosen: string[], other = "") => none ? "none" : [...chosen, ...(other ? [other] : [])].join("; ") || null;
  return {
    sex: p.sex === "prefer_not" ? "not stated" : p.sex,
    age_years: age, age_group: age == null ? null : ageGroup(age),
    height_cm: p.height_cm, weight_kg: p.weight_kg, bmi: bmi(p.height_cm, p.weight_kg),
    pregnancy: asksPregnancy(p.sex, age) ? p.pregnancy : null,
    known_conditions: list(p.no_conditions, p.conditions, p.conditions_other),
    allergies: list(p.no_allergies, [], p.allergies),
    regular_medicines: list(p.no_medicines, [], p.medicines),
    smoking: p.smoking, alcohol: p.alcohol,
    family_history: p.family_history.length ? p.family_history.join("; ") : null,
  };
}
export type ProfilePayload = NonNullable<ReturnType<typeof profilePayload>>;

/** Short "About you" lines for printed reports, written by code. */
export function profileLines(p: HealthProfile | null, today = new Date()): { label: string; value: string }[] {
  const x = profilePayload(p, today);
  if (!x) return [];
  const lines = [
    { label: "Sex", value: x.sex === "not stated" ? "Not stated" : x.sex === "female" ? "Female" : "Male" },
    { label: "Age", value: x.age_years == null ? "—" : `${x.age_years} years` },
    { label: "Height / weight", value: `${x.height_cm} cm · ${x.weight_kg} kg (BMI ${x.bmi})` },
  ];
  if (x.pregnancy && x.pregnancy !== "no" && x.pregnancy !== "prefer_not") lines.push({ label: "Pregnancy", value: x.pregnancy === "pregnant" ? "Pregnant" : "Breastfeeding" });
  if (x.known_conditions) lines.push({ label: "Health conditions", value: x.known_conditions === "none" ? "None" : x.known_conditions });
  if (x.allergies) lines.push({ label: "Allergies", value: x.allergies === "none" ? "None known" : x.allergies });
  if (x.regular_medicines) lines.push({ label: "Regular medicines", value: x.regular_medicines === "none" ? "None" : x.regular_medicines });
  if (x.family_history) lines.push({ label: "Family history", value: x.family_history });
  return lines;
}

/** Questions about periods or pregnancy make no sense for men or young children. */
const PERIOD_WORDS = /\b(periods?|menstrua\w*|pregnan\w*|menopaus\w*|miscarriage|cycle length)\b/i;
export function unsuitableQuestion(question: string, p: ProfilePayload | null): boolean {
  if (!p || !PERIOD_WORDS.test(question)) return false;
  if (p.sex === "male") return true;
  return p.age_years != null && p.age_years < 10;
}
