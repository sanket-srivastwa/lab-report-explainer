import { describe, expect, it } from "vitest";
import { checkSamePerson, matchPerson, mismatchText, readReportNames, sameName, type Person } from "@/lib/same-person";
import { detectionSchema } from "@/lib/detect-record";

const holder = { names: ["Sanket Srivastwa"], sex: "male" as const, age_years: 34 };
const p = (name: string | null, sex: "male" | "female" | null = null, age_years: number | null = null) => ({ name, sex, age_years });

describe("Same person guardrail", () => {
  it("accepts the same name with titles, initials, spelling variants and other order", () => {
    for (const n of ["Mr. SANKET SRIVASTAVA", "Sanket S", "Srivastwa Sanket", "S. Srivastwa", "Sanket Kumar Srivastwa", "sanket", "MR SANKET SRIVASTWA S/O RAMESH SRIVASTWA"])
      expect(sameName(n, "Sanket Srivastwa"), n).toBe(true);
  });
  it("rejects a different person, even with the same surname", () => {
    for (const n of ["Ramesh Srivastwa", "Mrs. Sunita Srivastwa", "Asha Verma", "R K Srivastwa"])
      expect(sameName(n, "Sanket Srivastwa"), n).toBe(false);
  });
  it("flags a different name, a different sex, or a very different age", () => {
    expect(checkSamePerson(p("Asha Verma", "female", 61), holder)).toEqual({ reason: "name", on_report: "Asha Verma" });
    expect(checkSamePerson(p(null, "female"), holder)?.reason).toBe("sex");
    expect(checkSamePerson(p(null, null, 70), holder)?.reason).toBe("age");
    expect(checkSamePerson(p("Sanket Srivastava", "male", 31), holder)).toBeNull();
  });
  it("matches any name from the user's earlier reports, and lets anything through when nothing is known", () => {
    expect(checkSamePerson(p("S K Srivastwa"), { ...holder, names: ["Sanket Srivastwa", "S K Srivastwa"] })).toBeNull();
    expect(checkSamePerson(p("Asha Verma", "female", 60), { names: [], sex: null, age_years: null })).toBeNull();
    expect(checkSamePerson(null, holder)).toBeNull();
  });
  it("explains the removal in plain words", () => {
    expect(mismatchText("cbc.pdf", { reason: "name", on_report: "Asha Verma" }, "Sanket Srivastwa")).toBe('"cbc.pdf" is for Asha Verma, not Sanket Srivastwa.');
  });
  it("reads saved names safely and accepts detections with or without patient details", () => {
    expect(readReportNames({ report_names: ["A", 3, "B"] })).toEqual(["A", "B"]);
    expect(readReportNames(null)).toEqual([]);
    expect(detectionSchema.parse({ type: "lab_report", confidence: 0.9, description: null }).patient).toBeUndefined();
    expect(detectionSchema.parse({ type: "lab_report", confidence: 0.9, description: null, patient: { name: "A B", sex: "male", age_years: 3 } }).patient?.name).toBe("A B");
  });
});

describe("Family profiles: which person a report belongs to (FP-7)", () => {
  const me: Person = { id: "me", names: ["Sanket Srivastwa"], sex: "male", age_years: 34 };
  const papa: Person = { id: "papa", names: ["Ramesh Srivastava"], sex: "male", age_years: 63 };
  const mummy: Person = { id: "mummy", names: ["Sunita Srivastwa"], sex: "female", age_years: 58 };
  const family = [me, papa, mummy];

  it("keeps a report with the chosen person when it matches them", () => {
    expect(matchPerson(p("Mr. Ramesh Srivastwa", "male", 62), family, "papa")).toEqual({ kind: "chosen", personId: "papa" });
    expect(matchPerson(p("SANKET SRIVASTAVA", "male", 33), family, "me")).toEqual({ kind: "chosen", personId: "me" });
  });

  it("points to the right family member when the wrong person was chosen", () => {
    expect(matchPerson(p("Ramesh Srivastava", "male", 63), family, "me")).toEqual({ kind: "other", personId: "papa" });
    expect(matchPerson(p("Mrs Sunita Srivastava", "female", 57), family, "papa")).toEqual({ kind: "other", personId: "mummy" });
  });

  it("tells a husband and wife apart by name and sex", () => {
    expect(matchPerson(p("Sunita S", "female"), family, "papa")).toEqual({ kind: "other", personId: "mummy" });
    expect(matchPerson(p(null, "female", 58), family, "papa")).toEqual({ kind: "other", personId: "mummy" });
  });

  it("separates father and son with the same initial by age", () => {
    const son: Person = { id: "son", names: ["Rohit Sharma"], sex: "male", age_years: 34 };
    const dad: Person = { id: "dad", names: ["Rakesh Sharma"], sex: "male", age_years: 62 };
    expect(matchPerson(p("R. Sharma", "male", 33), [son, dad], "dad")).toEqual({ kind: "other", personId: "son" });
    expect(matchPerson(p("R. Sharma", "male", 61), [son, dad], "son")).toEqual({ kind: "other", personId: "dad" });
  });

  it("uses a close age to choose between people whose names both match", () => {
    const mother: Person = { id: "mother", names: ["Rekha Sharma"], sex: "female", age_years: 58 };
    const aunt: Person = { id: "aunt", names: ["Radha Sharma"], sex: "female", age_years: 49 };
    expect(matchPerson(p("R. Sharma", "female", 57), [me, mother, aunt], "me")).toEqual({ kind: "other", personId: "mother" });
    expect(matchPerson(p("R. Sharma", "female", 50), [me, mother, aunt], "me")).toEqual({ kind: "other", personId: "aunt" });
    // No age on the report: both still fit, so ask.
    expect(matchPerson(p("R. Sharma", "female"), [me, mother, aunt], "me")).toEqual({ kind: "ask", personIds: ["mother", "aunt"] });
  });

  it("asks when two other people fit equally well", () => {
    const a: Person = { id: "a", names: ["Rekha Sharma"], sex: "female", age_years: 55 };
    const b: Person = { id: "b", names: ["Radha Sharma"], sex: "female", age_years: 54 };
    expect(matchPerson(p("R Sharma", "female", 55), [me, a, b], "me")).toEqual({ kind: "ask", personIds: ["a", "b"] });
  });

  it("prefers the chosen person in a tie it is part of", () => {
    const a: Person = { id: "a", names: ["Rekha Sharma"], sex: "female", age_years: 55 };
    const b: Person = { id: "b", names: ["Radha Sharma"], sex: "female", age_years: 54 };
    expect(matchPerson(p("R Sharma", "female", 55), [a, b], "b")).toEqual({ kind: "chosen", personId: "b" });
  });

  it("accepts spelling variants and initials", () => {
    for (const n of ["Ramesh Srivastwa", "R. Srivastava", "SRIVASTAVA RAMESH", "Ramesh Kumar Srivastava"])
      expect(matchPerson(p(n, "male", 63), family, "papa"), n).toEqual({ kind: "chosen", personId: "papa" });
  });

  it("keeps the chosen person when the name is unreadable but sex and age fit", () => {
    expect(matchPerson(p(null, "male", 62), family, "papa")).toEqual({ kind: "chosen", personId: "papa" });
    expect(matchPerson(p(null), family, "mummy")).toEqual({ kind: "chosen", personId: "mummy" });
    expect(matchPerson(null, family, "mummy")).toEqual({ kind: "chosen", personId: "mummy" });
  });

  it("finds nobody for a stranger's report", () => {
    expect(matchPerson(p("Asha Verma", "female", 41), family, "me")).toEqual({ kind: "none" });
  });

  it("keeps the chosen person when nothing is known about anyone yet", () => {
    const blank: Person = { id: "x", names: [], sex: null, age_years: null };
    expect(matchPerson(p("Asha Verma", "female", 41), [blank], "x")).toEqual({ kind: "chosen", personId: "x" });
  });
});
