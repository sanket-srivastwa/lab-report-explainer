import { describe, expect, it } from "vitest";
import { chatInputSchema, chatUrgentSigns, cleanChatText, doctorRequest, OFF_TOPIC_REPLY, reportIdFromPath, sanitizeChat, UNSAFE_REPLY, type ChatContext, type ChatReplyAi } from "@/lib/health-chat";
import { toMessages } from "@/components/health-chat";

const R1 = "11111111-1111-1111-1111-111111111111";
const R2 = "22222222-2222-2222-2222-222222222222";
const ctx: ChatContext = {
  reports: [{ id: R1, label: "Thyrocare CBC", date: "2026-03-10", is_lab: true }, { id: R2, label: "Ultrasound abdomen", date: "2026-05-02", is_lab: false }],
  tests: [{ key: "haemoglobin", name: "Haemoglobin" }, { key: "tsh", name: "TSH" }],
};
const ai = (o: Partial<ChatReplyAi>): ChatReplyAi => ({ topic: "report", reply: "Your haemoglobin was 11.2 g/dL in March, a little below range.", navigate: null, suggestions: [], tests_to_upload: [], ...o });

describe("Ask chat: code decides what the agent may do", () => {
  it("stops for red flags before any AI call, but not for negated ones", () => {
    expect(chatUrgentSigns("I have chest pain since morning")).toContain("chest_pain");
    expect(chatUrgentSigns("I passed out at work")).toContain("faint");
    expect(chatUrgentSigns("no chest pain, just tired")).toEqual([]);
    expect(chatUrgentSigns("What does MCV mean?")).toEqual([]);
  });

  it("gives a fixed reply and no actions for off-topic questions", () => {
    const t = sanitizeChat(ai({ topic: "off_topic", reply: "Here is your Python code…", navigate: { type: "open_report", report_id: R1 } }), ctx, "write me a python script");
    expect(t).toMatchObject({ reply: OFF_TOPIC_REPLY, off_topic: true, navigate: null, actions: [] });
  });

  it("keeps only actions that point at the user's own reports and tests", () => {
    const t = sanitizeChat(ai({ suggestions: [
      { type: "open_report", report_id: R1 }, { type: "open_report", report_id: "99999999-9999-9999-9999-999999999999" },
      { type: "open_trend", test: "Haemoglobin" }, { type: "open_trend", test: "Ferritin" },
    ] }), ctx, "Why is my haemoglobin low?");
    expect(t.actions.map(a => a.kind)).toEqual(["open_report", "open_trend"]);
    expect(t.actions[0]).toMatchObject({ report_id: R1, is_lab: true, label: "Open Thyrocare CBC, Mar 2026" });
    expect(t.actions[1]).toMatchObject({ test_key: "haemoglobin" });
  });

  it("opens a page only when the user asked to go there; otherwise offers a button", () => {
    const asked = sanitizeChat(ai({ navigate: { type: "open_trend", test: "tsh" } }), ctx, "Show my TSH over time");
    expect(asked.navigate).toMatchObject({ kind: "open_trend", test_key: "tsh" });
    const notAsked = sanitizeChat(ai({ navigate: { type: "open_trend", test: "tsh" } }), ctx, "Is my TSH normal?");
    expect(notAsked.navigate).toBeNull();
    expect(notAsked.actions[0]).toMatchObject({ kind: "open_trend", test_key: "tsh" });
  });

  it("always opens the doctor search for a doctor request, with the right specialist", () => {
    const t = sanitizeChat(ai({ reply: "An endocrinologist looks after thyroid problems." }), ctx, "Find me a thyroid specialist near me");
    expect(t.navigate).toMatchObject({ kind: "find_doctor", specialties: ["Endocrinologist", "General physician"] });
    const gp = sanitizeChat(ai({}), ctx, "I need a doctor nearby");
    expect(gp.navigate).toMatchObject({ kind: "find_doctor", specialties: ["General physician"] });
  });

  it("recognises doctor requests but not mentions of the user's own doctor", () => {
    for (const s of ["Which doctor should I see for this?", "find a cardiologist", "Suggest a good hospital near me", "I want to consult a dermatologist"]) expect(doctorRequest(s), s).toBe(true);
    for (const s of ["My doctor said I need to repeat the test", "What does haemoglobin mean?", "Is my sugar high?"]) expect(doctorRequest(s), s).toBe(false);
    expect(doctorRequest("I want to see a different doctor")).toBe(true);
  });

  it("prefills a symptom check with the patient's words", () => {
    const t = sanitizeChat(ai({ navigate: { type: "start_symptom_check", complaint: "Tired and breathless on stairs" } }), ctx, "Start a symptom check, I'm tired and breathless on stairs");
    expect(t.navigate).toMatchObject({ kind: "start_symptom_check", complaint: "Tired and breathless on stairs" });
  });

  it("drops diagnoses, doses and prescribing, and falls back when nothing is left", () => {
    expect(cleanChatText("Your TSH is high. You have hypothyroidism. Ask your doctor about it.")).toBe("Your TSH is high. Ask your doctor about it.");
    expect(cleanChatText("Take 50 mcg daily.")).toBeNull();
    expect(cleanChatText("You should stop your thyroid tablets.")).toBeNull();
    expect(cleanChatText("This is definitely anaemia.")).toBeNull();
    expect(cleanChatText("Metformin in your prescription is commonly used for diabetes.")).toBe("Metformin in your prescription is commonly used for diabetes.");
    expect(cleanChatText("- Haemoglobin: low\n- MCV: normal")).toBe("- Haemoglobin: low\n- MCV: normal");
    expect(sanitizeChat(ai({ reply: "Start taking iron tablets. Take 65 mg a day." }), ctx, "what should I take?").reply).toBe(UNSAFE_REPLY);
  });

  it("caps buttons and suggested tests", () => {
    const t = sanitizeChat(ai({
      suggestions: [{ type: "open_report", report_id: R1 }, { type: "open_report", report_id: R2 }, { type: "open_trend", test: "tsh" }, { type: "open_trend", test: "haemoglobin" }],
      tests_to_upload: [{ test: "Iron studies", reason: "to check iron stores" }, { test: "Vitamin B12", reason: "" }, { test: "Folate", reason: "" }, { test: "Reticulocyte count", reason: "" }],
    }), ctx, "what next?");
    expect(t.actions).toHaveLength(3);
    expect(t.tests_to_upload.map(x => x.test)).toEqual(["Iron studies", "Vitamin B12", "Folate"]);
  });

  it("reads the open report from the page path", () => {
    expect(reportIdFromPath(`/reports/${R1}`)).toBe(R1);
    expect(reportIdFromPath(`/records/${R2}`)).toBe(R2);
    expect(reportIdFromPath("/trends")).toBeNull();
  });

  it("accepts only a conversation ending with the user's message, within limits", () => {
    expect(() => chatInputSchema.parse({ messages: [{ role: "assistant", text: "hi" }] })).toThrow();
    expect(() => chatInputSchema.parse({ messages: [{ role: "user", text: "x".repeat(1001) }] })).toThrow();
    const many = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? "assistant" as const : "user" as const, text: `m${i}` }));
    expect(chatInputSchema.parse({ messages: [...many, { role: "user", text: "last" }] }).messages).toHaveLength(12);
    expect(toMessages([{ role: "user", text: "a" }, { role: "error", text: "oops" }, { role: "assistant", turn: { kind: "urgent", signs: ["faint"] } }])).toEqual([
      { role: "user", text: "a" }, { role: "assistant", text: "Urgent-care advice was shown." }]);
  });
});
