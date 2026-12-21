import type { Json } from "@/integrations/supabase/types";
import { parseRecord, RECORD_KIND_LABEL, type ExtractedRecord } from "@/lib/clinical-records";
import type { DoctorSharesRow } from "@/lib/db-ext";
import { expiresSoon } from "@/lib/doctor";
import type { ProfilePayload } from "@/lib/patient-profile";
import type { SavedSymptomCheck } from "@/lib/symptom-history";
import { checkValue, usableRows } from "@/lib/value-safety";
import type { TrendRow } from "@/lib/trends-presentation";

/** One row of the doctor's patient list. */
export type PatientSummary = {
  share_id: string; name: string; sex: string | null; age_years: number | null; conditions: string[];
  shared_at: string | null; expires_at: string | null; last_viewed_at: string | null;
  report_count: number; latest_report: string | null; urgent: number; abnormal: number; new_since_viewed: boolean;
};

export type PatientFilters = {
  search: string;
  flag: "all" | "urgent" | "abnormal" | "new" | "expiring";
  sex: "all" | "male" | "female";
  age: "all" | "child" | "adult" | "senior";
  condition: string;
  sharedWithinDays: number | null;
  sort: "recent" | "name" | "urgent";
};
export const DEFAULT_FILTERS: PatientFilters = { search: "", flag: "all", sex: "all", age: "all", condition: "", sharedWithinDays: null, sort: "recent" };

/** Search by name and narrow by flags; runs in the browser over the doctor's own patients only. */
export function filterPatients(list: PatientSummary[], f: PatientFilters, now = new Date()): PatientSummary[] {
  const q = f.search.trim().toLowerCase();
  const out = list.filter(p => {
    if (q && !p.name.toLowerCase().includes(q)) return false;
    if (f.flag === "urgent" && !p.urgent) return false;
    if (f.flag === "abnormal" && !p.abnormal) return false;
    if (f.flag === "new" && !p.new_since_viewed) return false;
    if (f.flag === "expiring" && !expiresSoon(p, now)) return false;
    if (f.sex !== "all" && p.sex !== f.sex) return false;
    if (f.age !== "all") {
      if (p.age_years == null) return false;
      if (f.age === "child" && p.age_years >= 18) return false;
      if (f.age === "adult" && (p.age_years < 18 || p.age_years >= 65)) return false;
      if (f.age === "senior" && p.age_years < 65) return false;
    }
    if (f.condition && !p.conditions.some(c => c.toLowerCase() === f.condition.toLowerCase())) return false;
    if (f.sharedWithinDays != null && (!p.shared_at || now.getTime() - Date.parse(p.shared_at) > f.sharedWithinDays * 86_400_000)) return false;
    return true;
  });
  const by = {
    recent: (a: PatientSummary, b: PatientSummary) => (b.latest_report ?? b.shared_at ?? "").localeCompare(a.latest_report ?? a.shared_at ?? ""),
    name: (a: PatientSummary, b: PatientSummary) => a.name.localeCompare(b.name),
    urgent: (a: PatientSummary, b: PatientSummary) => b.urgent - a.urgent || b.abnormal - a.abnormal || a.name.localeCompare(b.name),
  }[f.sort];
  return out.sort(by);
}

/** Every condition on the list, for the condition filter. */
export const conditionsIn = (list: PatientSummary[]) => [...new Set(list.flatMap(p => p.conditions))].sort((a, b) => a.localeCompare(b));

// ---- patient page ----

export type LabValue = { test: string; key: string; value: string; unit: string | null; low: number | null; high: number | null; status: string | null; flag: "low" | "high" | "critical_low" | "critical_high" | "check" | null };
export type SharedReport =
  | { id: string; kind: "lab"; label: string; date: string | null; has_file: boolean; values: LabValue[] }
  | { id: string; kind: "record"; label: string; date: string | null; has_file: boolean; record: ExtractedRecord | null };
export type TrendSeries = { key: string; test: string; unit: string | null; points: { date: string; value: number; low: number | null; high: number | null; status: string | null }[] };
export type Prescription = { date: string | null; facility: string | null; medicines: ExtractedRecord["medications"]; report_id: string };

export type SymptomRequest = { id: string; message: string | null; status: "open" | "done" | "cancelled"; created_at: string | null; completed_at: string | null; symptom_check_id: string | null };

export type PatientDetail = {
  share_id: string; name: string; profile: ProfilePayload | null; shared_at: string | null; expires_at: string | null;
  reports: SharedReport[]; trends: TrendSeries[]; trend_rows: TrendRow[]; prescriptions: Prescription[]; symptom_checks: SavedSymptomCheck[];
  include_symptoms: boolean; requests: SymptomRequest[];
};

type ReportRow = { id: string; title: string | null; lab_name: string | null; record_type: string | null; report_date: string | null; created_at: string | null; summary: Json | null; file_path: string | null };
export type ResultRow = { id?: string; trend?: Json | null; report_id: string | null; test_name: string | null; test_key: string | null; value_raw: string | null; value_numeric: number | null; unit: string | null; ref_low: number | null; ref_high: number | null; status: string | null };

function flagOf(r: ResultRow): LabValue["flag"] {
  const c = checkValue(r);
  if (c.implausible) return "check";
  if (c.critical === "low") return "critical_low";
  if (c.critical === "high") return "critical_high";
  if (r.value_numeric == null) return null;
  if (r.ref_low != null && r.value_numeric < r.ref_low) return "low";
  if (r.ref_high != null && r.value_numeric > r.ref_high) return "high";
  return null;
}

/** Raw values first: the doctor sees what the lab printed, flagged by code, with no patient-facing AI text. */
export function buildPatientDetail(input: { share: DoctorSharesRow; profile: ProfilePayload | null; reports: ReportRow[]; results: ResultRow[]; symptoms: SavedSymptomCheck[]; requests?: SymptomRequest[] }): PatientDetail {
  const { share, profile, reports, results, symptoms, requests = [] } = input;
  const dateOf = (r: ReportRow) => r.report_date ?? r.created_at?.slice(0, 10) ?? null;
  const shared: SharedReport[] = reports.map(r => {
    const isLab = (r.record_type ?? "lab_report") === "lab_report";
    if (isLab) {
      const values = results.filter(x => x.report_id === r.id).map(x => ({
        test: x.test_name || x.test_key || "Result", key: x.test_key || x.test_name || "", value: x.value_raw ?? (x.value_numeric == null ? "" : String(x.value_numeric)),
        unit: x.unit, low: x.ref_low, high: x.ref_high, status: x.status, flag: flagOf(x),
      })).sort((a, b) => a.test.localeCompare(b.test));
      return { id: r.id, kind: "lab" as const, label: r.title || r.lab_name || "Lab report", date: dateOf(r), has_file: !!r.file_path, values };
    }
    const record = parseRecord(r.summary);
    const label = r.title || (record ? (record.procedure ? `${RECORD_KIND_LABEL[record.kind]}: ${record.procedure}` : RECORD_KIND_LABEL[record.kind]) : "Record");
    return { id: r.id, kind: "record" as const, label, date: dateOf(r), has_file: !!r.file_path, record };
  });

  const series = new Map<string, TrendSeries>();
  for (const r of reports) {
    const date = dateOf(r);
    if (!date) continue;
    for (const x of results.filter(v => v.report_id === r.id)) {
      if (x.value_numeric == null || checkValue(x).implausible || !x.test_key) continue;
      const s = series.get(x.test_key) ?? { key: x.test_key, test: x.test_name || x.test_key, unit: x.unit, points: [] };
      s.points.push({ date, value: x.value_numeric, low: x.ref_low, high: x.ref_high, status: x.status });
      series.set(x.test_key, s);
    }
  }
  const trends = [...series.values()].filter(s => s.points.length > 1)
    .map(s => ({ ...s, points: s.points.sort((a, b) => a.date.localeCompare(b.date)) }))
    .sort((a, b) => a.test.localeCompare(b.test));

  const prescriptions = shared.flatMap(r => r.kind === "record" && r.record && r.record.medications.length
    ? [{ date: r.date, facility: r.record.facility, medicines: r.record.medications, report_id: r.id }] : []);

  return {
    share_id: share.id, name: share.patient_name, profile, shared_at: share.created_at, expires_at: share.expires_at,
    reports: shared, trends, trend_rows: trendRows(reports, results), prescriptions, symptom_checks: symptoms, include_symptoms: share.include_symptoms, requests,
  };
}

/** The same rows the patient's Trends page uses, so the doctor gets the same charts and tables. */
function trendRows(reports: ReportRow[], results: ResultRow[]): TrendRow[] {
  const byId = new Map(reports.map(r => [r.id, r]));
  const rows = results.flatMap((x, i) => {
    const r = x.report_id ? byId.get(x.report_id) : undefined;
    if (!r) return [];
    return [{
      id: x.id ?? `${x.report_id}-${i}`, report_id: x.report_id, test_key: x.test_key, test_name: x.test_name,
      value_numeric: x.value_numeric, value_raw: x.value_raw, unit: x.unit, ref_low: x.ref_low, ref_high: x.ref_high,
      status: x.status, trend: x.trend ?? null, reports: { report_date: r.report_date, created_at: r.created_at },
    }];
  });
  return usableRows(rows);
}
