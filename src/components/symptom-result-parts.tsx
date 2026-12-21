import { CheckCircle2, HelpCircle } from "lucide-react";
import type { InterviewStep } from "@/lib/symptom-checker";

type DoneResult = Extract<InterviewStep, { kind: "done" }>["result"];
export type LikelyCause = DoneResult["likely_causes"][number];

export const STRENGTH_LABEL = { strong: "Strong evidence", moderate: "Moderate evidence", weak: "Weak evidence" } as const;
const STRENGTH_STYLE = { strong: "border-primary/40 bg-primary/10 text-primary", moderate: "border-border bg-muted text-foreground", weak: "border-border bg-background text-muted-foreground" } as const;

/** The top 3 likely causes from a symptom check, to discuss with a doctor. Evidence is shown in words, never as a score. */
export function LikelyCauses({ causes, compact = false }: { causes: LikelyCause[]; compact?: boolean }) {
  const top = causes.slice(0, 3);
  if (!top.length) return null;
  return (
    <section aria-labelledby={compact ? undefined : "likely-causes"} className="space-y-3">
      {!compact && <div><h2 id="likely-causes" className="text-xl font-semibold">What might be going on</h2>
        <p className="text-sm text-muted-foreground">Possible causes to discuss with a doctor. This is not a diagnosis.</p></div>}
      <ol className="space-y-3">
        {top.map((c, i) => (
          <li key={c.title} className="rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold"><span className="text-muted-foreground">{i + 1}. </span>{c.title}</p>
              <span className={`rounded-full border px-2.5 py-0.5 text-sm font-medium ${STRENGTH_STYLE[c.strength]}`}>{STRENGTH_LABEL[c.strength]}</span>
            </div>
            {c.evidence_for.length > 0 && <div className="mt-2"><p className="text-sm font-medium text-muted-foreground">Why</p>
              <ul className="mt-1 space-y-1">{c.evidence_for.map(e => <li key={e} className="flex gap-2"><CheckCircle2 className="mt-1 size-4 shrink-0 text-primary" aria-hidden />{e}</li>)}</ul></div>}
            {!compact && c.evidence_against.length > 0 && <p className="mt-2 text-sm text-muted-foreground">Against it: {c.evidence_against.join(" ")}</p>}
            {c.what_would_confirm && <p className="mt-2 flex gap-2 text-sm"><HelpCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden /><span><span className="font-medium">What would confirm it: </span>{c.what_would_confirm}</span></p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
