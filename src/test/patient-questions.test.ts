import { describe, expect, it } from "vitest";
import { FALLBACK_QUESTION, sanitizeStep, unanswerableQuestion } from "@/lib/symptom-checker";

const agenda = [{ item: "Mean Corpuscular Volume (MCV)" }, { item: "Haemoglobin" }];

describe("Questions a patient can answer", () => {
  it("rejects statements, test values, test names and mechanisms", () => {
    expect(unanswerableQuestion("Your MCV is 86.", agenda)).not.toBeNull();
    expect(unanswerableQuestion("Is your MCV low because of poor absorption?", agenda)).not.toBeNull();
    expect(unanswerableQuestion("Do you think the 86.3 fL value is related to diet?", agenda)).not.toBeNull();
    expect(unanswerableQuestion("Do you have chronic inflammation?", agenda)).not.toBeNull();
    expect(unanswerableQuestion("Has your haemoglobin been low before?", agenda)).not.toBeNull();
  });
  it("accepts symptom, diet, habit and history questions", () => {
    for (const q of ["Do you feel tired or out of breath on stairs more than before?", "Do you eat meat, fish or eggs most weeks?", "Have your periods been heavy or long?", "How long have you felt this way?", "Any numbness or tingling in your hands or feet?", "Have your energy levels dropped lately?"])
      expect(unanswerableQuestion(q, agenda)).toBeNull();
  });
  it("swaps an unanswerable question for one about how the patient feels", () => {
    const step = sanitizeStep({ done: false, question: { text: "Your MCV is 86.", why_asking: "Your MCV is 86.3 fL, below range.", answer_type: "yes_no", options: [], about: null }, working_causes: [], result: null } as never, 0, 10, null, { agenda: agenda as never });
    expect(step.kind).toBe("question");
    if (step.kind === "question") { expect(step.text).toBe(FALLBACK_QUESTION); expect(step.why_asking).toMatch(/86.3/); }
  });
});
