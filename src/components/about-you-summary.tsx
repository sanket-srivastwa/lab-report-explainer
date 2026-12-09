import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import type { profileLines } from "@/lib/patient-profile";

/** The patient's profile as saved (code text, shown so a doctor reading the printout has it). */
export function AboutYou({ lines }: { lines: ReturnType<typeof profileLines> }) {
  return <details className="group rounded-xl border border-border bg-card p-4 shadow-card print:open">
    <summary className="cursor-pointer list-none font-semibold marker:hidden"><span className="inline-flex items-center gap-2"><ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />About you</span> <span className="text-sm font-normal text-muted-foreground">(from your health profile)</span></summary>
    <dl className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">{lines.map(l => <div key={l.label} className="flex gap-2"><dt className="text-muted-foreground">{l.label}:</dt><dd>{l.value}</dd></div>)}</dl>
    <p className="mt-2 text-sm"><Link to="/profile" className="text-primary hover:underline print:hidden">Edit health profile</Link></p>
  </details>;
}
