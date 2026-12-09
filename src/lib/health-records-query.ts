import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { RecordRow } from "@/lib/clinical-records";

/** Analysed non-lab records (prescriptions, imaging, endoscopy, biopsy…) with their transcription in summary.record. */
export const healthRecordsQuery = queryOptions({
  queryKey: ["health-records"],
  queryFn: async (): Promise<RecordRow[]> => {
    const { data, error } = await supabase.from("reports").select("id, report_date, created_at, summary")
      .neq("record_type", "lab_report").eq("status", "done").order("created_at");
    if (error) throw new Error("Could not load your records.");
    return data;
  },
});
