import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TrendsView } from "@/components/trends-view";
import type { TrendRow } from "@/lib/trends-presentation";

const trendsQuery = queryOptions({
  queryKey: ["trend-points"],
  queryFn: async (): Promise<TrendRow[]> => {
    const rows: TrendRow[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from("results")
        .select("id, report_id, test_key, test_name, value_numeric, value_raw, unit, ref_low, ref_high, status, trend, reports!inner(report_date, created_at)")
        .order("id").range(offset, offset + 999);
      if (error) throw new Error("Could not load your results.");
      rows.push(...data);
      if (data.length < 1000) return rows;
    }
  },
});

export const Route = createFileRoute("/_authenticated/trends")({
  validateSearch: (s: Record<string, unknown>): { test?: string } =>
    typeof s["test"] === "string" && s["test"] ? { test: s["test"] } : {},
  head: () => ({ meta: [
    { title: "Trends · AI Lab Report Explainer" },
    { name: "description", content: "Review all your lab parameters across reports, with status grids, reference ranges and neutral trends." },
    { property: "og:title", content: "Trends · AI Lab Report Explainer" },
    { property: "og:description", content: "Review your lab results over time with clear status grids and reference-range charts." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(trendsQuery),
  pendingComponent: () => <div className="space-y-3"><Skeleton className="h-8 w-48" /><Skeleton className="h-80 w-full" /></div>,
  errorComponent: TrendsError,
  component: TrendsPage,
});

function TrendsPage() {
  const { data } = useSuspenseQuery(trendsQuery);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return <TrendsView rows={data} {...(search.test ? { selectedKey: search.test } : {})} onSelect={test => { void navigate({ to: ".", search: test ? { test } : {}, replace: true }); }} />;
}

function TrendsError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return <div className="rounded-xl border border-destructive/30 bg-card p-6 text-center"><p className="font-medium text-destructive">{error instanceof Error ? error.message : "Something went wrong."}</p><Button className="mt-4" variant="outline" onClick={() => { void router.invalidate(); reset(); }}>Try again</Button></div>;
}