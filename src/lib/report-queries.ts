import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { usableRows } from "@/lib/value-safety";
import { activeScope, memberOp, type Scope } from "@/lib/active-person";
import { personKey } from "@/lib/family";

export const reportQuery = (id: string) =>
  queryOptions({
    queryKey: ["report", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reports")
        .select("id, lab_name, title, report_date, status, file_path, summary, insights, insights_generated_at")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Could not load this report.");
      if (!data) throw notFound();
      return data;
    },
  });

export const resultsQuery = (id: string) =>
  queryOptions({
    queryKey: ["results", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("results")
        .select("id, test_name, test_key, value_raw, value_numeric, unit, ref_low, ref_high, status, explanation, trend")
        .eq("report_id", id)
        .order("test_name");
      if (error) throw new Error("Could not load the results.");
      return data;
    },
  });

/** Earlier numeric values of the same person, for "compared with last time". */
export const historyQuery = (scope: Scope = activeScope()) => queryOptions({
  queryKey: ["report-display-history", personKey(scope.personId)],
  queryFn: async () => {
    let q = supabase
      .from("results")
      .select("test_key, test_name, value_numeric, unit, reports!inner(report_date, created_at)")
      .filter("reports.member_id", memberOp(scope.personId), scope.personId);
    if (scope.userId) q = q.eq("reports.user_id", scope.userId);
    const { data, error } = await q.not("value_numeric", "is", null);
    if (error) throw new Error("Could not load result history.");
    return usableRows(data);
  },
});

