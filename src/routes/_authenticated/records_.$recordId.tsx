import { createFileRoute, Link, notFound, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RECORD_TYPE_LABEL, normalizeRecordType } from "@/lib/records";
import { RecordSummary } from "@/components/record-summary";

const recordQuery = (id: string) =>
  queryOptions({
    queryKey: ["record", id],
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reports")
        .select("id, title, lab_name, record_type, report_date, file_path, status, summary")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Could not load this record.");
      if (!data) throw notFound();
      let url: string | null = null;
      if (data.file_path) {
        const { data: signed } = await supabase.storage.from("reports").createSignedUrl(data.file_path, 60 * 60);
        url = signed?.signedUrl ?? null;
      }
      return { ...data, url };
    },
  });

export const Route = createFileRoute("/_authenticated/records_/$recordId")({
  head: () => ({
    meta: [
      { title: "Record · AI Lab Report Explainer" },
      { name: "description", content: "View or download one of your records." },
      { property: "og:title", content: "Record · AI Lab Report Explainer" },
      { property: "og:description", content: "View or download one of your records." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(recordQuery(params.recordId)),
  pendingComponent: () => <div className="space-y-3"><Skeleton className="h-8 w-64" /><Skeleton className="h-96 w-full" /></div>,
  errorComponent: RecordError,
  notFoundComponent: () => (
    <div className="rounded-2xl border border-border bg-card shadow-card p-6 text-center">
      <p className="font-medium text-foreground">Record not found</p>
      <Link to="/my-reports" className="mt-2 inline-block text-base text-primary hover:underline">Back to reports</Link>
    </div>
  ),
  component: RecordPage,
});

function RecordPage() {
  const { recordId } = Route.useParams();
  const { data: r } = useSuspenseQuery({ ...recordQuery(recordId), refetchInterval: q => q.state.data?.status === "processing" ? 3000 : false });
  const rt = normalizeRecordType(r.record_type);
  return (
    <div className="space-y-6">
      <Link to="/my-reports" className="inline-flex items-center gap-1 text-base text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to reports
      </Link>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold text-foreground">{r.title || r.lab_name || RECORD_TYPE_LABEL[rt]}</h1>
          <p className="text-base text-muted-foreground">
            {RECORD_TYPE_LABEL[rt]} · Report date: {r.report_date ? new Date(r.report_date).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—"}
          </p>
        </div>
        {r.url && (
          <Button asChild variant="outline"><a href={r.url} download target="_blank" rel="noreferrer"><Download className="size-4" /> Download</a></Button>
        )}
      </div>
      {rt !== "lab_report" && <RecordSummary id={r.id} status={r.status} summary={r.summary} />}
      {r.url ? (
        <iframe title="File preview" src={r.url} className="h-[70vh] w-full rounded-2xl border border-border bg-card shadow-card" />
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-base text-muted-foreground">No file is attached to this record.</div>
      )}
    </div>
  );
}

function RecordError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="rounded-xl border border-destructive/30 bg-card p-6 text-center">
      <p className="font-medium text-destructive">{error instanceof Error ? error.message : "Something went wrong."}</p>
      <Button className="mt-4" variant="outline" onClick={() => { router.invalidate(); reset(); }}>Try again</Button>
    </div>
  );
}
