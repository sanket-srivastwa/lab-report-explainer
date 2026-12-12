import { describe, expect, it } from "vitest";
import { checkSamePerson, mismatchText, readReportNames, sameName } from "@/lib/same-person";
import { detectionSchema } from "@/lib/detect-record";

const holder = { names: ["Vikram Choudhary"], sex: "male" as const, age_years: 34 };
const p = (name: string | null, sex: "male" | "female" | null = null, age_years: number | null = null) => ({ name, sex, age_years });

describe("Same person guardrail", () => {
  it("accepts the same name with titles, initials, spelling variants and other order", () => {
    for (const n of ["Mr. VIKRAM CHAUDHARI", "Vikram C", "Choudhary Vikram", "V. Choudhary", "Vikram Kumar Choudhary", "vikram", "MR VIKRAM CHOUDHARY S/O RAMESH CHOUDHARY"])
      expect(sameName(n, "Vikram Choudhary"), n).toBe(true);
  });
  it("rejects a different person, even with the same surname", () => {
    for (const n of ["Ramesh Choudhary", "Mrs. Sunita Choudhary", "Asha Verma", "R K Choudhary"])
      expect(sameName(n, "Vikram Choudhary"), n).toBe(false);
  });
  it("flags a different name, a different sex, or a very different age", () => {
    expect(checkSamePerson(p("Asha Verma", "female", 61), holder)).toEqual({ reason: "name", on_report: "Asha Verma" });
    expect(checkSamePerson(p(null, "female"), holder)?.reason).toBe("sex");
    expect(checkSamePerson(p(null, null, 70), holder)?.reason).toBe("age");
    expect(checkSamePerson(p("Vikram Chaudhari", "male", 31), holder)).toBeNull();
  });
  it("matches any name from the user's earlier reports, and lets anything through when nothing is known", () => {
    expect(checkSamePerson(p("V K Choudhary"), { ...holder, names: ["Vikram Choudhary", "V K Choudhary"] })).toBeNull();
    expect(checkSamePerson(p("Asha Verma", "female", 60), { names: [], sex: null, age_years: null })).toBeNull();
    expect(checkSamePerson(null, holder)).toBeNull();
  });
  it("explains the removal in plain words", () => {
    expect(mismatchText("cbc.pdf", { reason: "name", on_report: "Asha Verma" }, "Vikram Choudhary")).toBe('"cbc.pdf" is for Asha Verma, not Vikram Choudhary.');
  });
  it("reads saved names safely and accepts detections with or without patient details", () => {
    expect(readReportNames({ report_names: ["A", 3, "B"] })).toEqual(["A", "B"]);
    expect(readReportNames(null)).toEqual([]);
    expect(detectionSchema.parse({ type: "lab_report", confidence: 0.9, description: null }).patient).toBeUndefined();
    expect(detectionSchema.parse({ type: "lab_report", confidence: 0.9, description: null, patient: { name: "A B", sex: "male", age_years: 3 } }).patient?.name).toBe("A B");
  });
});
