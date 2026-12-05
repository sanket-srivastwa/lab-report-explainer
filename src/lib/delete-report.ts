import { supabase } from "@/integrations/supabase/client";

/** Query keys that show report or result data and must refresh after a delete. */
export const REPORT_DATA_KEYS = [["reports"], ["records"], ["trend-points"], ["report-display-history"]] as const;

/** Deletes a report (its results cascade), then its private file. */
export async function deleteReport(id: string): Promise<void> {
  const { data, error } = await supabase.from("reports").delete().eq("id", id).select("file_path").maybeSingle();
  if (error || !data) throw new Error("Could not delete this report. Please try again.");
  if (data.file_path) {
    const { error: fileError } = await supabase.storage.from("reports").remove([data.file_path]);
    if (fileError) console.error("Report file removal failed", fileError);
  }
}
