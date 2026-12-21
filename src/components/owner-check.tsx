import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Loader2, UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checkMyReports, rememberMyName, OWNER_CHECK_MAX, type NotMine } from "@/lib/report-owner.functions";
import { deleteReport, REPORT_DATA_KEYS } from "@/lib/delete-report";
import { supabase } from "@/integrations/supabase/client";
import { useActiveScope } from "@/lib/active-person";

/** When the account holder last confirmed their reports are all theirs (in their own user metadata). */
export const OWNER_CHECKED_KEY = "owner_checked_at";
const checkedAtQuery = { queryKey: ["owner-checked-at"], queryFn: async () => {
  const { data } = await supabase.auth.getUser();
  const v = data.user?.user_metadata?.[OWNER_CHECKED_KEY];
  return typeof v === "string" ? v : null;
} };

/** Reports added since the last confirmation (all of them if never confirmed). */
export function newSince(reports: { status: string | null; created_at: string | null }[], checkedAt: string | null): number {
  return reports.filter(r => r.status === "done" && (!checkedAt || (r.created_at ?? "") > checkedAt)).length;
}

/**
 * Shown on My reports only when the account holder has reports added since they last confirmed,
 * even just one. Hidden once the check finds nothing (or everything found is removed or kept).
 * Family members' reports aren't checked against the holder's name, so it's not shown for them.
 */
export function OwnerCheckGate({ reports }: { reports: { status: string | null; created_at: string | null }[] }) {
  const { personId } = useActiveScope();
  const qc = useQueryClient();
  const { data: checkedAt, isLoading } = useQuery(checkedAtQuery);
  // Stays on screen for this visit after confirming, so the "all yours" message is seen.
  const [confirmedNow, setConfirmedNow] = useState(false);
  const count = newSince(reports, checkedAt ?? null);
  if (personId || isLoading || (!count && !confirmedNow)) return null;
  async function confirmed() {
    setConfirmedNow(true);
    const at = new Date().toISOString();
    const { error } = await supabase.auth.updateUser({ data: { [OWNER_CHECKED_KEY]: at } });
    if (!error) qc.setQueryData(checkedAtQuery.queryKey, at);
  }
  return <OwnerCheck newCount={count} onConfirmed={() => void confirmed()} />;
}

/** On My reports: check that recent uploads are all the user's own, and fix the ones that aren't. */
export function OwnerCheck({ newCount, onConfirmed }: { newCount: number; onConfirmed: () => void }) {
  const check = useServerFn(checkMyReports);
  const remember = useServerFn(rememberMyName);
  const queryClient = useQueryClient();
  const [state, setState] = useState<"idle" | "checking" | "done">("idle");
  const [found, setFound] = useState<NotMine[]>([]);
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  // Confirmed once a check leaves nothing that looks like someone else's.
  useEffect(() => { if (state === "done" && found.length === 0) onConfirmed(); }, [state, found.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run() {
    setState("checking"); setError(null);
    const r = await check().catch(() => null);
    if (!r?.ok) { setState("idle"); setError(r?.error ?? "The check didn't work. Please try again."); return; }
    setFound(r.not_mine);
    setSummary(`Checked ${r.checked} report${r.checked === 1 ? "" : "s"}${r.skipped ? ` (${r.skipped} couldn't be checked)` : ""}.`);
    setState("done");
  }
  async function remove(n: NotMine) {
    setWorking(n.id); setError(null);
    try {
      await deleteReport(n.id);
      for (const key of REPORT_DATA_KEYS) void queryClient.invalidateQueries({ queryKey: [...key] });
      void queryClient.invalidateQueries({ queryKey: ["health-records"] });
      setFound(f => f.filter(x => x.id !== n.id));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not delete this report."); }
    finally { setWorking(null); }
  }
  async function keep(n: NotMine) {
    setWorking(n.id); setError(null);
    const r = n.name ? await remember({ data: { name: n.name } }).catch(() => null) : { ok: true };
    setWorking(null);
    if (!r?.ok) { setError("That couldn't be saved. Please try again."); return; }
    setFound(f => f.filter(x => x.id !== n.id));
  }

  return (
    <section aria-labelledby="owner-check" className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-card">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="owner-check" className="flex items-center gap-2 font-semibold"><UserCheck className="size-5 text-primary" aria-hidden />Are all these reports yours?</h2>
          <p className="text-sm text-muted-foreground">{newCount > 0 ? `You added ${newCount} new report${newCount === 1 ? "" : "s"}. ` : ""}Someone else's report mixed in would skew your trends and insights. We'll check the name, sex and age on your last {OWNER_CHECK_MAX} reports.</p>
        </div>
        {!(state === "done" && found.length === 0) && <Button variant="outline" className="shrink-0" disabled={state === "checking"} onClick={() => void run()}>
          {state === "checking" ? <><Loader2 className="size-4 animate-spin" aria-hidden />Checking…</> : state === "done" ? "Check again" : "Check my reports"}
        </Button>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {state === "done" && (found.length === 0
        ? <p role="status" className="flex items-center gap-2 text-sm text-primary"><CheckCircle2 className="size-4" aria-hidden />{summary} They all look like yours.</p>
        : <div role="alert" className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-50 p-3 text-amber-950 dark:bg-amber-400/10 dark:text-amber-100">
          <p className="flex items-center gap-2 font-semibold"><UserX className="size-5" aria-hidden />{found.length === 1 ? "1 report may be someone else's" : `${found.length} reports may be someone else's`}</p>
          <p className="text-sm">{summary}</p>
          <ul className="space-y-2">{found.map(n => <li key={n.id} className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span>{n.message} {n.is_lab ? <Link to="/reports/$reportId" params={{ reportId: n.id }} className="underline underline-offset-2">Open</Link> : <Link to="/records/$recordId" params={{ recordId: n.id }} className="underline underline-offset-2">Open</Link>}</span>
            <span className="flex shrink-0 gap-2">
              <Button size="sm" variant="destructive" disabled={!!working} onClick={() => void remove(n)}>{working === n.id ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}Remove</Button>
              <Button size="sm" variant="outline" className="bg-transparent" disabled={!!working} onClick={() => void keep(n)}>It's mine</Button>
            </span>
          </li>)}</ul>
        </div>)}
    </section>
  );
}
