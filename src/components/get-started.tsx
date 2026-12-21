import { Link } from "@tanstack/react-router";
import { FileUp, Lock, Stethoscope } from "lucide-react";
import { PersonNote } from "@/components/person-picker";

/** First screen for people with no reports yet: upload a report, or start from symptoms. */
export function GetStarted() {
  return <section aria-labelledby="get-started" className="space-y-6">
    <div className="space-y-2">
      <h1 id="get-started" className="text-3xl font-semibold tracking-tight">How would you like to start?</h1>
      <PersonNote />
      <p className="text-muted-foreground">You can do both: upload a report and add your symptoms, and we'll look at them together.</p>
    </div>
    <div className="grid gap-4 md:grid-cols-2">
      <Link to="/upload" className="flex flex-col gap-3 rounded-2xl border-2 border-primary bg-accent p-6 shadow-card transition-colors hover:bg-accent/70 focus-visible:outline-2 focus-visible:outline-primary">
        <FileUp className="size-9 text-primary" aria-hidden />
        <span className="text-xl font-semibold text-foreground">Upload a report</span>
        <span className="text-muted-foreground">Blood or lab reports, prescriptions, X-ray, MRI, CT or ultrasound reports, endoscopy and biopsy reports (PDF).</span>
        <span className="mt-auto font-medium text-primary">Upload report →</span>
      </Link>
      <Link to="/symptoms" className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-6 shadow-card transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-primary">
        <Stethoscope className="size-9 text-primary" aria-hidden />
        <span className="text-xl font-semibold text-foreground">Check my symptoms</span>
        <span className="text-muted-foreground">No reports yet? Answer a few questions, one at a time, and we'll suggest likely causes and which tests would help.</span>
        <span className="mt-auto font-medium text-primary">Start symptom check →</span>
      </Link>
    </div>
    <p className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="size-4 shrink-0" aria-hidden />Your records are private and only visible to you.</p>
  </section>;
}
