import { describe, expect, it } from "vitest";
import { cleanText, sanitizeInsights } from "@/lib/insights";

const base = { headline: "Most results are within range.", urgent_note: null, patterns: [], possible_explanations: [], tests_to_discuss: [], changes_since_last_report: null, general_lifestyle_ideas: [], questions_for_doctor: [], seek_care_sooner_if: [], limits: "x" };

describe("insights wording rules", () => {
  it("drops sentences mentioning diagnosis or 'you have'", () => {
    expect(cleanText("This may be associated with low iron. You have anaemia. This is a diagnosis.")).toBe("This may be associated with low iron.");
  });
  it("drops medicine and dose mentions but keeps lab units", () => {
    expect(cleanText("LDL was 160 mg/dL. Consider a supplement. Take 500 mg daily.")).toBe("LDL was 160 mg/dL.");
  });
  it("drops better/worse comparisons", () => {
    expect(cleanText("Your glucose got worse.")).toBeNull();
  });
  it("caps explanations at 3 and tests at 4", () => {
    const pe = Array.from({ length: 5 }, (_, i) => ({ title: `T${i}`, confidence: "low" as const, based_on: ["a"], why_it_may_apply: "May be associated with diet.", what_would_help_clarify: "A repeat test." }));
    const tt = Array.from({ length: 6 }, (_, i) => ({ test: `t${i}`, reason: "Worth discussing with your doctor." }));
    const out = sanitizeInsights({ ...base, possible_explanations: pe, tests_to_discuss: tt });
    expect(out.possible_explanations).toHaveLength(3);
    expect(out.tests_to_discuss).toHaveLength(4);
  });
});
