import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const reportsQuery = queryOptions({
  queryKey: ["reports"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("reports")
      .select("id, title, record_type, lab_name, report_date, created_at, status, insights")
      .order("created_at", { ascending: false });
    if (error) throw new Error("Could not load your reports.");
    return data;
  },
});

