import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, FlaskConical, ScanLine, Stethoscope, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KIND_LABEL, type PanelTest, type TestKind } from "@/lib/test-panels";

const KIND_ICON: Record<TestKind, typeof FlaskConical> = { lab: FlaskConical, imaging: ScanLine, procedure: Stethoscope };

/** Tests to get, as a doctor would order them: one card per panel or scan, expandable to what it includes. */
export function TestPanelList({ tests }: { tests: PanelTest[] }) {
  return <ul className="grid gap-3 md:grid-cols-2">{tests.map(t => <TestPanelItem key={t.name} test={t} />)}</ul>;
}

function TestPanelItem({ test }: { test: PanelTest }) {
  const [open, setOpen] = useState(false);
  const Icon = KIND_ICON[test.kind];
  const id = `includes-${test.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return <li className="flex flex-col gap-3 rounded-lg border border-dashed border-primary/40 bg-card p-4">
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 gap-3">
        <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0">
          <p className="font-medium">{test.name}</p>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{KIND_LABEL[test.kind]}</p>
          <p className="mt-1 text-muted-foreground">{test.reason}</p>
        </div>
      </div>
      <Button asChild size="sm" variant="outline" className="shrink-0 print:hidden"><Link to="/upload"><Upload aria-hidden />Upload</Link></Button>
    </div>
    {test.includes.length > 0 && <div className="pl-8">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)} className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline print:hidden">
        <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />{test.kind === "lab" ? `Includes ${test.includes.length} ${test.includes.length === 1 ? "test" : "tests"} we need` : "What it looks at"}
      </button>
      <ul id={id} className={`mt-2 list-disc space-y-0.5 pl-5 text-sm text-muted-foreground ${open ? "" : "hidden print:block"}`}>{test.includes.map(i => <li key={i}>{i}</li>)}</ul>
    </div>}
  </li>;
}
