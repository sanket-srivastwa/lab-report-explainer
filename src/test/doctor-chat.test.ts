import { describe, expect, it } from "vitest";
import { DOCTOR_OFF_TOPIC_REPLY, doctorChatInputSchema, mentionedPatients, patientIndexEntry, sanitizeDoctorReply, shareIdFromPath } from "@/lib/doctor-chat";
import type { PatientDetail } from "@/lib/doctor-portal";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const list = [{ share_id: A, name: "Asha Rao", tests: ["hba1c"] }, { share_id: B, name: "Vikram Singh", tests: [] }];

describe("Doctor chat", () => {
  it("finds patients named by full, first or last name, as whole words", () => {
    expect(mentionedPatients("How is Asha doing?", list)).toEqual([A]);
    expect(mentionedPatients("compare rao and singh", list)).toEqual([A, B]);
    expect(mentionedPatients("Who has raised HbA1c?", list)).toEqual([]);
    expect(mentionedPatients("vikramaditya", list)).toEqual([]);
  });

  it("keeps buttons only for the doctor's own patients, with a valid tab and trend", () => {
    const turn = sanitizeDoctorReply({ topic: "records", reply: "**Asha** has HbA1c 8.1%.", patients: [
      { share_id: A, tab: "trends", test: "hba1c" }, { share_id: "99999999-9999-4999-8999-999999999999", tab: null },
      { share_id: B, tab: "hack", test: "x" }, { share_id: A, tab: "labs" },
    ] }, list);
    expect(turn.reply).toBe("Asha has HbA1c 8.1%.");
    expect(turn.actions).toEqual([
      { share_id: A, name: "Asha Rao", tab: "trends", test: "hba1c", label: "Open Asha Rao · trends" },
      { share_id: B, name: "Vikram Singh", tab: "overview", test: null, label: "Open Vikram Singh" },
    ]);
  });

  it("replaces off-topic answers with a fixed reply", () => {
    expect(sanitizeDoctorReply({ topic: "off_topic", reply: "Here is a poem", patients: [{ share_id: A }] }, list))
      .toEqual({ reply: DOCTOR_OFF_TOPIC_REPLY, off_topic: true, actions: [] });
  });

  it("reads the patient on screen from the address and requires the doctor's message last", () => {
    expect(shareIdFromPath(`/doctor/patients/${A}`)).toBe(A);
    expect(shareIdFromPath("/doctor")).toBeNull();
    expect(() => doctorChatInputSchema.parse({ messages: [{ role: "assistant", text: "hi" }] })).toThrow();
  });

  it("indexes each patient by latest out-of-range values and medicines", () => {
    const p = { share_id: A, name: "Asha Rao", profile: null, shared_at: null, expires_at: null, trends: [], trend_rows: [], symptom_checks: [], include_symptoms: false, requests: [],
      prescriptions: [{ date: "2026-11-01", facility: null, report_id: "r3", medicines: [{ name: "Metformin", strength: "500 mg", frequency: null, duration: null }] }],
      reports: [
        { id: "r1", kind: "lab", label: "Old", date: "2026-01-01", has_file: false, values: [{ test: "HbA1c", key: "hba1c", value: "8.4", unit: "%", low: null, high: 5.6, status: "red", flag: "high" }] },
        { id: "r2", kind: "lab", label: "New", date: "2026-12-01", has_file: false, values: [{ test: "HbA1c", key: "hba1c", value: "5.4", unit: "%", low: null, high: 5.6, status: "green", flag: null }] },
      ] } as unknown as PatientDetail;
    const e = patientIndexEntry(p);
    expect(e.out_of_range_latest).toEqual([]); // the latest HbA1c is in range
    expect(e.medicines).toEqual(["Metformin 500 mg"]);
    expect(e.latest_report).toBe("2026-12-01");
  });
});
