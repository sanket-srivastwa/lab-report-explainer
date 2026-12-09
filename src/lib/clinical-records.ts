/**
 * Non-lab records (prescriptions, imaging, endoscopy, biopsy/pathology, discharge summaries).
 * The AI only transcribes what the document says; it is stored in reports.summary.record
 * (record_type keeps its four database values, so no schema change is needed) and turned
 * into dated timeline events that clinical-clusters.ts links to lab results.
 */
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";

export const RECORD_KINDS = ["prescription", "imaging", "endoscopy", "pathology", "discharge_summary", "consultation", "other"] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];
export const RECORD_KIND_LABEL: Record<RecordKind, string> = {
  prescription: "Prescription",
  imaging: "Imaging report",
  endoscopy: "Endoscopy report",
  pathology: "Biopsy / pathology report",
  discharge_summary: "Discharge summary",
  consultation: "Doctor's note",
  other: "Other record",
};

export const extractedRecordSchema = z.object({
  kind: z.enum(RECORD_KINDS),
  record_date: z.string().nullable(),
  facility: z.string().nullable(),
  procedure: z.string().nullable(),
  findings: z.array(z.object({ body_site: z.string().nullable(), finding: z.string(), significance: z.enum(["normal", "abnormal", "uncertain"]) })),
  impression: z.string().nullable(),
  conditions_noted: z.array(z.string()),
  medications: z.array(z.object({ name: z.string(), strength: z.string().nullable(), frequency: z.string().nullable(), duration: z.string().nullable() })),
  tests_advised: z.array(z.string()),
  confidence: z.number().min(0).max(1),
});
export type ExtractedRecord = z.infer<typeof extractedRecordSchema>;

const MAX_ITEMS = 40;
const clip = (s: string | null | undefined, n = 400) => { const t = s?.replace(/\s+/g, " ").trim(); return t ? t.slice(0, n) : null; };
const isoDate = (s: string | null) => s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;

/** Trims and caps model output before it is stored; drops empty rows and invalid dates. */
export function cleanRecord(r: ExtractedRecord): ExtractedRecord {
  return {
    kind: r.kind,
    record_date: isoDate(r.record_date),
    facility: clip(r.facility, 120),
    procedure: clip(r.procedure, 160),
    findings: r.findings.flatMap(f => { const finding = clip(f.finding); return finding ? [{ body_site: clip(f.body_site, 80), finding, significance: f.significance }] : []; }).slice(0, MAX_ITEMS),
    impression: clip(r.impression, 1200),
    conditions_noted: r.conditions_noted.flatMap(c => clip(c, 160) ?? []).slice(0, MAX_ITEMS),
    medications: r.medications.flatMap(m => { const name = clip(m.name, 120); return name ? [{ name, strength: clip(m.strength, 60), frequency: clip(m.frequency, 80), duration: clip(m.duration, 60) }] : []; }).slice(0, MAX_ITEMS),
    tests_advised: r.tests_advised.flatMap(t => clip(t, 120) ?? []).slice(0, MAX_ITEMS),
    confidence: r.confidence,
  };
}

/** Reads reports.summary.record; null when the record has not been read yet or has another shape. */
export function parseRecord(summary: Json | null | undefined): ExtractedRecord | null {
  if (!summary || typeof summary !== "object" || Array.isArray(summary)) return null;
  const r = extractedRecordSchema.safeParse(summary["record"]);
  return r.success ? r.data : null;
}

export type RecordEvent = {
  record_id: string; record_kind: RecordKind; date: string;
  type: "finding" | "condition" | "medication" | "test_advised";
  text: string; abnormal: boolean;
};
export type RecordRow = { id: string; report_date: string | null; created_at: string | null; summary: Json | null };

/** Dated events from every analysed non-lab record, oldest first. */
export function recordEvents(rows: RecordRow[]): RecordEvent[] {
  const events: RecordEvent[] = [];
  for (const row of rows) {
    const r = parseRecord(row.summary);
    const date = row.report_date ?? r?.record_date ?? row.created_at?.slice(0, 10);
    if (!r || !date) continue;
    const base = { record_id: row.id, record_kind: r.kind, date };
    for (const f of r.findings) if (f.significance !== "normal") events.push({ ...base, type: "finding", text: f.body_site ? `${f.body_site}: ${f.finding}` : f.finding, abnormal: f.significance === "abnormal" });
    if (r.impression) events.push({ ...base, type: "finding", text: r.impression, abnormal: r.findings.some(f => f.significance === "abnormal") });
    for (const c of r.conditions_noted) events.push({ ...base, type: "condition", text: c, abnormal: true });
    for (const m of r.medications) events.push({ ...base, type: "medication", text: [m.name, m.strength].filter(Boolean).join(" "), abnormal: false });
    for (const t of r.tests_advised) events.push({ ...base, type: "test_advised", text: t, abnormal: false });
  }
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.record_id.localeCompare(b.record_id));
}
