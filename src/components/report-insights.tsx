import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckSquare, ClipboardCopy, Info, Lightbulb, Loader2, Printer, RefreshCw, Sparkles, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { generateInsights } from "@/lib/insights.functions";
import { parseInsights } from "@/lib/insights";
import type { InsightSection } from "@/lib/insights-presentation";
import type { Json } from "@/integrations/supabase/types";

const Chips = ({ items }: { items: string[] }) => <ul className="flex flex-wrap gap-2">{items.map(t => <li key={t} className="rounded-full border border-primary/20 bg-accent px-2.5 py-0.5 text-sm font-medium text-primary">{t}</li>)}</ul>;
const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`rounded-xl border border-border bg-card p-5 shadow-card ${className}`}>{children}</div>;
const H3 = ({ children }: { children: React.ReactNode }) => <h3 className="text-lg font-semibold text-foreground">{children}</h3>;

export function ReportInsights({ reportId, insights: rawInsights, generatedAt, reportSelector, section, onSectionChange }: { reportId: string; insights: Json | null; generatedAt: string | null; reportSelector: React.ReactNode; section: InsightSection; onSectionChange: (section: InsightSection) => void }) {
  const insights = parseInsights(rawInsights);
  const generate = useServerFn(generateInsights);
  const queryClient = useQueryClient();
  const started = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function run() {
    setLoading(true); setError(null);
    try {
      const r = await generate({ data: { report_id: reportId } });
      if (!r.ok) setError(r.error);
      await queryClient.invalidateQueries({ queryKey: ["report", reportId] });
      await queryClient.invalidateQueries({ queryKey: ["reports"] });
    } catch { setError("We couldn't prepare insights right now. Please try again."); }
    setLoading(false);
  }
  useEffect(() => { if (!insights && !started.current) { started.current = true; void run(); } });

  const questions = insights?.questions_for_doctor ?? [];
  async function copy() { await navigator.clipboard.writeText(questions.map(q => `☐ ${q}`).join("\n")); setCopied(true); setTimeout(() => setCopied(false), 2000); }

  return (
    <section id="insights" aria-labelledby="insights-heading" className="scroll-mt-6 space-y-6">
      <div className="grid min-w-0 gap-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start lg:grid-cols-[auto_minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <h1 id="insights-heading" className="flex items-center gap-2 text-3xl font-semibold"><Sparkles className="size-6 text-primary" aria-hidden />Insights</h1>
        </div>
        {reportSelector}<div className="space-y-2 sm:col-span-2 lg:col-span-1">{generatedAt && insights && <p className="text-sm text-muted-foreground">Generated on {new Date(generatedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}</p>}{insights && <Button variant="outline" size="sm" onClick={run} disabled={loading} className="print:hidden">{loading ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}Refresh insights</Button>}</div>
      </div>

      {insights?.urgent_note && <div role="note" className="flex gap-3 rounded-xl border border-status-red-fg/30 bg-status-red-bg p-4 text-status-red-fg"><AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /><div><p className="font-semibold">Talk to a doctor promptly</p><p className="mt-1 text-foreground">{insights.urgent_note}</p></div></div>}
      {insights?.stale && !loading && <p role="status" className="flex items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-base"><Info className="size-4 shrink-0" aria-hidden />A newer report was added. Select “Refresh insights” to use the latest data.</p>}
      {loading && <p role="status" className="flex items-center gap-2 text-base text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Looking at patterns across your results…</p>}
      {error && <div role="alert" className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between"><p className="flex items-center gap-2"><AlertTriangle className="size-5 shrink-0 text-destructive" aria-hidden />{error}</p><Button variant="outline" onClick={run} disabled={loading}>Try again</Button></div>}

      {insights && <>
        <Card><p className="text-lg font-medium">{insights.headline}</p>{insights.changes_since_last_report && <p className="mt-2 text-muted-foreground">{insights.changes_since_last_report}</p>}</Card>

        <div role="group" aria-label="Insights section" className="flex max-w-full gap-1 overflow-x-auto rounded-lg bg-muted p-1 print:hidden">{([["explanations", "Possible explanations", Lightbulb], ["questions", "Tests and questions", Stethoscope], ["lifestyle", "Lifestyle and safety", CheckSquare]] as const).map(([key, label, Icon]) => <Button key={key} variant={section === key ? "default" : "ghost"} aria-pressed={section === key} className="shrink-0" onClick={() => onSectionChange(key)}><Icon aria-hidden />{label}</Button>)}</div>

        {section === "explanations" && <div className="space-y-6">
        {insights.patterns.length > 0 && <div className="space-y-3"><H3>Patterns we noticed</H3><div className="grid gap-3 sm:grid-cols-2">{insights.patterns.map(p => <Card key={p.title} className="space-y-2"><p className="font-semibold">{p.title}</p><Chips items={p.tests_involved} /><p className="text-muted-foreground">{p.explanation}</p></Card>)}</div></div>}

        {insights.possible_explanations.length > 0 && <div className="space-y-3"><div><H3>Possible explanations</H3><p className="text-sm text-muted-foreground">Based only on your lab values</p></div>
          {insights.possible_explanations.map(p => <Card key={p.title} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{p.title}</p><span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-0.5 text-sm font-medium"><Info className="size-3.5" aria-hidden />{p.confidence === "moderate" ? "Moderate confidence" : "Low confidence"}</span></div>
            <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium">Based on</span><Chips items={p.based_on} /></div>
            <div><p className="font-medium">Why it may apply</p><p className="text-muted-foreground">{p.why_it_may_apply}</p></div>
            {p.what_would_help_clarify && <div><p className="font-medium">What would help clarify</p><p className="text-muted-foreground">{p.what_would_help_clarify}</p></div>}
          </Card>)}</div>}

        </div>}
        {section === "questions" && <div className="space-y-6">
        {insights.tests_to_discuss.length > 0 && <div className="space-y-3"><H3>Tests you could ask your doctor about</H3><ul className="space-y-2">{insights.tests_to_discuss.map(t => <li key={t.test} className="flex gap-3 rounded-lg border border-border bg-card p-3"><Stethoscope className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden /><div><p className="font-medium">{t.test}</p><p className="text-muted-foreground">{t.reason}</p></div></li>)}</ul></div>}

        {questions.length > 0 && <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><H3>Questions to ask your doctor</H3><div className="flex gap-2 print:hidden"><Button size="sm" variant="outline" onClick={copy}><ClipboardCopy aria-hidden />{copied ? "Copied" : "Copy"}</Button><Button size="sm" variant="outline" onClick={() => window.print()}><Printer aria-hidden />Print / save as PDF</Button></div></div>
          <ul className="space-y-2">{questions.map(q => <li key={q}><label className="flex items-start gap-3 rounded-lg border border-border bg-card p-3"><input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" /><span>{q}</span></label></li>)}</ul></div>}

        </div>}
        {section === "lifestyle" && <div className="grid gap-4 sm:grid-cols-2">
          {insights.general_lifestyle_ideas.length > 0 && <Card><p className="mb-2 flex items-center gap-2 font-semibold"><Lightbulb className="size-5 text-primary" aria-hidden />General lifestyle ideas</p><ul className="list-disc space-y-1 pl-5">{insights.general_lifestyle_ideas.map(x => <li key={x}>{x}</li>)}</ul></Card>}
          {insights.seek_care_sooner_if.length > 0 && <Card><p className="mb-2 flex items-center gap-2 font-semibold"><CheckSquare className="size-5 text-primary" aria-hidden />See a doctor sooner if…</p><ul className="list-disc space-y-1 pl-5">{insights.seek_care_sooner_if.map(x => <li key={x}>{x}</li>)}</ul></Card>}
        </div>}
      </>}
      <p className="border-t border-border pt-4 text-sm text-muted-foreground">This is not a diagnosis. Only a doctor can confirm what is causing your results.</p>
    </section>
  );
}
