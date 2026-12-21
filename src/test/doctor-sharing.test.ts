import { describe, expect, it } from "vitest";
import { doctorProfileSchema, expiresSoon, expiryFor, generateShareCode, normalizeShareCode, shareState, wantsDoctorAccount } from "@/lib/doctor";
import { buildPatientDetail, DEFAULT_FILTERS, filterPatients, type PatientSummary } from "@/lib/doctor-portal";
import { shareInputSchema } from "@/lib/sharing.functions";

const NOW = new Date("2026-12-21T10:00:00Z");

describe("Clinic codes", () => {
  it("are 6 characters without look-alike letters, and typing is forgiving", () => {
    const code = generateShareCode(() => 0.5);
    expect(code).toHaveLength(6);
    expect(code).not.toMatch(/[01OIL]/);
    expect(normalizeShareCode(" k7m-2qx ")).toBe("K7M2QX");
    expect(normalizeShareCode("K7M2Q")).toBeNull();
    expect(normalizeShareCode("K7M2Q0")).toBeNull();
  });
});

describe("Doctor sign-up", () => {
  const valid = { full_name: "Dr. Asha Menon", registration_number: "KMC/12345", council: "Karnataka Medical Council", registration_year: 2012, specialty: "Endocrinologist", clinic_name: "City Clinic", city: "Bengaluru", phone: "" } as const;
  it("needs a registration number, council and specialty from the lists", () => {
    expect(doctorProfileSchema.safeParse(valid).success).toBe(true);
    expect(doctorProfileSchema.safeParse({ ...valid, registration_number: "" }).success).toBe(false);
    expect(doctorProfileSchema.safeParse({ ...valid, council: "Made-up Council" }).success).toBe(false);
    expect(doctorProfileSchema.parse(valid).phone).toBeNull();
  });
  it("only treats the sign-up hint as a hint", () => {
    expect(wantsDoctorAccount({ signup_role: "doctor" })).toBe(true);
    expect(wantsDoctorAccount({})).toBe(false);
  });
});

describe("Sharing", () => {
  it("ends on time, can be stopped, and warns two weeks before it ends", () => {
    const end = expiryFor("30d", NOW)!;
    expect(Date.parse(end) - NOW.getTime()).toBe(30 * 86_400_000);
    expect(expiryFor("open", NOW)).toBeNull();
    expect(shareState({ revoked_at: null, expires_at: end }, NOW)).toBe("active");
    expect(shareState({ revoked_at: null, expires_at: "2026-12-01T00:00:00Z" }, NOW)).toBe("expired");
    expect(shareState({ revoked_at: "2026-12-20T00:00:00Z", expires_at: null }, NOW)).toBe("stopped");
    expect(expiresSoon({ expires_at: "2026-12-30T00:00:00Z" }, NOW)).toBe(true);
    expect(expiresSoon({ expires_at: null }, NOW)).toBe(false);
  });
  it("shares one person at a time", () => {
    const base = { code: "K7M2QX", report_ids: null, include_symptoms: true, duration: "6m" };
    expect(shareInputSchema.safeParse({ ...base, member_id: null }).success).toBe(true);
    expect(shareInputSchema.safeParse({ ...base }).success).toBe(false);
  });
});

describe("Doctor's patient list", () => {
  const p = (over: Partial<PatientSummary>): PatientSummary => ({
    share_id: "s", name: "Patient", sex: "female", age_years: 40, conditions: [], shared_at: "2026-12-01T00:00:00Z", expires_at: null,
    last_viewed_at: null, report_count: 1, latest_report: "2026-11-01", urgent: 0, abnormal: 0, new_since_viewed: false, ...over,
  });
  const list = [
    p({ share_id: "a", name: "Meera Iyer", conditions: ["Diabetes"], abnormal: 3, latest_report: "2026-12-10" }),
    p({ share_id: "b", name: "Ravi Kumar", sex: "male", age_years: 70, urgent: 1, abnormal: 2, new_since_viewed: true }),
    p({ share_id: "c", name: "Anya Rao", age_years: 9, shared_at: "2026-06-01T00:00:00Z" }),
  ];
  it("searches by name and filters by flags, age, sex, condition and when shared", () => {
    expect(filterPatients(list, { ...DEFAULT_FILTERS, search: "ravi" }, NOW).map(x => x.share_id)).toEqual(["b"]);
    expect(filterPatients(list, { ...DEFAULT_FILTERS, flag: "urgent" }, NOW).map(x => x.share_id)).toEqual(["b"]);
    expect(filterPatients(list, { ...DEFAULT_FILTERS, flag: "new" }, NOW).map(x => x.share_id)).toEqual(["b"]);
    expect(filterPatients(list, { ...DEFAULT_FILTERS, age: "child" }, NOW).map(x => x.share_id)).toEqual(["c"]);
    expect(filterPatients(list, { ...DEFAULT_FILTERS, sex: "male" }, NOW).map(x => x.share_id)).toEqual(["b"]);
    expect(filterPatients(list, { ...DEFAULT_FILTERS, condition: "diabetes" }, NOW).map(x => x.share_id)).toEqual(["a"]);
    expect(filterPatients(list, { ...DEFAULT_FILTERS, sharedWithinDays: 30 }, NOW).map(x => x.share_id).sort()).toEqual(["a", "b"]);
    expect(filterPatients(list, { ...DEFAULT_FILTERS, sort: "urgent" }, NOW)[0]!.share_id).toBe("b");
  });
});

describe("Doctor's patient page", () => {
  it("shows raw values with code-made flags, trends, and prescriptions", () => {
    const share = { id: "s1", patient_user_id: "u", member_id: null, doctor_user_id: "d", patient_name: "Meera Iyer", profile_snapshot: null, report_ids: null, include_symptoms: true, expires_at: null, revoked_at: null, last_viewed_at: null, created_at: "2026-12-01T00:00:00Z" };
    const reports = [
      { id: "r1", title: null, lab_name: "City Lab", record_type: "lab_report", report_date: "2026-06-01", created_at: null, summary: null, file_path: "u/r1.pdf" },
      { id: "r2", title: null, lab_name: "City Lab", record_type: "lab_report", report_date: "2026-12-01", created_at: null, summary: null, file_path: "u/r2.pdf" },
      { id: "r3", title: null, lab_name: null, record_type: "prescription", report_date: "2026-12-02", created_at: null, file_path: "u/r3.pdf",
        summary: { record: { kind: "prescription", record_date: "2026-12-02", facility: "City Clinic", procedure: null, findings: [], impression: null, conditions_noted: [], medications: [{ name: "Metformin", strength: "500 mg", frequency: "twice daily", duration: null }], tests_advised: [], confidence: 0.9 } } },
    ];
    const v = (report_id: string, value: number) => ({ report_id, test_name: "HbA1c", test_key: "hba1c", value_raw: String(value), value_numeric: value, unit: "%", ref_low: 4, ref_high: 5.6, status: "yellow" });
    const d = buildPatientDetail({ share, profile: null, reports, results: [v("r1", 7.2), v("r2", 6.8)], symptoms: [] });
    const lab = d.reports.find(r => r.id === "r2");
    expect(lab?.kind === "lab" && lab.values[0]).toMatchObject({ value: "6.8", flag: "high", low: 4, high: 5.6 });
    expect(d.trends[0]).toMatchObject({ key: "hba1c", points: [{ date: "2026-06-01", value: 7.2 }, { date: "2026-12-01", value: 6.8 }] });
    expect(d.prescriptions).toEqual([expect.objectContaining({ facility: "City Clinic", medicines: [expect.objectContaining({ name: "Metformin" })] })]);
  });
});

describe("Doctor's questions", () => {
  it("are stored one per line, capped, and always give the patient something to answer", async () => {
    const { joinQuestions, splitQuestions, DEFAULT_DOCTOR_QUESTION, MAX_DOCTOR_QUESTIONS } = await import("@/lib/doctor-questions");
    expect(joinQuestions(["  How is the cough? ", "", "Any fever?"])).toBe("How is the cough?\nAny fever?");
    expect(joinQuestions(["", "  "])).toBeNull();
    expect(splitQuestions("How is the cough?\nAny fever?")).toEqual(["How is the cough?", "Any fever?"]);
    expect(splitQuestions(null)).toEqual([DEFAULT_DOCTOR_QUESTION]);
    expect(splitQuestions(Array.from({ length: 8 }, (_, i) => `Q${i}`).join("\n"))).toHaveLength(MAX_DOCTOR_QUESTIONS);
  });
});
