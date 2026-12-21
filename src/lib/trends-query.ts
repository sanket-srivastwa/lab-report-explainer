import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { activeScope, memberOp, type Scope } from "@/lib/active-person";
import { personKey } from "@/lib/family";
import type { TrendRow } from "@/lib/trends-presentation";
import { usableRows } from "@/lib/value-safety";

export const trendsQuery = (scope: Scope = activeScope()) => queryOptions({
  queryKey: ["trend-points", personKey(scope.personId)],
  queryFn: async (): Promise<TrendRow[]> => {
    const rows: TrendRow[] = [];
    for (let offset = 0; ; offset += 1000) {
      let q = supabase.from("results")
        .select("id, report_id, test_key, test_name, value_numeric, value_raw, unit, ref_low, ref_high, status, trend, reports!inner(report_date, created_at)")
        .filter("reports.member_id", memberOp(scope.personId), scope.personId);
      if (scope.userId) q = q.eq("reports.user_id", scope.userId);
      const { data, error } = await q.order("id").range(offset, offset + 999);
      if (error) throw new Error("Could not load your results.");
      rows.push(...usableRows(data));
      if (data.length < 1000) return rows;
    }
  },
});
