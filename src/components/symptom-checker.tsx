import { useContext, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ArrowDown, Check, ArrowLeft, ArrowRight, ArrowUp, ClipboardList, FileText, FlaskConical, Info, Loader2, MapPin, Minus, Phone, Printer, RotateCcw, Sparkles, Share2, Stethoscope, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { nextQuestion } from "@/lib/symptom-checker.functions";
import { STATUS_STYLE } from "@/components/status-badge";
import { TestPanelList } from "@/components/test-panel-list";
import type { profileLines } from "@/lib/patient-profile";
import { AboutYou } from "@/components/about-you-summary";
import { ImmersiveShell } from "@/components/immersive-shell";
import { DoctorFinder } from "@/components/doctor-finder";
import { specialtiesIn } from "@/lib/doctors";
import { EMERGENCY_SIGNS, insightFor, MAX_ANSWER, MAX_COMPLAINT, MAX_QUESTIONS, redFlagsInText, type EmergencySign, type AgendaItem, type FocusItem, type InterviewAnswer, type InterviewStep } from "@/lib/symptom-checker";
import { activeScope, memberArg } from "@/lib/active-person";
import { personKey } from "@/lib/family";
import { PersonNote } from "@/components/person-picker";
import { PastSymptomChecks } from "@/components/past-symptom-checks";
import { LikelyCauses, STRENGTH_LABEL } from "@/components/symptom-result-parts";
import { saveSymptomCheck } from "@/lib/symptom-history";
import { QueryClientContext } from "@tanstack/react-query";

type QuestionStep = Extract<InterviewStep, { kind: "question" }>;
type DoneStep = Extract<InterviewStep, { kind: "done" }>;
type Turn = { step: QuestionStep; answer?: InterviewAnswer };
type State = {
  phase: "intro" | "screen" | "waiting" | "interview" | "urgent" | "done";
  complaint: string | null;
  /** The report just uploaded, when the check was started from the upload screen. */
  focusReportId: string | null;
  emergency: EmergencySign[];
  turns: Turn[];
  done: DoneStep | null;
  urgent: EmergencySign[];
  /** The saved check, once a finished check is stored in Past symptom checks. */
  savedId?: string | null;
};
const INITIAL: State = { phase: "intro", complaint: null, focusReportId: null, emergency: [], turns: [], done: null, urgent: [] };
// No checklist first: questions start straight from the reports. Code still checks every answer for red flags.
const startFor = (reportId?: string): State => reportId ? { ...INITIAL, phase: "interview", focusReportId: reportId } : INITIAL;
export const WAIT_MS = 3000;
// Kept per person on the account, so switching person never mixes answers.
const STORAGE_KEY_BASE = "symptom-check-v2";
const STORAGE_KEY_OF = () => `${STORAGE_KEY_BASE}:${personKey(activeScope().personId)}`;
const load = (): State | null => { try { const raw = sessionStorage.getItem(STORAGE_KEY_OF()); return raw ? JSON.parse(raw) as State : null; } catch { return null; } };
const save = (s: State) => { try { sessionStorage.setItem(STORAGE_KEY_OF(), JSON.stringify(s)); } catch { /* private mode: progress is kept in memory only */ } };
const clear = () => { try { sessionStorage.removeItem(STORAGE_KEY_OF()); } catch { /* ignore */ } };

const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`rounded-xl border border-border bg-card p-5 shadow-card ${className}`}>{children}</div>;

/**
 * reportId: start right after an upload; questions begin with that report's out-of-range values.
 * hasReports: false hides "Start from my reports" (symptoms-only check that ends with tests to get).
 */
/** immersive is kept for callers; every check now plays full-screen once the questions start. */
export function SymptomChecker({ fromReports = false, reportId, hasReports = true, about = [], initialComplaint }: { fromReports?: boolean; reportId?: string | undefined; hasReports?: boolean; about?: ReturnType<typeof profileLines>; immersive?: boolean; initialComplaint?: string | undefined }) {
  const [state, setState] = useState<State>(() => startFor(reportId));
  // Immersive: the questions play full-screen on a black stage; closing it (or finishing) shows the normal page.
  // The questions play one per screen on the black stage, like About you. Closing it shows the normal page.
  const [shellClosed, setShellClosed] = useState(false);
  const [restored, setRestored] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportFailed, setReportFailed] = useState(false);
  // An unfinished check from earlier: offered on the start screen instead of jumping straight back in.
  const [resume, setResume] = useState<State | null>(null);
  const ask = useServerFn(nextQuestion);
  // Optional: tests render this page without a query client.
  const queryClient = useContext(QueryClientContext);

  useEffect(() => {
    const s = load();
    if (reportId) {
      // After an upload: carry on with that report's check if one is under way.
      if (s && s.phase !== "intro" && s.phase !== "done" && s.focusReportId === reportId) setState({ ...INITIAL, ...s });
    } else if (s && s.phase !== "intro" && s.phase !== "done" && s.turns.some(t => t.answer)) setResume({ ...INITIAL, ...s });
    // A finished check is never reopened as the page: it lives in Past symptom checks.
    else if (s?.phase === "done") clear();
    setRestored(true);
  }, [reportId]);
  useEffect(() => { if (restored) save(state); }, [state, restored]);
  // A new check asks for its first question straight away.
  useEffect(() => {
    if (restored && state.phase === "interview" && state.turns.length === 0 && !loading && !error && !reportFailed) void advance(state);
  }, [restored, state, loading, error, reportFailed]);
  // While the report is being read, ask again every few seconds; questions start once it's ready.
  useEffect(() => {
    if (state.phase !== "waiting" || loading) return;
    const t = setTimeout(() => void advance(state), WAIT_MS);
    return () => clearTimeout(t);
  });

  const answers = state.turns.flatMap(t => t.answer ? [t.answer] : []);
  const current = state.turns.at(-1);
  const working = state.done?.working_causes ?? current?.step.working_causes ?? [];
  const inShell = !shellClosed && state.phase !== "intro" && state.phase !== "done";

  async function advance(next: State) {
    setState(next); setLoading(true); setError(null);
    try {
      const r = await ask({ data: { complaint: next.complaint, emergency: next.emergency, answers: next.turns.flatMap(t => t.answer ? [t.answer] : []), focus_report_id: next.focusReportId, ...memberArg() } });
      if (!r.ok) {
        if (r.waiting) { setState({ ...next, phase: "waiting" }); return; }
        if (r.report_failed) setReportFailed(true);
        setError(r.error); return;
      }
      const step = r.step;
      if (step.kind === "urgent") setState({ ...next, phase: "urgent", urgent: step.signs });
      else if (step.kind === "done") {
        setState({ ...next, phase: "done", done: step });
        void saveSymptomCheck(next.complaint, next.turns.flatMap(t => t.answer ? [t.answer] : []), step).then(id => {
          if (id) setState(s => s.phase === "done" && s.done === step ? { ...s, savedId: id } : s);
          void queryClient?.invalidateQueries({ queryKey: ["symptom-checks"] });
        });
      }
      else setState({ ...next, phase: "interview", turns: [...next.turns, { step }] });
    } catch { setError("We couldn't prepare the next question. Please try again."); }
    finally { setLoading(false); }
  }
  const retry = () => void advance(state);
  const withoutReport = () => { setReportFailed(false); void advance({ ...state, focusReportId: null, phase: "interview" }); };

  function startScreen(complaint: string | null) {
    const c = complaint?.trim().slice(0, MAX_COMPLAINT) || null;
    const flags = c ? redFlagsInText(c) : [];
    setShellClosed(false);
    setState({ ...INITIAL, phase: flags.length ? "urgent" : "interview", complaint: c, urgent: flags });
  }
  function finishScreen(emergency: EmergencySign[], extra: string) {
    // Added to what was typed on the first screen (if anything), not in place of it.
    const typed = extra.trim();
    const complaint = (typed && state.complaint && !state.complaint.includes(typed) ? `${state.complaint}; ${typed}` : typed || state.complaint)?.slice(0, MAX_COMPLAINT) ?? null;
    const flags = [...new Set([...emergency, ...(complaint ? redFlagsInText(complaint) : [])])];
    if (flags.length) { setState({ ...state, complaint, emergency, phase: "urgent", urgent: flags }); return; }
    // Opened mid-check: carry on where the patient was; anything typed is used from the next question.
    if (state.turns.length) { setState({ ...state, complaint, emergency: [], phase: "interview" }); return; }
    void advance({ ...state, complaint, emergency: [], phase: "interview", turns: [] });
  }
  function answer(text: string, note: string) {
    if (!current || current.answer || loading) return;
    const a: InterviewAnswer = { question: current.step.text, answer: text.trim().slice(0, MAX_ANSWER), ...(note.trim() ? { note: note.trim().slice(0, 300) } : {}), ...(current.step.about ? { about: current.step.about.item } : {}) };
    void advance({ ...state, turns: [...state.turns.slice(0, -1), { ...current, answer: a }] });
  }
  function back() {
    if (loading) return;
    setError(null);
    if (state.phase === "urgent") {
      // Undo the answer that raised the flag, or return to the screen.
      const turns = state.turns.map((t, i) => i === state.turns.length - 1 ? { step: t.step } : t);
      setState({ ...state, phase: turns.length ? "interview" : state.focusReportId ? "interview" : "intro", emergency: [], urgent: [], turns, ...(turns.length ? {} : { complaint: state.focusReportId ? null : state.complaint }) });
      return;
    }
    const unanswer = (turns: Turn[]) => turns.map((t, i) => i === turns.length - 1 ? { step: t.step } : t);
    // From the result, or after a failed request: reopen the last question instead of dropping it.
    if (state.phase === "done" || current?.answer) { setState({ ...state, phase: "interview", done: null, turns: unanswer(state.turns) }); return; }
    // Before the first question there's only the start page (a check from an upload has none: stay put).
    if (state.turns.length <= 1) { if (!state.focusReportId) setState({ ...state, phase: "intro", turns: [] }); return; }
    setState({ ...state, turns: unanswer(state.turns.slice(0, -1)) });
  }
  function restart() { setShellClosed(false); clear(); setResume(null); setError(null); setReportFailed(false); setState(startFor(reportId)); window.scrollTo?.({ top: 0 }); }
  function continueResume() { if (!resume) return; setState(resume); setResume(null); setShellClosed(false); }
  const resumeCard = resume && state.phase === "intro" && <Card className="flex flex-col gap-3 border-primary/40 sm:flex-row sm:items-center sm:justify-between print:hidden">
    <div><p className="font-semibold">You have a check in progress</p>
      <p className="text-muted-foreground">{resume.complaint ? `“${resume.complaint}” · ` : ""}{resume.turns.filter(t => t.answer).length} question{resume.turns.filter(t => t.answer).length === 1 ? "" : "s"} answered</p></div>
    <div className="flex flex-wrap gap-2"><Button onClick={continueResume}>Continue<ArrowRight aria-hidden /></Button><Button variant="outline" onClick={restart}>Start a new one</Button></div>
  </Card>;

  const stage = <>
    {state.phase === "intro" && <Intro fromReports={fromReports} hasReports={hasReports} onStart={startScreen} initialComplaint={initialComplaint} />}
    {state.phase === "screen" && <EmergencyScreen wizard={inShell} onDone={finishScreen} onBack={() => setState({ ...state, phase: state.turns.length || state.focusReportId ? "interview" : "intro" })} loading={loading} />}
    {state.phase === "waiting" && (inShell ? <WizardWait title="Reading your report…" hint="Your questions will start as soon as it's ready, usually within a minute." />
      : <Card><p role="status" className="flex items-center gap-2"><Loader2 className="size-4 animate-spin text-primary" aria-hidden />Reading your report… Your questions will start as soon as it's ready, usually within a minute.</p></Card>)}
    {state.phase !== "interview" && error && <ErrorBox message={error} onRetry={retry} />}
    {reportFailed && <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p>You can still answer questions about your symptoms without this report.</p><Button onClick={withoutReport}>Continue with symptoms only</Button></Card>}
    {state.phase === "urgent" && <Urgent signs={state.urgent} onBack={back} />}

    {state.phase === "interview" && inShell && <div className="space-y-8">
      {current && !current.answer ? <WizardQuestion key={state.turns.length} step={current.step} number={state.turns.length} onAnswer={answer} disabled={loading} />
        : loading ? <WizardWait title={answers.length ? "Thinking about your answer…" : "Reading your reports to choose the first question…"} />
        : !error ? <div className="space-y-6 text-center"><h2 className="text-3xl font-semibold tracking-tight">Pick up where you left off</h2><Button size="lg" className="h-12 rounded-full px-8 text-base" onClick={retry}>Continue<ArrowRight aria-hidden /></Button></div> : null}
      {error && !reportFailed && <ErrorBox message={error} onRetry={retry} onBack={state.turns.length ? back : undefined} />}
      <Thinking causes={working} dark />
    </div>}
    {state.phase === "interview" && !inShell && <div className={`grid gap-6 ${inShell ? "" : "lg:grid-cols-[minmax(0,1fr)_300px]"}`}>
      <div className="space-y-4">
        <Progress answered={answers.length} step={current && !current.answer ? current.step : undefined} />
        {/* The warning-sign checklist is no longer asked up front; it's one click away at any point. */}
        <button type="button" onClick={() => setState({ ...state, phase: "screen" })} disabled={loading}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-destructive underline-offset-4 hover:underline disabled:opacity-50 print:hidden">
          <AlertTriangle className="size-4" aria-hidden />Feeling very unwell right now?
        </button>
        {current && !current.answer ? <QuestionCard key={state.turns.length} step={current.step} number={state.turns.length} onAnswer={answer} onBack={back} disabled={loading} />
          : loading ? <Card><p role="status" className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />{answers.length ? "Thinking about your answer…" : "Reading your reports to choose the first question…"}</p></Card>
          : !error ? <Card className="flex items-center justify-between gap-3"><p>Pick up where you left off.</p><Button onClick={retry}>Continue</Button></Card> : null}
        {error && !reportFailed && <ErrorBox message={error} onRetry={retry} onBack={state.turns.length ? back : undefined} />}
        {!inShell && answers.length > 0 && <AnswerList answers={answers} />}
      </div>
      <Thinking causes={working} />
    </div>}
  </>;

  if (inShell && state.phase !== "done") {
    const progress = state.phase === "interview" ? 0.08 + 0.9 * Math.min(1, answers.length / MAX_QUESTIONS) : 0.04;
    const canBack = state.phase === "interview" && !!current && !current.answer && (state.turns.length > 1 || !state.focusReportId);
    const footer = <div className="space-y-3">
      {state.phase === "interview" && <div className="flex items-center justify-between gap-3">
        {canBack ? <Button variant="ghost" size="lg" onClick={back} disabled={loading}><ArrowLeft aria-hidden />Back</Button> : <span />}
        {/* The warning-sign checklist is no longer asked up front; it's one click away at any point. */}
        <button type="button" onClick={() => setState({ ...state, phase: "screen" })} disabled={loading}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-red-400 underline-offset-4 hover:underline disabled:opacity-50">
          <AlertTriangle className="size-4" aria-hidden />Feeling very unwell right now?
        </button>
      </div>}
      <p className="text-center text-sm text-muted-foreground">Not a diagnosis. If you feel very unwell, seek urgent care.</p>
    </div>;
    return <ImmersiveShell title="Symptom check" stepKey={`${state.phase}-${state.turns.length}-${current?.answer ? "a" : "q"}`} progress={progress}
      onClose={() => setShellClosed(true)} closeLabel="Close (your answers are kept)" footer={footer}>
      <div className="space-y-4">{stage}</div>
    </ImmersiveShell>;
  }

  return <div className="mx-auto max-w-5xl space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-semibold"><Stethoscope className="size-7 text-primary" aria-hidden />Symptom check</h1><PersonNote />
        <p className="mt-1 text-muted-foreground">{state.focusReportId ? "A few questions, one at a time, about the results in the report you just uploaded." : hasReports ? "A few questions, one at a time, like a doctor taking your history. Your reports are used to choose them." : "A few questions, one at a time, like a doctor taking your history. At the end you'll see which tests would help find the cause."}</p>
      </div>
    </div>

    {resumeCard}
    {state.phase !== "done" && stage}
    {shellClosed && state.phase !== "intro" && state.phase !== "done" && <div className="flex flex-wrap gap-2 print:hidden"><Button onClick={() => setShellClosed(false)}>Back to full screen</Button><Button variant="outline" onClick={restart}><RotateCcw aria-hidden />Start a new check</Button></div>}

    {state.phase === "done" && state.done && <Result step={state.done} answers={answers} complaint={state.complaint} onNew={restart} about={about} hasReports={hasReports || !!state.focusReportId} saved={!!state.savedId} />}
    <PastSymptomChecks hideId={state.phase === "done" ? state.savedId ?? undefined : undefined} />
    <p className="border-t border-border pt-4 text-sm text-muted-foreground">This check suggests likely causes to discuss with a doctor. It is not a diagnosis and does not replace an examination. If you feel very unwell, seek urgent care.</p>
  </div>;
}

function Intro({ fromReports, hasReports, onStart, initialComplaint }: { fromReports: boolean; hasReports: boolean; onStart: (complaint: string | null) => void; initialComplaint?: string | undefined }) {
  const [complaint, setComplaint] = useState(initialComplaint ?? "");
  return <div className={`grid gap-4 ${hasReports ? "md:grid-cols-2" : ""}`}>
    {hasReports && <Card className={`flex flex-col gap-3 ${fromReports ? "ring-2 ring-primary" : ""}`}>
      <p className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="size-5 text-primary" aria-hidden />Start from my reports</p>
      <p className="flex-1 text-muted-foreground">We'll ask about the results that are outside range across your reports, and narrow down what may be causing them.</p>
      <Button onClick={() => onStart(null)}>Start from my reports</Button>
    </Card>}
    <Card className="flex flex-col gap-3">
      <label htmlFor="complaint" className="flex items-center gap-2 text-lg font-semibold"><ClipboardList className="size-5 text-primary" aria-hidden />What's bothering you most?</label>
      <Textarea id="complaint" value={complaint} maxLength={MAX_COMPLAINT} rows={3} placeholder="e.g. Tired all the time for two months, short of breath on stairs" onChange={e => setComplaint(e.target.value)} />
      {!hasReports && <p className="text-sm text-muted-foreground">No reports yet? That's fine. We'll go by your symptoms and tell you which tests would help. You can also <Link to="/upload" className="font-medium text-primary hover:underline">upload a report</Link> first.</p>}
      <Button variant={hasReports ? "outline" : "default"} disabled={!complaint.trim()} onClick={() => onStart(complaint)}>Start with this</Button>
    </Card>
  </div>;
}

function EmergencyScreen({ onDone, onBack, loading, wizard = false }: { onDone: (signs: EmergencySign[], extra: string) => void; onBack?: (() => void) | undefined; loading: boolean; wizard?: boolean }) {
  const [picked, setPicked] = useState<EmergencySign[]>([]);
  const [extra, setExtra] = useState("");
  const toggle = (id: EmergencySign) => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const Wrap = wizard ? "div" : Card;
  const box = wizard ? "rounded-2xl px-4 py-3 text-base" : "rounded-lg p-3";
  const idle = wizard ? "border-white/15 bg-white/[0.04] hover:border-white/35" : "border-border";
  return <Wrap className={wizard ? "space-y-6" : "space-y-4"}>
    {wizard ? <div className="space-y-2"><h2 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Any of these warning signs?</h2><p className="text-lg text-muted-foreground">Right now, or started in the last few days.</p></div>
      : <div><p className="text-lg font-semibold">Warning signs</p><p className="text-muted-foreground">Do you have any of these right now, or did they start in the last few days?</p></div>}
    <fieldset className={`grid sm:grid-cols-2 ${wizard ? "gap-3" : "gap-2"}`}><legend className="sr-only">Warning signs</legend>
      {EMERGENCY_SIGNS.map(s => <label key={s.id} className={`flex cursor-pointer items-start gap-3 border transition-colors ${box} ${picked.includes(s.id) ? "border-status-red-fg/40 bg-status-red-bg" : idle}`}>
        <input type="checkbox" className="mt-1 size-4" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} /><span>{s.label}</span>
      </label>)}
    </fieldset>
    <label className="block space-y-1"><span className="font-medium">Anything else bothering you? <span className="font-normal text-muted-foreground">(optional)</span></span>
      <Textarea value={extra} maxLength={MAX_COMPLAINT} rows={2} placeholder="e.g. Tired all the time, hair fall for 3 months" onChange={e => setExtra(e.target.value)} className={wizard ? "rounded-xl border-white/15 bg-white/[0.04] text-base" : ""} /></label>
    <div className={`flex flex-col-reverse gap-2 sm:flex-row ${onBack ? "sm:justify-between" : "sm:justify-end"}`}>
      {onBack && <Button variant="ghost" onClick={onBack}><ArrowLeft aria-hidden />Back</Button>}
      {picked.length ? <Button variant="destructive" onClick={() => onDone(picked, extra)}>Continue</Button>
        : <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {/* Two ways on: skip the text box, or send what was written in it. */}
          <Button variant={extra.trim() ? "outline" : "default"} onClick={() => onDone([], "")} disabled={loading || !!extra.trim()}>{loading && !extra.trim() && <Loader2 className="animate-spin" aria-hidden />}None of these</Button>
          <Button onClick={() => onDone([], extra)} disabled={loading || !extra.trim()}>{loading && extra.trim() && <Loader2 className="animate-spin" aria-hidden />}Continue</Button>
        </div>}
    </div>
  </Wrap>;
}

export function Urgent({ signs, onBack, paused = "the questions" }: { signs: EmergencySign[]; onBack?: () => void; paused?: string }) {
  const labels = signs.map(id => EMERGENCY_SIGNS.find(s => s.id === id)?.label ?? id);
  return <div role="alert" className="space-y-4 rounded-xl border-2 border-status-red-fg/40 bg-status-red-bg p-6 text-status-red-fg">
    <p className="flex items-center gap-2 text-2xl font-semibold"><AlertTriangle className="size-7 shrink-0" aria-hidden />Please get medical help now</p>
    <p className="text-foreground">You mentioned: <span className="font-semibold">{labels.join("; ")}</span>. This can be a sign of something that needs urgent attention, so we've paused {paused}.</p>
    {signs.includes("self_harm") && <section aria-labelledby="crisis-help" className="space-y-2 rounded-lg border border-status-red-fg/30 bg-background p-4 text-foreground">
      <h3 id="crisis-help" className="text-lg font-semibold">You don't have to face this alone</h3>
      <p>Talking to someone now can help. These lines are free, confidential and open 24 hours:</p>
      <div className="flex flex-wrap gap-2">
        <a href="tel:14416" className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 font-semibold text-primary-foreground"><Phone className="size-4" aria-hidden />Tele-MANAS 14416 (India)</a>
        <a href="tel:18008914416" className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 font-semibold"><Phone className="size-4" aria-hidden />1-800-891-4416</a>
        <a href="tel:112" className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 font-semibold"><Phone className="size-4" aria-hidden />112 emergency</a>
      </div>
      <p className="text-sm text-muted-foreground">Outside India, find a local helpline at <a href="https://findahelpline.com" target="_blank" rel="noreferrer" className="underline underline-offset-2">findahelpline.com</a>. If you might act on these thoughts, please stay with someone you trust and call 112.</p>
    </section>}
    <p className="flex items-start gap-2 text-foreground"><Phone className="mt-0.5 size-5 shrink-0" aria-hidden />Call your local emergency number (112 in India and Europe, 911 in the US, 999 in the UK) or go to the nearest emergency department. If you can't, contact a doctor straight away.</p>
    {onBack && <Button variant="outline" onClick={onBack} className="bg-background">I chose this by mistake</Button>}
  </div>;
}

function Progress({ answered, step }: { answered: number; step?: QuestionStep | undefined }) {
  const pct = Math.min(100, Math.round((answered / MAX_QUESTIONS) * 100));
  const value = step?.agenda_index != null && step.agenda_total > 0 ? `Result ${step.agenda_index + 1} of ${step.agenda_total} from your reports` : "Usually 8–12 questions";
  return <div className="space-y-1"><div className="flex justify-between gap-3 text-sm text-muted-foreground"><span>{answered} answered</span><span>{value}</span></div>
    <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={MAX_QUESTIONS} aria-valuenow={answered} aria-label="Questions answered"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
  </div>;
}

/** Which report value a question is about; built from code data, never from AI text. */
function AboutChip({ item }: { item: AgendaItem }) {
  const style = item.critical ? STATUS_STYLE.red : STATUS_STYLE.yellow;
  const Icon = item.direction === "low" ? ArrowDown : item.direction === "high" ? ArrowUp : AlertTriangle;
  const dir = item.direction === "low" ? "below range" : item.direction === "high" ? "above range" : "abnormal";
  return <span className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-sm font-medium ${style}`}>
    <Icon className="size-3.5 shrink-0" aria-hidden /><span className="truncate">About your {item.item}{item.value ? ` · ${item.value}${item.unit ? ` ${item.unit}` : ""}` : ""}, {dir}</span>
  </span>;
}

function QuestionCard({ step, number, onAnswer, onBack, disabled }: { step: QuestionStep; number: number; onAnswer: (answer: string, note: string) => void; onBack: () => void; disabled: boolean }) {
  const [note, setNote] = useState("");
  const [why, setWhy] = useState(false);
  const [more, setMore] = useState(false);
  return <Card className="space-y-5">
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium text-primary">Question {number}</p>{step.about && <AboutChip item={step.about} />}</div>
      <h2 className="text-2xl font-semibold leading-snug">{step.text}</h2>
      {step.why_asking && (step.about ? <p className="flex gap-1.5 text-muted-foreground"><Info className="mt-1 size-4 shrink-0" aria-hidden />{step.why_asking}</p>
        : <div><button type="button" className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-2 hover:underline" aria-expanded={why} onClick={() => setWhy(v => !v)}><Info className="size-4" aria-hidden />Why we're asking</button>{why && <p className="mt-1 text-sm text-muted-foreground">{step.why_asking}</p>}</div>)}
    </div>
    <div role="group" aria-label="Your answer" className="grid gap-2 sm:grid-cols-2">
      {step.options.map(o => <Button key={o} variant={o === "Not sure" ? "ghost" : "outline"} size="lg" className="h-auto min-h-12 justify-start whitespace-normal py-3 text-left text-base" disabled={disabled} onClick={() => onAnswer(o, note)}>{o}</Button>)}
    </div>
    {/* Patients can answer in their own words instead of (or as well as) picking a button. */}
    <div className="space-y-2">
      {more ? <>
        <label htmlFor="own-answer" className="text-sm font-medium">Your answer in your own words</label>
        <Textarea id="own-answer" value={note} maxLength={MAX_ANSWER} rows={3} placeholder="e.g. Only when I climb two floors, started in June" onChange={e => setNote(e.target.value)} />
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={disabled || !note.trim()} onClick={() => onAnswer(note, "")}>Send my answer</Button>
          <span className="text-sm text-muted-foreground">or pick an option above to add this as a detail</span>
        </div>
      </> : <button type="button" className="text-sm font-medium text-primary underline-offset-2 hover:underline" onClick={() => setMore(true)}>Answer in my own words</button>}
    </div>
    <Button variant="ghost" size="sm" onClick={onBack} disabled={disabled}><ArrowLeft aria-hidden />Back</Button>
  </Card>;
}

/** One question per screen, styled like the About-you wizard. */
function WizardQuestion({ step, number, onAnswer, disabled }: { step: QuestionStep; number: number; onAnswer: (answer: string, note: string) => void; disabled: boolean }) {
  const [note, setNote] = useState("");
  const [more, setMore] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  // A short pause shows the tick before the next question rises, as in About you.
  const choose = (o: string) => { if (disabled || picked) return; setPicked(o); setTimeout(() => onAnswer(o, note), 180); };
  return <div>
    <div className="mb-8 space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><p className="text-sm font-medium text-muted-foreground">Question {number}</p>
        {step.agenda_index != null && step.agenda_total > 0 && <p className="text-sm text-muted-foreground">Result {step.agenda_index + 1} of {step.agenda_total} from your reports</p>}
        {step.about && <AboutChip item={step.about} />}</div>
      <h2 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{step.text}</h2>
      {step.why_asking && <p className="text-lg text-muted-foreground">{step.why_asking}</p>}
    </div>
    <div role="group" aria-label="Your answer" className="grid gap-3 sm:grid-cols-2">
      {step.options.map(o => { const on = picked === o; return <button key={o} type="button" disabled={disabled && !on} onClick={() => choose(o)}
        className={`flex items-center justify-between rounded-2xl border px-5 py-4 text-left text-lg font-medium transition-all hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 ${on ? "border-primary bg-primary/15 text-foreground shadow-[0_0_30px_-8px] shadow-primary/60" : "border-white/15 bg-white/[0.04] hover:border-white/35"}`}>
        {o}{on && <Check className="size-5 text-primary" aria-hidden />}
      </button>; })}
    </div>
    <div className="mt-6 space-y-3">
      {more ? <>
        <label htmlFor="own-answer" className="font-medium">Your answer in your own words</label>
        <Textarea id="own-answer" value={note} maxLength={MAX_ANSWER} rows={3} placeholder="e.g. Only when I climb two floors, started in June" onChange={e => setNote(e.target.value)} className="rounded-xl border-white/15 bg-white/[0.04] text-base" />
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" className="h-12 rounded-full px-8 text-base" disabled={disabled || !note.trim()} onClick={() => onAnswer(note, "")}>Send my answer<ArrowRight aria-hidden /></Button>
          <span className="text-sm text-muted-foreground">or pick an option above to add this as a detail</span>
        </div>
      </> : <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => setMore(true)}>Answer in my own words</button>}
    </div>
  </div>;
}

function WizardWait({ title, hint }: { title: string; hint?: string }) {
  return <div role="status" className="space-y-4 text-center">
    <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/15 shadow-[0_0_50px_-10px] shadow-primary"><Loader2 className="size-8 animate-spin text-primary" aria-hidden /></div>
    <p className="text-2xl font-semibold tracking-tight">{title}</p>
    {hint && <p className="text-lg text-muted-foreground">{hint}</p>}
  </div>;
}

function Thinking({ causes, dark = false }: { causes: DoneStep["working_causes"]; dark?: boolean }) {
  const body = causes.length ? <ol className="space-y-2">{causes.map((c, i) => {
    const Icon = c.change === "up" ? ArrowUp : c.change === "down" ? ArrowDown : c.change === "new" ? Sparkles : Minus;
    const change = c.change === "up" ? "more likely after your last answer" : c.change === "down" ? "less likely after your last answer" : c.change === "new" ? "newly considered" : "unchanged";
    return <li key={c.title} className="flex items-start gap-2"><span className="w-5 shrink-0 text-muted-foreground">{i + 1}.</span><div className="min-w-0 flex-1"><p className="font-medium">{c.title}</p><p className="text-xs text-muted-foreground">{STRENGTH_LABEL[c.strength]}</p></div><Icon className={`mt-1 size-4 shrink-0 ${c.change === "up" ? "text-status-red-fg" : "text-muted-foreground"}`} aria-label={change} /></li>;
  })}</ol> : <p className="text-sm text-muted-foreground">This fills in as you answer.</p>;
  if (dark) return <aside aria-label="What we're thinking"><details className="rounded-2xl border border-white/15 bg-white/[0.04] p-4"><summary className="cursor-pointer font-medium text-muted-foreground">What we're thinking ({causes.length})</summary><div className="mt-3">{body}</div></details></aside>;
  return <aside aria-label="What we're thinking" className="lg:sticky lg:top-6 lg:self-start">
    <details className="rounded-xl border border-border bg-card p-4 shadow-card lg:hidden"><summary className="cursor-pointer font-semibold">What we're thinking ({causes.length})</summary><div className="mt-3">{body}</div></details>
    <div className="hidden rounded-xl border border-border bg-card p-4 shadow-card lg:block"><p className="mb-3 font-semibold">What we're thinking</p>{body}</div>
  </aside>;
}

function AnswerList({ answers }: { answers: InterviewAnswer[] }) {
  return <details className="rounded-xl border border-border bg-card p-4"><summary className="cursor-pointer font-medium">Your answers so far ({answers.length})</summary>
    <ol className="mt-3 space-y-2">{answers.map((a, i) => <li key={i} className="text-sm"><p className="text-muted-foreground">{a.question}</p><p className="font-medium">{a.answer}{a.note ? ` · ${a.note}` : ""}</p></li>)}</ol>
  </details>;
}

function ErrorBox({ message, onRetry, onBack }: { message: string; onRetry: () => void; onBack?: (() => void) | undefined }) {
  return <div role="alert" className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
    <p className="flex items-center gap-2"><AlertTriangle className="size-5 shrink-0 text-destructive" aria-hidden />{message}</p>
    <div className="flex gap-2">{onBack && <Button variant="ghost" onClick={onBack}>Back</Button>}<Button variant="outline" onClick={onRetry}>Try again</Button></div>
  </div>;
}

const DIRECTION_LABEL: Record<FocusItem["direction"], string> = { low: "Below range", high: "Above range", abnormal: "Reported as abnormal" };

/** The combined analysis: report values (from code) read together with the patient's answers. */
function Result({ step, answers, complaint, onNew, about, hasReports, saved }: { step: DoneStep; answers: InterviewAnswer[]; complaint: string | null; onNew: () => void; about: ReturnType<typeof profileLines>; hasReports: boolean; saved: boolean }) {
  const r = step.result;
  const focus = step.focus;
  const [finding, setFinding] = useState(false);
  const unmatched = focus ? r.value_insights.filter(v => !focus.abnormal.some(f => insightFor(f, [v]))) : [];
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const nextSteps = !!r.specialist_to_consider || r.seek_care_sooner_if.length > 0 || r.tests_to_upload.length > 0;

  return <div className="space-y-8">
    <Card className="space-y-2 border-primary/40">
      <p className="text-sm font-medium text-primary">Your result · {today}</p>
      <p className="text-xl font-semibold leading-snug">{r.summary}</p>
      <p className="text-sm text-muted-foreground">{complaint ? `You started with: “${complaint}”` : focus ? `Started from your report: ${focus.label}` : "Started from your reports"}</p>
    </Card>

    <LikelyCauses causes={r.likely_causes} />

    {focus && <section className="space-y-3" aria-labelledby="glance">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 id="glance" className="text-xl font-semibold">Your report at a glance</h2><p className="text-sm text-muted-foreground">{focus.label}{focus.date ? ` · ${new Date(`${focus.date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}` : ""}</p></div>
        <Button asChild size="sm" variant="outline" className="print:hidden">{focus.is_lab ? <Link to="/reports/$reportId" params={{ reportId: focus.id }}><FileText aria-hidden />Open report</Link> : <Link to="/records/$recordId" params={{ recordId: focus.id }}><FileText aria-hidden />Open report</Link>}</Button></div>
      {focus.impression && <p className="rounded-lg bg-muted p-3"><span className="font-medium">Report impression: </span>{focus.impression}</p>}
      {focus.abnormal.length === 0 ? <Card><p>Everything in this report is within the lab's reference ranges.</p></Card>
        : <ul className="space-y-2">{focus.abnormal.map(f => { const insight = insightFor(f, r.value_insights); const style = f.critical ? STATUS_STYLE.red : STATUS_STYLE.yellow; return <li key={f.item} className="rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{f.item}</p>
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-sm font-medium ${style}`}>{f.direction === "low" ? <ArrowDown className="size-3.5" aria-hidden /> : f.direction === "high" ? <ArrowUp className="size-3.5" aria-hidden /> : <AlertTriangle className="size-3.5" aria-hidden />}{f.critical ? "Marked critical by the lab" : DIRECTION_LABEL[f.direction]}</span></div>
          {f.value && <p className="mt-1 text-sm text-muted-foreground">Your value: <span className="font-semibold text-foreground">{f.value}{f.unit ? ` ${f.unit}` : ""}</span>{f.range ? ` · Range ${f.range}${f.unit ? ` ${f.unit}` : ""}` : ""}</p>}
          {insight && <p className="mt-2">{insight.meaning}</p>}
        </li>; })}</ul>}
      {unmatched.length > 0 && <ul className="list-disc space-y-1 pl-5 text-muted-foreground">{unmatched.map(v => <li key={v.item}><span className="font-medium text-foreground">{v.item}: </span>{v.meaning}</li>)}</ul>}
    </section>}

    {nextSteps && <section className="space-y-3" aria-labelledby="next-steps">
      <h2 id="next-steps" className="text-xl font-semibold">What to do next</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {r.specialist_to_consider && <Card className="flex flex-col gap-3"><p className="flex items-center gap-2 font-semibold"><Stethoscope className="size-5 text-primary" aria-hidden />Who to see</p><p className="flex-1">{r.specialist_to_consider}</p>
          <Button className="self-start print:hidden" onClick={() => setFinding(true)}><MapPin aria-hidden />Find a doctor near me</Button>
          {finding && <DoctorFinder specialties={specialtiesIn(r.specialist_to_consider)} onClose={() => setFinding(false)} />}</Card>}
        {r.seek_care_sooner_if.length > 0 && <Card><p className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="size-5 text-primary" aria-hidden />See a doctor sooner if…</p><ul className="list-disc space-y-1 pl-5">{r.seek_care_sooner_if.map(x => <li key={x}>{x}</li>)}</ul></Card>}
      </div>
      {r.tests_to_upload.length > 0 && <div className="space-y-2"><h3 className="flex items-center gap-2 text-lg font-semibold"><FlaskConical className="size-5 text-primary" aria-hidden />Tests to consider</h3>
        <p className="text-sm text-muted-foreground">These would help confirm or rule out the causes above. Upload the reports here once you have them.</p>
        <TestPanelList tests={r.tests_to_upload} /></div>}
    </section>}

    <details className="rounded-xl border border-border bg-card p-4">
      <summary className="cursor-pointer font-medium">Your answers ({answers.length}){about.length > 0 ? " and health profile" : ""}</summary>
      <ol className="mt-3 space-y-2">{answers.map((a, i) => <li key={i} className="text-sm"><p className="text-muted-foreground">{a.question}</p><p className="font-medium">{a.answer}{a.note ? ` · ${a.note}` : ""}</p></li>)}</ol>
      {about.length > 0 && <div className="mt-4"><AboutYou lines={about} /></div>}
    </details>

    <div className="space-y-3 print:hidden">
      <div className="flex flex-wrap gap-2">
        <Button asChild><Link to="/share"><Share2 aria-hidden />Share with my doctor</Link></Button>
        <Button variant="outline" onClick={() => window.print()}><Printer aria-hidden />Print or save as PDF</Button>
        <Button variant="outline" onClick={onNew}><RotateCcw aria-hidden />New check</Button>
      </div>
      {saved && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Check className="size-4 text-primary" aria-hidden />Saved to Past symptom checks</p>}
      {hasReports && <p className="text-sm"><Link to="/insights" className="inline-flex items-center gap-1 font-medium text-primary hover:underline"><Sparkles className="size-4" aria-hidden />See causes across all your reports<ArrowRight className="size-4" aria-hidden /></Link></p>}
    </div>
  </div>;
}
