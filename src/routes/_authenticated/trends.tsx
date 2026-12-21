import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TrendsView } from "@/components/trends-view";
import { trendsQuery } from "@/lib/trends-query";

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
  loader: ({ context }) => context.queryClient.ensureQueryData(trendsQuery()),
  pendingComponent: () => <div className="space-y-3"><Skeleton className="h-8 w-48" /><Skeleton className="h-80 w-full" /></div>,
  errorComponent: TrendsError,
  component: TrendsPage,
});

function TrendsPage() {
  const { data } = useSuspenseQuery(trendsQuery());
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return <TrendsView rows={data} {...(search.test ? { selectedKey: search.test } : {})} onSelect={test => { void navigate({ to: ".", search: test ? { test } : {}, replace: true }); }} />;
}

function TrendsError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return <div className="rounded-xl border border-destructive/30 bg-card p-6 text-center"><p className="font-medium text-destructive">{error instanceof Error ? error.message : "Something went wrong."}</p><Button className="mt-4" variant="outline" onClick={() => { void router.invalidate(); reset(); }}>Try again</Button></div>;
}