import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { parseRecord, RECORD_KIND_LABEL, recordEvents, type RecordEvent } from "@/lib/clinical-records";
import { directionOf } from "@/lib/longitudinal";
import { checkValue, usableRows } from "@/lib/value-safety";
import type { FocusItem, FocusSummary } from "@/lib/symptom-checker";
import type { TrendRow } from "@/lib/trends-presentation";

/** Every finished lab result and analysed non-lab record of one person on the account (member null = the holder). */
export async function loadHealthData(supabase: SupabaseClient<Database>, userId: string, memberId: string | null = null): Promise<{ rows: TrendRow[]; events: RecordEvent[] }> {
  const rows: TrendRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from("results")
      .select("id, report_id, test_key, test_name, value_numeric, value_raw, unit, ref_low, ref_high, status, trend, reports!inner(report_date, created_at, user_id, member_id, status)")
      .eq("reports.user_id", userId).eq("reports.status", "done")
      .filter("reports.member_id", memberId ? "eq" : "is", memberId ?? null)
      .order("id").range(offset, offset + 999);
    if (error) throw new Error("Could not load your results.");
    rows.push(...usableRows(data.map(({ reports, ...r }) => ({ ...r, reports: { report_date: reports.report_date, created_at: reports.created_at } }))));
    if (data.length < 1000) break;
  }
  const { data: records, error } = await supabase.from("reports").select("id, report_date, created_at, summary")
    .eq("user_id", userId).filter("member_id", memberId ? "eq" : "is", memberId ?? null).neq("record_type", "lab_report").eq("status", "done");
  if (error) throw new Error("Could not load your records.");
  return { rows, events: recordEvents(records ?? []) };
}

const rangeText = (low: number | null, high: number | null) => low != null && high != null ? `${low}–${high}` : low != null ? `≥ ${low}` : high != null ? `≤ ${high}` : null;

/**
 * The report the patient just uploaded: status plus every lab value outside its range (or abnormal
 * finding for non-lab records). Returns null when the report is missing or not the user's.
 */
export async function loadFocusReport(supabase: SupabaseClient<Database>, userId: string, id: string): Promise<{ status: string | null; summary: FocusSummary } | null> {
  const { data: report, error } = await supabase.from("reports").select("id, user_id, status, record_type, title, lab_name, report_date, summary").eq("id", id).maybeSingle();
  if (error || !report || report.user_id !== userId) return null;
  const isLab = (report.record_type ?? "lab_report") === "lab_report";
  const abnormal: FocusItem[] = [];
  let impression: string | null = null;
  let label = report.title || report.lab_name || (isLab ? "Lab report" : "Record");
  if (isLab) {
    const { data: results } = await supabase.from("results").select("test_name, test_key, value_raw, value_numeric, unit, ref_low, ref_high, status").eq("report_id", id);
    for (const r of results ?? []) {
      const safety = checkValue(r);
      if (safety.implausible) continue;
      const d = directionOf(r);
      const critical = r.status === "red" || !!safety.critical;
      if (d !== "low" && d !== "high" && !critical) continue;
      abnormal.push({ item: r.test_name || r.test_key || "Result", value: r.value_raw ?? (r.value_numeric == null ? null : String(r.value_numeric)), unit: r.unit, range: rangeText(r.ref_low, r.ref_high), direction: d === "low" || d === "high" ? d : "abnormal", critical });
    }
    abnormal.sort((a, b) => Number(b.critical) - Number(a.critical) || a.item.localeCompare(b.item));
  } else {
    const record = parseRecord(report.summary);
    if (record) {
      label = report.title || (record.procedure ? `${RECORD_KIND_LABEL[record.kind]}: ${record.procedure}` : RECORD_KIND_LABEL[record.kind]);
      impression = record.impression;
      for (const f of record.findings) if (f.significance === "abnormal") abnormal.push({ item: f.body_site ? `${f.body_site}: ${f.finding}` : f.finding, value: null, unit: null, range: null, direction: "abnormal", critical: false });
    }
  }
  return { status: report.status, summary: { id: report.id, is_lab: isLab, label, date: report.report_date, abnormal: abnormal.slice(0, 25), impression } };
}

/** The person's date of birth from About you (holder or family member), or null. */
export async function birthDate(supabase: SupabaseClient<Database>, userId: string, memberId: string | null = null): Promise<string | null> {
  const { loadPerson } = await import("@/lib/family.server");
  const person = await loadPerson(supabase, userId, memberId).catch(() => null);
  return person?.profile?.dob ?? null;
}

/** The person's health profile, read fresh (holder metadata in the JWT can be stale). Throws if the member isn't theirs. */
export async function loadProfile(supabase: SupabaseClient<Database>, userId: string, memberId: string | null = null) {
  const { profilePayload } = await import("@/lib/patient-profile");
  const { loadPerson } = await import("@/lib/family.server");
  const person = await loadPerson(supabase, userId, memberId);
  if (!person) throw new Error("person not found");
  return profilePayload(person.profile);
}
