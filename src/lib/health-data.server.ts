import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { recordEvents, type RecordEvent } from "@/lib/clinical-records";
import type { TrendRow } from "@/lib/trends-presentation";

/** Every finished lab result and analysed non-lab record of one user (RLS also limits rows to their own). */
export async function loadHealthData(supabase: SupabaseClient<Database>, userId: string): Promise<{ rows: TrendRow[]; events: RecordEvent[] }> {
  const rows: TrendRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from("results")
      .select("id, report_id, test_key, test_name, value_numeric, value_raw, unit, ref_low, ref_high, status, trend, reports!inner(report_date, created_at, user_id, status)")
      .eq("reports.user_id", userId).eq("reports.status", "done")
      .order("id").range(offset, offset + 999);
    if (error) throw new Error("Could not load your results.");
    rows.push(...data.map(({ reports, ...r }) => ({ ...r, reports: { report_date: reports.report_date, created_at: reports.created_at } })));
    if (data.length < 1000) break;
  }
  const { data: records, error } = await supabase.from("reports").select("id, report_date, created_at, summary")
    .eq("user_id", userId).neq("record_type", "lab_report").eq("status", "done");
  if (error) throw new Error("Could not load your records.");
  return { rows, events: recordEvents(records ?? []) };
}
