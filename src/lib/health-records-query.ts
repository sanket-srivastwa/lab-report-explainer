import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { activeScope, memberOp, type Scope } from "@/lib/active-person";
import type { RecordRow } from "@/lib/clinical-records";
import { personKey } from "@/lib/family";

/** Analysed non-lab records (prescriptions, imaging, endoscopy, biopsy…) with their transcription in summary.record. */
export const healthRecordsQuery = (scope: Scope = activeScope()) => queryOptions({
  queryKey: ["health-records", personKey(scope.personId)],
  queryFn: async (): Promise<RecordRow[]> => {
    let q = supabase.from("reports").select("id, report_date, created_at, summary")
      .filter("member_id", memberOp(scope.personId), scope.personId)
      .neq("record_type", "lab_report").eq("status", "done");
    if (scope.userId) q = q.eq("user_id", scope.userId);
    const { data, error } = await q.order("created_at");
    if (error) throw new Error("Could not load your records.");
    return data;
  },
});
