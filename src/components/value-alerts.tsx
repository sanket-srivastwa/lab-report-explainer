import { AlertTriangle, FileWarning, Phone } from "lucide-react";
import { checkValue, type ValueRow } from "@/lib/value-safety";

type Row = ValueRow & { id: string; value_raw: string | null; status: string | null };
const shown = (r: Row) => `${r.test_name || r.test_key || "Result"}: ${r.value_raw ?? r.value_numeric}${r.unit ? ` ${r.unit}` : ""}`;

/**
 * Top-of-report safety boxes, decided by code (value-safety.ts), not the AI:
 * urgent values first, then values that look misread.
 */
export function ValueAlerts({ results }: { results: Row[] }) {
  const checked = results.map(r => ({ r, c: checkValue(r) }));
  const urgent = checked.filter(({ r, c }) => !c.implausible && (c.critical || r.status === "red"));
  const misread = checked.filter(({ c }) => c.implausible);
  if (!urgent.length && !misread.length) return null;
  return (
    <div className="space-y-3">
      {urgent.length > 0 && <section role="alert" aria-labelledby="urgent-values" className="rounded-xl border-2 border-destructive bg-destructive/10 p-4">
        <h2 id="urgent-values" className="flex items-center gap-2 text-lg font-semibold text-destructive"><AlertTriangle className="size-5 shrink-0" aria-hidden />{urgent.length === 1 ? "This result needs a doctor's attention today" : "These results need a doctor's attention today"}</h2>
        <ul className="mt-2 list-disc space-y-1 pl-6 font-medium text-foreground">{urgent.map(({ r, c }) => <li key={r.id}>{shown(r)}{c.critical ? <span className="font-normal text-muted-foreground"> ({c.critical === "low" ? "very low" : "very high"})</span> : null}</li>)}</ul>
        <p className="mt-2 text-foreground">Labs treat {urgent.length === 1 ? "this level" : "these levels"} as urgent. Please contact your doctor today. If you feel very unwell, faint, have chest pain or trouble breathing, get emergency care now.</p>
        <a href="tel:112" className="mt-3 inline-flex items-center gap-2 rounded-full bg-destructive px-4 py-2 font-semibold text-white hover:bg-destructive/90"><Phone className="size-4" aria-hidden />Call 112 (emergency)</a>
      </section>}
      {misread.length > 0 && <section role="status" aria-labelledby="misread-values" className="rounded-xl border border-amber-500/50 bg-amber-50 p-4 text-amber-950 dark:bg-amber-400/10 dark:text-amber-100">
        <h2 id="misread-values" className="flex items-center gap-2 font-semibold"><FileWarning className="size-5 shrink-0" aria-hidden />{misread.length === 1 ? "One value looks misread" : `${misread.length} values look misread`}</h2>
        <ul className="mt-2 list-disc space-y-1 pl-6">{misread.map(({ r }) => <li key={r.id}>{shown(r)}</li>)}</ul>
        <p className="mt-2 text-sm opacity-90">No one could have {misread.length === 1 ? "this value" : "these values"} in that unit, so the number or unit was probably read wrongly. Please check against your PDF. {misread.length === 1 ? "It's" : "They're"} left out of your trends, insights and symptom check.</p>
      </section>}
    </div>
  );
}
