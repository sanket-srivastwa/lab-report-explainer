import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { TrendRow } from "@/lib/trends-presentation";
import { usableRows } from "@/lib/value-safety";

export const trendsQuery = queryOptions({
  queryKey: ["trend-points"],
  queryFn: async (): Promise<TrendRow[]> => {
    const rows: TrendRow[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from("results")
        .select("id, report_id, test_key, test_name, value_numeric, value_raw, unit, ref_low, ref_high, status, trend, reports!inner(report_date, created_at)")
        .order("id").range(offset, offset + 999);
      if (error) throw new Error("Could not load your results.");
      rows.push(...usableRows(data));
      if (data.length < 1000) return rows;
    }
  },
});

