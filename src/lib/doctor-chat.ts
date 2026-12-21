import { z } from "zod";
import type { PatientDetail } from "@/lib/doctor-portal";

/**
 * "Ask" chat for doctors (shared by browser and server). The AI searches only the patients who have an
 * active share with this doctor. Code decides which patients' full records are sent, checks every
 * "open patient" button against the doctor's own list, and logs each look for the patient to see.
 */

export const MAX_DOCTOR_CHAT_TEXT = 1000;
export const MAX_DOCTOR_CHAT_HISTORY = 12;
/** Patients sent with every result, not only flagged ones: the one on screen and those named in the question. */
export const MAX_FULL_PATIENTS = 3;
export const MAX_CHAT_PATIENTS = 60;

export const PATIENT_TABS = ["overview", "labs", "trends", "rx", "records", "symptoms"] as const;
export type PatientTab = (typeof PATIENT_TABS)[number];

const uuid = z.string().uuid();
export const doctorChatInputSchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(4000) }))
    .min(1).transform(m => m.slice(-MAX_DOCTOR_CHAT_HISTORY)),
  /** The patient open on screen, if any, so "this patient" means something. */
  share_id: uuid.nullable().optional(),
}).refine(d => d.messages[d.messages.length - 1]?.role === "user", { message: "The last message must be the doctor's." })
  .refine(d => d.messages[d.messages.length - 1]!.text.length <= MAX_DOCTOR_CHAT_TEXT, { message: "Message too long." });

export const doctorReplySchema = z.object({
  topic: z.enum(["records", "medical", "off_topic"]),
  reply: z.string(),
  patients: z.array(z.object({ share_id: z.string(), tab: z.string().nullable().optional(), test: z.string().nullable().optional() })).default([]),
});
export type DoctorReplyAi = z.infer<typeof doctorReplySchema>;

export type DoctorChatAction = { share_id: string; name: string; tab: PatientTab; test: string | null; label: string };
export type DoctorChatTurn = { reply: string; off_topic: boolean; actions: DoctorChatAction[] };
export type DoctorChatResult = { ok: true; turn: DoctorChatTurn } | { ok: false; error: string };

export const DOCTOR_OFF_TOPIC_REPLY = "I can help with your shared patients' records and with medical questions. Try asking about a patient, a result or a test.";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Patients named in the text: full name, or a first or last name of 3+ letters as a whole word. */
export function mentionedPatients(text: string, patients: { share_id: string; name: string }[]): string[] {
  const t = ` ${norm(text)} `;
  return patients.filter(p => {
    const n = norm(p.name);
    if (n && t.includes(` ${n} `)) return true;
    return n.split(" ").some(part => part.length >= 3 && t.includes(` ${part} `));
  }).map(p => p.share_id);
}

/** The patient page a link opens on, from the shareId in the address. */
export function shareIdFromPath(pathname: string): string | null {
  return /^\/doctor\/patients\/([0-9a-f-]{36})(?:\/|$)/i.exec(pathname)?.[1] ?? null;
}

const flagged = (v: { flag: string | null }) => v.flag != null;

/** One line per patient for searching across everyone: basics, latest out-of-range values, medicines. */
export function patientIndexEntry(p: PatientDetail) {
  const labs = p.reports.flatMap(r => r.kind === "lab" ? [r] : []);
  // Latest value per test, kept only when flagged.
  const latest = new Map<string, { test: string; value: string; unit: string | null; range: [number | null, number | null]; flag: string | null; date: string | null }>();
  for (const r of [...labs].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))) {
    for (const v of r.values) if (!latest.has(v.key || v.test)) latest.set(v.key || v.test, { test: v.test, value: v.value, unit: v.unit, range: [v.low, v.high], flag: v.flag, date: r.date });
  }
  const dates = p.reports.map(r => r.date).filter((d): d is string => !!d).sort();
  return {
    share_id: p.share_id, name: p.name,
    sex: p.profile?.sex ?? null, age_years: p.profile?.age_years ?? null,
    conditions: p.profile?.known_conditions ?? null, allergies: p.profile?.allergies ?? null,
    reports: p.reports.length, first_report: dates[0] ?? null, latest_report: dates.at(-1) ?? null,
    tests_done: [...new Set(labs.flatMap(r => r.values.map(v => v.test)))].slice(0, 80),
    out_of_range_latest: [...latest.values()].filter(flagged).slice(0, 40),
    medicines: [...new Set(p.prescriptions.flatMap(x => x.medicines.map(m => [m.name, m.strength].filter(Boolean).join(" "))))].slice(0, 30),
    other_records: p.reports.flatMap(r => r.kind === "record" && r.record?.kind !== "prescription" ? [{ label: r.label, date: r.date, impression: r.record?.impression ?? null }] : []).slice(0, 10),
    symptom_checks: p.symptom_checks.slice(0, 3).map(c => ({ date: c.created_at?.slice(0, 10) ?? null, complaint: c.complaint, top_causes: c.result?.likely_causes.slice(0, 3).map(x => x.title) ?? [] })),
  };
}

/** Everything shared for one patient, for questions about that patient. */
export function patientFull(p: PatientDetail) {
  return {
    ...patientIndexEntry(p),
    profile: p.profile,
    lab_reports: p.reports.flatMap(r => r.kind === "lab" ? [{ label: r.label, date: r.date, values: r.values.map(v => ({ test: v.test, key: v.key, value: v.value, unit: v.unit, range: [v.low, v.high], flag: v.flag })) }] : []).slice(0, 20),
    trends: p.trends.map(t => ({ key: t.key, test: t.test, unit: t.unit, points: t.points.slice(-8).map(x => ({ date: x.date, value: x.value })) })).slice(0, 60),
    prescriptions: p.prescriptions.slice(0, 10).map(x => ({ date: x.date, facility: x.facility, medicines: x.medicines })),
    records: p.reports.flatMap(r => r.kind === "record" && r.record ? [{ label: r.label, date: r.date, kind: r.record.kind, impression: r.record.impression, findings: r.record.findings }] : []).slice(0, 10),
    symptom_checks: p.symptom_checks.slice(0, 5).map(c => ({ date: c.created_at?.slice(0, 10) ?? null, complaint: c.complaint, answers: c.answers.map(a => ({ q: a.question, a: a.answer })), summary: c.result?.summary ?? null, top_causes: c.result?.likely_causes.slice(0, 3).map(x => x.title) ?? [] })),
  };
}

const TAB_LABEL: Record<PatientTab, string> = { overview: "", labs: " · lab results", trends: " · trends", rx: " · prescriptions", records: " · records", symptoms: " · symptoms" };

/** Keeps only buttons to patients on this doctor's list, at most 3, and plain text. */
export function sanitizeDoctorReply(raw: DoctorReplyAi, patients: { share_id: string; name: string; tests: string[] }[]): DoctorChatTurn {
  if (raw.topic === "off_topic") return { reply: DOCTOR_OFF_TOPIC_REPLY, off_topic: true, actions: [] };
  const reply = raw.reply.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#+\s*/gm, "").trim() || "I couldn't find an answer in the shared records.";
  const seen = new Set<string>();
  const actions = raw.patients.flatMap((a): DoctorChatAction[] => {
    const p = patients.find(x => x.share_id.toLowerCase() === a.share_id.trim().toLowerCase());
    if (!p || seen.has(p.share_id)) return [];
    seen.add(p.share_id);
    const tab = (PATIENT_TABS as readonly string[]).includes(a.tab ?? "") ? a.tab as PatientTab : "overview";
    const test = tab === "trends" && a.test && p.tests.includes(a.test) ? a.test : null;
    return [{ share_id: p.share_id, name: p.name, tab, test, label: `Open ${p.name}${TAB_LABEL[tab]}` }];
  }).slice(0, 3);
  return { reply, off_topic: false, actions };
}
