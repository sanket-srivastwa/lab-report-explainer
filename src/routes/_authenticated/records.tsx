import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { FileText, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { DeleteReportButton } from "@/components/delete-report-button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { RECORD_TYPES, RECORD_TYPE_LABEL, normalizeRecordType } from "@/lib/records";
import { activeScope, memberOp, type Scope } from "@/lib/active-person";
import { personKey } from "@/lib/family";
import { PersonNote } from "@/components/person-picker";

const recordsQuery = (scope: Scope = activeScope()) => queryOptions({
  queryKey: ["records", personKey(scope.personId)],
  queryFn: async () => {
    let q = supabase
      .from("reports")
      .select("id, title, lab_name, record_type, report_date, created_at, status")
      .filter("member_id", memberOp(scope.personId), scope.personId);
    if (scope.userId) q = q.eq("user_id", scope.userId);
    const { data, error } = await q.order("created_at", { ascending: false });
    if (error) throw new Error("Could not load your records.");
    return data;
  },
});

type Search = { q?: string; type?: string; sort?: string };

export const Route = createFileRoute("/_authenticated/records")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const out: Search = {};
    if (typeof s["q"] === "string" && s["q"]) out.q = s["q"];
    if (typeof s["type"] === "string" && s["type"]) out.type = s["type"];
    if (typeof s["sort"] === "string" && s["sort"]) out.sort = s["sort"];
    return out;
  },
  head: () => ({
    meta: [
      { title: "My records · AI Lab Report Explainer" },
      { name: "description", content: "All your uploaded health records in one place." },
      { property: "og:title", content: "My records · AI Lab Report Explainer" },
      { property: "og:description", content: "All your uploaded health records in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(recordsQuery()),
  pendingComponent: () => (
    <div className="space-y-3"><Skeleton className="h-8 w-48" /><Skeleton className="h-10 w-full" /><Skeleton className="h-20 w-full" /></div>
  ),
  errorComponent: RecordsError,
  notFoundComponent: () => <p>Not found.</p>,
  component: RecordsPage,
});

const statusStyles: Record<string, string> = {
  uploaded: "bg-muted text-muted-foreground",
  processing: "bg-warning-bg text-warning-fg",
  done: "bg-accent text-accent-foreground",
  failed: "bg-destructive/10 text-destructive",
};

function fmt(d: string | null) {
  return d ? new Date(d).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—";
}

function RecordsPage() {
  const { data } = useSuspenseQuery(recordsQuery());
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const q = search.q ?? "";
  const type = (RECORD_TYPES as readonly string[]).includes(search.type ?? "") ? search.type : "all";
  const sort = search.sort === "oldest" ? "oldest" : "newest";

  const set = (patch: Search) => navigate({ to: ".", search: (prev) => {
    const next = { ...prev, ...patch };
    (Object.keys(next) as (keyof Search)[]).forEach((k) => { if (!next[k]) delete next[k]; });
    return next;
  }, replace: true });

  const dateOf = (r: (typeof data)[number]) => r.report_date ?? r.created_at ?? "";
  const rows = data
    .filter((r) => type === "all" || normalizeRecordType(r.record_type) === type)
    .filter((r) => {
      if (!q) return true;
      const hay = `${r.title ?? ""} ${r.lab_name ?? ""} ${RECORD_TYPE_LABEL[normalizeRecordType(r.record_type)]}`.toLowerCase();
      return hay.includes(q.toLowerCase());
    })
    .sort((a, b) => (sort === "newest" ? -1 : 1) * dateOf(a).localeCompare(dateOf(b)));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">My records</h1>
        <PersonNote />
        <p className="text-base text-muted-foreground">Everything you've uploaded, in one place.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <label className="relative">
          <span className="sr-only">Search records</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input className="pl-9" placeholder="Search by title or lab" value={q} onChange={(e) => set({ q: e.target.value })} />
        </label>
        <select aria-label="Record type" value={type} onChange={(e) => set({ type: e.target.value === "all" ? "" : e.target.value })}
          className="h-9 rounded-md border border-input bg-background px-3 text-base text-foreground">
          <option value="all">All types</option>
          {RECORD_TYPES.map((t) => <option key={t} value={t}>{RECORD_TYPE_LABEL[t]}</option>)}
        </select>
        <select aria-label="Sort by date" value={sort} onChange={(e) => set({ sort: e.target.value === "newest" ? "" : e.target.value })}
          className="h-9 rounded-md border border-input bg-background px-3 text-base text-foreground">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <FileText className="mx-auto size-10 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium text-foreground">{data.length === 0 ? "No records yet" : "No records match"}</p>
          <p className="text-base text-muted-foreground">{data.length === 0 ? "Your uploads will appear here." : "Try a different search or type."}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const rt = normalizeRecordType(r.record_type);
            const status = r.status ?? "uploaded";
            const inner = (
              <>
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{r.title || r.lab_name || RECORD_TYPE_LABEL[rt]}</p>
                  <p className="text-base text-muted-foreground">{RECORD_TYPE_LABEL[rt]} · Report date: {fmt(r.report_date)}</p>
                </div>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium capitalize ${statusStyles[status] ?? statusStyles["uploaded"]}`}>{status.replace("_", " ")}</span>
              </>
            );
            const cls = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-card shadow-card p-4 transition-colors hover:border-primary";
            return (
              <li key={r.id} className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                {rt === "lab_report"
                  ? <Link to="/reports/$reportId" params={{ reportId: r.id }} className={cls}>{inner}</Link>
                  : <Link to="/records/$recordId" params={{ recordId: r.id }} className={cls}>{inner}</Link>}
                </div>
                <DeleteReportButton id={r.id} name={r.title || r.lab_name || RECORD_TYPE_LABEL[rt]} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function RecordsError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="rounded-xl border border-destructive/30 bg-card p-6 text-center">
      <p className="font-medium text-destructive">{error instanceof Error ? error.message : "Something went wrong."}</p>
      <Button className="mt-4" variant="outline" onClick={() => { router.invalidate(); reset(); }}>Try again</Button>
    </div>
  );
}
