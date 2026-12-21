import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { activeScope, memberOp, type Scope } from "@/lib/active-person";
import { personKey } from "@/lib/family";

/** The reports of one person on the account (default: the person chosen in the header). */
export const reportsQuery = (scope: Scope = activeScope()) => queryOptions({
  queryKey: ["reports", personKey(scope.personId)],
  queryFn: async () => {
    let q = supabase
      .from("reports")
      .select("id, title, record_type, lab_name, report_date, created_at, status, insights")
      .filter("member_id", memberOp(scope.personId), scope.personId);
    if (scope.userId) q = q.eq("user_id", scope.userId);
    const { data, error } = await q.order("created_at", { ascending: false });
    if (error) throw new Error("Could not load your reports.");
    return data;
  },
});
