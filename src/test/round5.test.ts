import { describe, expect, it } from "vitest";
import { ageGroup, ageYears, healthProfileSchema, profileComplete, profileLines, profilePayload, readProfile, unsuitableQuestion } from "@/lib/patient-profile";
import { groupIntoPanels } from "@/lib/test-panels";
import { buildAgenda, currentTarget, maxQuestions, sanitizeStep, type AgendaItem, type FocusSummary, type InterviewStepAi } from "@/lib/symptom-checker";
import { healthPicturePayload } from "@/lib/health-picture";
import type { TrendRow } from "@/lib/trends-presentation";

const today = new Date("2026-12-09T00:00:00Z");
const profile = { sex: "female", dob: "1990-06-15", height_cm: 160, weight_kg: 64 };

describe("health profile", () => {
  it("requires sex, date of birth, height and weight, and tolerates missing metadata", () => {
    expect(profileComplete({ health_profile: profile })).toBe(true);
    expect(profileComplete({ health_profile: { ...profile, weight_kg: undefined } })).toBe(false);
    expect(profileComplete({ display_name: "A" })).toBe(false);
    expect(profileComplete(null)).toBe(false);
  });
  it("rejects impossible dates and sizes", () => {
    expect(healthProfileSchema.safeParse({ ...profile, dob: "2999-01-01" }).success).toBe(false);
    expect(healthProfileSchema.safeParse({ ...profile, dob: "2001-02-30" }).success).toBe(false);
    expect(healthProfileSchema.safeParse({ ...profile, height_cm: 900 }).success).toBe(false);
  });
  it("works out age and age group on a given day", () => {
    expect(ageYears("1990-12-10", today)).toBe(35);
    expect(ageYears("1990-12-09", today)).toBe(36);
    expect([5, 15, 40, 70].map(ageGroup)).toEqual(["child", "teen", "adult", "senior"]);
  });
  it("sends age, not the birth date, and only asks pregnancy where it applies", () => {
    const p = profilePayload(readProfile({ health_profile: { ...profile, pregnancy: "pregnant", conditions: ["Diabetes", "Made up"], no_allergies: true } }), today)!;
    expect(p).toMatchObject({ sex: "female", age_years: 36, age_group: "adult", bmi: 25, pregnancy: "pregnant", known_conditions: "Diabetes", allergies: "none" });
    expect(JSON.stringify(p)).not.toContain("1990");
    expect(profilePayload(readProfile({ health_profile: { ...profile, sex: "male", pregnancy: "pregnant" } }), today)!.pregnancy).toBeNull();
    expect(profileLines(readProfile({ health_profile: profile }), today).map(l => l.label)).toEqual(["Sex", "Age", "Height / weight"]);
  });
  it("flags period and pregnancy questions for men and young children", () => {
    const man = profilePayload(readProfile({ health_profile: { ...profile, sex: "male" } }), today);
    const woman = profilePayload(readProfile({ health_profile: profile }), today);
    expect(unsuitableQuestion("Have your periods been heavier than usual?", man)).toBe(true);
    expect(unsuitableQuestion("Have your periods been heavier than usual?", woman)).toBe(false);
    expect(unsuitableQuestion("Do you feel tired on stairs?", man)).toBe(false);
  });
});

describe("test panels", () => {
  it("prescribes the umbrella test and lists what it includes", () => {
    const out = groupIntoPanels([
      { test: "MCV (red cell size)", reason: "Size of red cells." }, { test: "RDW", reason: "Variation." },
      { test: "Ferritin", reason: "Iron stores." }, { test: "TIBC", reason: "Binding." },
      { test: "Ultrasound abdomen", reason: "Looks at the liver.", includes: ["Liver size and texture"] },
      { test: "Upper GI endoscopy", reason: "Checks for bleeding." }, { test: "CBC", reason: "dup" },
    ]);
    expect(out.map(t => [t.name, t.kind, t.includes])).toEqual([
      ["Complete Blood Count (CBC)", "lab", ["MCV (red cell size)", "RDW"]],
      ["Iron studies", "lab", ["Ferritin", "TIBC"]],
      ["Ultrasound abdomen", "imaging", ["Liver size and texture"]],
      ["Upper GI endoscopy", "procedure", []],
    ]);
  });
});

describe("question agenda", () => {
  const focus: FocusSummary = { id: "r1", is_lab: true, label: "City Lab", date: "2026-07-01", impression: null, abnormal: [
    { item: "TSH", value: "6.1", unit: "mIU/L", range: "0.4–4.0", direction: "high", critical: false },
    { item: "Haemoglobin", value: "6.9", unit: "g/dL", range: "12–15.5", direction: "low", critical: true },
  ] };
  const row = (test: string, date: string, v: number, low: number, high: number): TrendRow => ({ id: `${test}${date}`, report_id: date, test_key: test.toLowerCase(), test_name: test, value_numeric: v, value_raw: String(v), unit: "g/dL", ref_low: low, ref_high: high, status: v < low ? "yellow" : "green", trend: null, reports: { report_date: date, created_at: `${date}T00:00:00Z` } });
  const rows = [row("Haemoglobin", "2026-03-01", 11.8, 12, 15.5), row("Haemoglobin", "2026-07-01", 12.4, 12.5, 15.5)];

  it("uses the focus report's abnormal values, keeping code order, with earlier history", () => {
    const { clusters, series } = healthPicturePayload(rows);
    const agenda = buildAgenda({ focus: { ...focus, abnormal: [focus.abnormal[1]!, focus.abnormal[0]!] }, clusters, series });
    expect(agenda.map(a => a.item)).toEqual(["Haemoglobin", "TSH"]);
    expect(agenda[0]!.history).toContain("Mar 2026 11.8 (low)");
  });
  it("without a focus report, uses results that opened clusters", () => {
    const { clusters, series } = healthPicturePayload(rows);
    const agenda = buildAgenda({ focus: null, clusters, series });
    expect(agenda[0]).toMatchObject({ item: "Haemoglobin", value: "12.4", direction: "low" });
    expect(agenda[0]!.history).toContain("Outside range in 1 earlier report");
  });
  it("targets each value for two questions, then moves on", () => {
    const agenda = buildAgenda({ focus, clusters: [], series: [] });
    expect(currentTarget(agenda, [])?.item).toBe("TSH");
    const two = [{ question: "a", answer: "Yes", about: "TSH" }, { question: "b", answer: "No", about: "TSH" }];
    expect(currentTarget(agenda, two)?.item).toBe("Haemoglobin");
    expect(maxQuestions(0)).toBe(10);
    expect(maxQuestions(8)).toBe(15);
  });
  it("shows the code's value, not an AI-invented one, and drops unsuitable questions", () => {
    const agenda: AgendaItem[] = buildAgenda({ focus, clusters: [], series: [] });
    const raw: InterviewStepAi = { done: false, question: { text: "Do you feel cold when others don't?", why_asking: "Your TSH is 6.1.", answer_type: "yes_no", options: [], about: "Made-up value" }, working_causes: [], result: null };
    const step = sanitizeStep(raw, 0, 12, null, { agenda, target: agenda[0]! });
    expect(step.kind === "question" && step.about?.value).toBe("6.1");
    expect(step.kind === "question" && step.agenda_index).toBe(0);
    const man = profilePayload(readProfile({ health_profile: { ...profile, sex: "male" } }), today);
    const periods = { ...raw, question: { ...raw.question!, text: "Have your periods been heavy?" } };
    expect(sanitizeStep(periods, 3, 12, null, { agenda, profile: man }).kind).toBe("done");
  });
});
