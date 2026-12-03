import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { LineChart as ChartIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const trendsQuery = queryOptions({
  queryKey: ["trend-points"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("results")
      .select("test_key, test_name, value_numeric, unit, ref_low, ref_high, reports!inner(report_date, created_at)")
      .not("value_numeric", "is", null);
    if (error) throw new Error("Could not load your results.");
    return data;
  },
});

export const Route = createFileRoute("/_authenticated/trends")({
  validateSearch: (s: Record<string, unknown>): { test?: string } =>
    typeof s["test"] === "string" && s["test"] ? { test: s["test"] } : {},
  head: () => ({
    meta: [
      { title: "Trends · AI Lab Report Explainer" },
      { name: "description", content: "See how a test's values change over time." },
      { property: "og:title", content: "Trends · AI Lab Report Explainer" },
      { property: "og:description", content: "See how a test's values change over time." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(trendsQuery),
  pendingComponent: () => <div className="space-y-3"><Skeleton className="h-8 w-48" /><Skeleton className="h-80 w-full" /></div>,
  errorComponent: TrendsError,
  notFoundComponent: () => <p>Not found.</p>,
  component: TrendsPage,
});

type Point = { date: string; value: number; unit: string | null; low: number | null; high: number | null };

function TrendsPage() {
  const { data } = useSuspenseQuery(trendsQuery);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  const groups = new Map<string, { name: string; points: Point[] }>();
  for (const r of data) {
    const name = r.test_name ?? r.test_key ?? "";
    const key = (r.test_key ?? r.test_name ?? "").toLowerCase();
    const date = r.reports.report_date ?? r.reports.created_at?.slice(0, 10);
    if (!key || r.value_numeric == null || !date) continue;
    const g = groups.get(key) ?? { name, points: [] };
    g.points.push({ date, value: Number(r.value_numeric), unit: r.unit, low: r.ref_low, high: r.ref_high });
    groups.set(key, g);
  }
  const tests = [...groups.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
  const selected = tests.find(([k]) => k === search.test) ?? tests[0];
  const points = selected ? [...selected[1].points].sort((a, b) => a.date.localeCompare(b.date)) : [];
  const last = points[points.length - 1];
  const low = last?.low ?? null;
  const high = last?.high ?? null;
  const unit = last?.unit ?? "";
  const fmt = (d: string) => new Date(d).toLocaleDateString(undefined, { dateStyle: "medium" });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Trends</h1>
        <p className="text-base text-muted-foreground">Choose a test to see its values over time. The shaded band is the reference range.</p>
      </div>

      {tests.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <ChartIcon className="mx-auto size-10 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium text-foreground">No results to chart yet</p>
          <p className="text-base text-muted-foreground">Values will appear here once your reports have been analysed.</p>
        </div>
      ) : (
        <>
          <label className="block max-w-sm space-y-1">
            <span className="text-base font-medium text-foreground">Test</span>
            <select value={selected?.[0]} onChange={(e) => navigate({ to: ".", search: { test: e.target.value }, replace: true })}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-base text-foreground">
              {tests.map(([k, g]) => <option key={k} value={k}>{g.name} ({g.points.length})</option>)}
            </select>
          </label>

          <div className="rounded-2xl border border-border bg-card shadow-card p-4">
            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={points} margin={{ top: 10, right: 16, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis dataKey="date" tickFormatter={fmt} stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} domain={["auto", "auto"]} unit={unit ? ` ${unit}` : ""} width={80} />
                  {(low != null || high != null) && (
                    <ReferenceArea {...(low != null ? { y1: low } : {})} {...(high != null ? { y2: high } : {})} fill="var(--status-green-bg)" fillOpacity={0.6} stroke="none" ifOverflow="extendDomain" />
                  )}
                  <Tooltip labelFormatter={(d) => fmt(String(d))} formatter={(v) => [`${v}${unit ? ` ${unit}` : ""}`, "Value"]} />
                  <Line type="monotone" dataKey="value" stroke="var(--primary)" strokeWidth={2} dot={{ r: 4 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-3 text-base text-muted-foreground">
              {points.length === 1 ? "Only one value so far. Upload more reports to see a trend." : `${points.length} values from ${fmt(points[0]!.date)} to ${fmt(last!.date)}.`}
              {(low != null || high != null) && ` Reference range: ${low ?? "—"} – ${high ?? "—"}${unit ? ` ${unit}` : ""}.`}
            </p>
          </div>
        </>
      )}
    </div>
  );
}

function TrendsError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="rounded-xl border border-destructive/30 bg-card p-6 text-center">
      <p className="font-medium text-destructive">{error instanceof Error ? error.message : "Something went wrong."}</p>
      <Button className="mt-4" variant="outline" onClick={() => { router.invalidate(); reset(); }}>Try again</Button>
    </div>
  );
}
