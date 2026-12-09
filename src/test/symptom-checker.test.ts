import { describe, expect, it } from "vitest";
import { FIXED_OPTIONS, insightFor, interviewInputSchema, MAX_QUESTIONS, MAX_QUESTIONS_EXTENDED, maxQuestions, optionsFor, redFlagsInAnswer, redFlagsInText, sanitizeStep, urgentSigns, type InterviewStepAi } from "@/lib/symptom-checker";

describe("red flags (decided in code)", () => {
  it("finds emergency symptoms in free text", () => {
    expect(redFlagsInText("I have had chest pain since this morning")).toEqual(["chest_pain"]);
    expect(redFlagsInText("Noticed black tarry stools twice")).toEqual(["gi_bleed"]);
    expect(redFlagsInText("I passed out at work yesterday")).toEqual(["faint"]);
    expect(redFlagsInText("sometimes I think about ending it, I want to kill myself")).toEqual(["self_harm"]);
  });
  it("ignores simple negations and everyday symptoms", () => {
    expect(redFlagsInText("No chest pain, just tired")).toEqual([]);
    expect(redFlagsInText("I don't have blood in my stool")).toEqual([]);
    expect(redFlagsInText("I feel faint when I stand up quickly")).toEqual([]);
    expect(redFlagsInText("Tired all the time and short of breath on stairs")).toEqual([]);
  });
  it("raises a flag when a red-flag question is answered yes, but not when answered no", () => {
    expect(redFlagsInAnswer({ question: "Have you noticed black or tarry stools?", answer: "Yes" })).toEqual(["gi_bleed"]);
    expect(redFlagsInAnswer({ question: "Have you noticed black or tarry stools?", answer: "Sometimes" })).toEqual(["gi_bleed"]);
    expect(redFlagsInAnswer({ question: "Have you noticed black or tarry stools?", answer: "No" })).toEqual([]);
    expect(redFlagsInAnswer({ question: "Do you feel more tired than usual?", answer: "No", note: "but I fainted last week" })).toEqual(["faint"]);
  });
  it("combines the emergency screen, complaint and answers before any AI call", () => {
    expect(urgentSigns({ complaint: null, emergency: ["stroke", "made_up"], answers: [] })).toEqual(["stroke"]);
    expect(urgentSigns({ complaint: "Tired", emergency: [], answers: [{ question: "Do you get chest pain on exertion?", answer: "Often" }] })).toEqual(["chest_pain"]);
    expect(urgentSigns({ complaint: "Tired for months", emergency: [], answers: [{ question: "Do you crave ice?", answer: "Yes" }] })).toEqual([]);
  });
  it("rejects oversized input", () => {
    expect(interviewInputSchema.safeParse({ complaint: "x".repeat(501), emergency: [], answers: [] }).success).toBe(false);
    expect(interviewInputSchema.safeParse({ complaint: null, emergency: [], answers: Array.from({ length: MAX_QUESTIONS_EXTENDED + 3 }, () => ({ question: "q", answer: "Yes" })) }).success).toBe(false);
  });
});

describe("answer options", () => {
  it("uses fixed options for standard answer types and caps AI choices with Not sure last", () => {
    expect(optionsFor("duration", ["ignored"])).toEqual(FIXED_OPTIONS.duration);
    expect(optionsFor("choice", ["After meals", "At night", "Not sure", "After meals"])).toEqual(["After meals", "At night", "Not sure"]);
    expect(optionsFor("choice", ["Only one"])).toEqual(FIXED_OPTIONS.yes_no);
  });
});

describe("interview step sanitising", () => {
  const causes = [{ title: "Iron deficiency", strength: "moderate" as const, change: "up" as const }];
  const ask: InterviewStepAi = { done: false, question: { text: "Have your periods been heavier than usual?", why_asking: "Heavy periods are a common source of iron loss.", answer_type: "yes_no", options: [] }, working_causes: causes, result: null };

  it("returns the next question with code-owned options", () => {
    const step = sanitizeStep(ask, 3);
    expect(step.kind).toBe("question");
    if (step.kind === "question") expect(step.options).toEqual(FIXED_OPTIONS.yes_no);
  });
  it("forces a result once the question cap is reached", () => {
    expect(sanitizeStep(ask, MAX_QUESTIONS).kind).toBe("done");
  });
  it("drops definitive or treatment wording from the result", () => {
    const step = sanitizeStep({ done: true, question: null, working_causes: causes, result: {
      summary: "Iron deficiency is the most likely cause. You have anaemia.",
      value_insights: [{ item: "Haemoglobin", meaning: "Low haemoglobin fits with your tiredness on stairs." }, { item: "Ferritin", meaning: "Take iron tablets." }],
      likely_causes: [{ title: "Iron deficiency", strength: "strong", evidence_for: ["Ferritin 8 ng/mL in Dec 2026.", "Take iron tablets."], evidence_against: [], what_would_confirm: "Repeat iron studies." }],
      tests_to_upload: [{ test: "Iron studies", reason: "Confirms iron stores." }], specialist_to_consider: "General physician", seek_care_sooner_if: ["You feel breathless at rest."],
    } }, 7);
    expect(step.kind).toBe("done");
    if (step.kind !== "done") return;
    expect(step.result.summary).toBe("Iron deficiency is the most likely cause.");
    expect(step.result.likely_causes[0]?.evidence_for).toEqual(["Ferritin 8 ng/mL in Dec 2026."]);
    expect(step.result.value_insights).toEqual([{ item: "Haemoglobin", meaning: "Low haemoglobin fits with your tiredness on stairs." }]);
  });
});

describe("report-focused interview", () => {
  const id = "3f1c2a54-7b8e-4c2d-9a10-2b3c4d5e6f70";
  it("accepts the uploaded report's id and rejects anything that isn't a uuid", () => {
    expect(interviewInputSchema.safeParse({ complaint: null, emergency: [], answers: [], focus_report_id: id }).success).toBe(true);
    expect(interviewInputSchema.safeParse({ complaint: null, emergency: [], answers: [], focus_report_id: "../other" }).success).toBe(false);
  });
  it("gives reports with many abnormal values a few more questions", () => {
    expect(maxQuestions(0)).toBe(10);
    expect(maxQuestions(5)).toBe(12);
    expect(maxQuestions(7)).toBe(MAX_QUESTIONS_EXTENDED);
  });
  it("keeps asking up to the raised cap and finishes at it", () => {
    const ask: InterviewStepAi = { done: false, question: { text: "Do you feel cold when others don't?", why_asking: "Helps with the thyroid result.", answer_type: "yes_no", options: [] }, working_causes: [], result: null };
    expect(sanitizeStep(ask, 13, MAX_QUESTIONS_EXTENDED).kind).toBe("question");
    expect(sanitizeStep(ask, MAX_QUESTIONS_EXTENDED, MAX_QUESTIONS_EXTENDED).kind).toBe("done");
  });
  it("matches the AI's value explanations to report items by name", () => {
    const hb = { item: "Haemoglobin (Hb)", value: "10.4", unit: "g/dL", range: "12–15.5", direction: "low" as const, critical: false };
    expect(insightFor(hb, [{ item: "Haemoglobin", meaning: "Fits with tiredness." }])?.meaning).toBe("Fits with tiredness.");
    expect(insightFor(hb, [{ item: "TSH", meaning: "x" }])).toBeUndefined();
  });
});

describe("typed answers", () => {
  it("are checked for red flags like any free text", () => {
    expect(redFlagsInAnswer({ question: "Anything else?", answer: "I passed out on the stairs yesterday" })).toEqual(["faint"]);
    expect(redFlagsInAnswer({ question: "Any chest pain?", answer: "No" })).toEqual([]);
  });
});
