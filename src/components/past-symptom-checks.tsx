import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, History, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActiveScope, type Scope } from "@/lib/active-person";
import { LikelyCauses } from "@/components/symptom-result-parts";
import { deleteSymptomCheck, pastChecksQuery, type SavedSymptomCheck } from "@/lib/symptom-history";

const dateText = (iso: string | null) => iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

/** Finished symptom checks for the person on screen. Shown only when signed in (the list needs their account). */
export function PastSymptomChecks({ hideId }: { hideId?: string | undefined } = {}) {
  const scope = useActiveScope();
  if (!scope.userId) return null;
  return <PastList scope={scope} hideId={hideId} />;
}

function PastList({ scope, hideId }: { scope: Scope; hideId: string | undefined }) {
  const { data = [] } = useQuery(pastChecksQuery(scope));
  // The check just finished is already on screen above.
  const checks = data.filter(c => c.id !== hideId);
  if (!checks.length) return null;
  return (
    <section aria-labelledby="past-checks" className="space-y-3 border-t border-border pt-6 print:hidden">
      <h2 id="past-checks" className="flex items-center gap-2 text-xl font-semibold"><History className="size-5 text-primary" aria-hidden />Past symptom checks</h2>
      <p className="text-muted-foreground">Your earlier checks, newest first.</p>
      <ul className="space-y-2">{checks.map(c => <PastCheck key={c.id} check={c} />)}</ul>
    </section>
  );
}

function PastCheck({ check }: { check: SavedSymptomCheck }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({ mutationFn: () => deleteSymptomCheck(check.id), onSuccess: () => qc.invalidateQueries({ queryKey: ["symptom-checks"] }) });
  const r = check.result;
  return (
    <li className="rounded-xl border border-border bg-card">
      <div className="flex items-center gap-2 p-3">
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <ChevronDown className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
          <span className="min-w-0"><span className="block truncate font-medium">{check.complaint}</span><span className="text-sm text-muted-foreground">{dateText(check.created_at)}{r?.likely_causes[0] ? ` · Top cause: ${r.likely_causes[0].title}` : ""}</span></span>
        </button>
        <Button variant="ghost" size="icon" aria-label="Delete this check" disabled={remove.isPending} onClick={() => remove.mutate()} className="text-muted-foreground hover:text-destructive">
          {remove.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
        </Button>
      </div>
      {open && (r || check.answers.length > 0) && (
        <div className="space-y-4 border-t border-border p-4 text-base">
          {r && <p className="text-lg font-semibold leading-snug">{r.summary}</p>}
          {r && <LikelyCauses causes={r.likely_causes} compact />}
          {r?.specialist_to_consider && <p><span className="font-medium">Who to see: </span>{r.specialist_to_consider}</p>}
          {r && r.seek_care_sooner_if.length > 0 && <div><p className="font-medium">See a doctor sooner if…</p><ul className="list-disc pl-5">{r.seek_care_sooner_if.map(x => <li key={x}>{x}</li>)}</ul></div>}
          {check.answers.length > 0 && <details><summary className="cursor-pointer font-medium">Your answers ({check.answers.length})</summary><ul className="mt-2 space-y-1">{check.answers.map((a, i) => <li key={i}><span className="text-muted-foreground">{a.question}</span> — {a.answer}</li>)}</ul></details>}
        </div>
      )}
      {remove.error && <p role="alert" className="px-4 pb-3 text-destructive">{remove.error.message}</p>}
    </li>
  );
}
