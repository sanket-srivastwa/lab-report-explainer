import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, ClipboardList, Info, Link2, Loader2, Minus, Phone, Printer, RotateCcw, Sparkles, Stethoscope, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { nextQuestion } from "@/lib/symptom-checker.functions";
import { EMERGENCY_SIGNS, MAX_COMPLAINT, MAX_QUESTIONS, redFlagsInText, type EmergencySign, type InterviewAnswer, type InterviewStep } from "@/lib/symptom-checker";

type QuestionStep = Extract<InterviewStep, { kind: "question" }>;
type DoneStep = Extract<InterviewStep, { kind: "done" }>;
type Turn = { step: QuestionStep; answer?: InterviewAnswer };
type State = {
  phase: "intro" | "screen" | "interview" | "urgent" | "done";
  complaint: string | null;
  emergency: EmergencySign[];
  turns: Turn[];
  done: DoneStep | null;
  urgent: EmergencySign[];
};
const INITIAL: State = { phase: "intro", complaint: null, emergency: [], turns: [], done: null, urgent: [] };
const STORAGE_KEY = "symptom-check-v1";
const load = (): State | null => { try { const raw = sessionStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) as State : null; } catch { return null; } };
const save = (s: State) => { try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* private mode: progress is kept in memory only */ } };
const clear = () => { try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ } };

const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`rounded-xl border border-border bg-card p-5 shadow-card ${className}`}>{children}</div>;
const STRENGTH_LABEL = { strong: "Strong evidence", moderate: "Moderate evidence", weak: "Weak evidence" } as const;

export function SymptomChecker({ fromReports = false }: { fromReports?: boolean }) {
  const [state, setState] = useState<State>(INITIAL);
  const [restored, setRestored] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ask = useServerFn(nextQuestion);

  useEffect(() => { const s = load(); if (s && s.phase !== "intro") setState(s); setRestored(true); }, []);
  useEffect(() => { if (restored) save(state); }, [state, restored]);

  const answers = state.turns.flatMap(t => t.answer ? [t.answer] : []);
  const current = state.turns.at(-1);
  const working = state.done?.working_causes ?? current?.step.working_causes ?? [];

  async function advance(next: State) {
    setState(next); setLoading(true); setError(null);
    try {
      const r = await ask({ data: { complaint: next.complaint, emergency: next.emergency, answers: next.turns.flatMap(t => t.answer ? [t.answer] : []) } });
      if (!r.ok) { setError(r.error); return; }
      const step = r.step;
      if (step.kind === "urgent") setState({ ...next, phase: "urgent", urgent: step.signs });
      else if (step.kind === "done") setState({ ...next, phase: "done", done: step });
      else setState({ ...next, phase: "interview", turns: [...next.turns, { step }] });
    } catch { setError("We couldn't prepare the next question. Please try again."); }
    finally { setLoading(false); }
  }
  const retry = () => void advance(state);

  function startScreen(complaint: string | null) {
    const c = complaint?.trim().slice(0, MAX_COMPLAINT) || null;
    const flags = c ? redFlagsInText(c) : [];
    setState({ ...INITIAL, phase: flags.length ? "urgent" : "screen", complaint: c, urgent: flags });
  }
  function finishScreen(emergency: EmergencySign[]) {
    if (emergency.length) { setState({ ...state, emergency, phase: "urgent", urgent: emergency }); return; }
    void advance({ ...state, emergency: [], phase: "interview", turns: [] });
  }
  function answer(text: string, note: string) {
    if (!current || current.answer || loading) return;
    const a: InterviewAnswer = { question: current.step.text, answer: text, ...(note.trim() ? { note: note.trim().slice(0, 300) } : {}) };
    void advance({ ...state, turns: [...state.turns.slice(0, -1), { ...current, answer: a }] });
  }
  function back() {
    if (loading) return;
    setError(null);
    if (state.phase === "urgent") {
      // Undo the answer that raised the flag, or return to the screen.
      const turns = state.turns.map((t, i) => i === state.turns.length - 1 ? { step: t.step } : t);
      setState({ ...state, phase: turns.length ? "interview" : state.complaint && redFlagsInText(state.complaint).length ? "intro" : "screen", emergency: [], urgent: [], turns });
      return;
    }
    const unanswer = (turns: Turn[]) => turns.map((t, i) => i === turns.length - 1 ? { step: t.step } : t);
    // From the result, or after a failed request: reopen the last question instead of dropping it.
    if (state.phase === "done" || current?.answer) { setState({ ...state, phase: "interview", done: null, turns: unanswer(state.turns) }); return; }
    if (state.turns.length <= 1) { setState({ ...state, phase: "screen", turns: [] }); return; }
    setState({ ...state, turns: unanswer(state.turns.slice(0, -1)) });
  }
  function restart() { clear(); setError(null); setState(INITIAL); }

  return <div className="mx-auto max-w-5xl space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-semibold"><Stethoscope className="size-7 text-primary" aria-hidden />Symptom check</h1>
        <p className="mt-1 text-muted-foreground">A few questions, one at a time, like a doctor taking your history. Your reports are used to choose them.</p>
      </div>
      {state.phase !== "intro" && <Button variant="ghost" size="sm" onClick={restart} className="print:hidden"><RotateCcw aria-hidden />Start over</Button>}
    </div>

    {state.phase === "intro" && <Intro fromReports={fromReports} onStart={startScreen} />}
    {state.phase === "screen" && <EmergencyScreen onDone={finishScreen} onBack={() => setState({ ...state, phase: "intro" })} loading={loading} />}
    {state.phase === "urgent" && <Urgent signs={state.urgent} onBack={back} />}

    {state.phase === "interview" && <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-4">
        <Progress answered={answers.length} />
        {current && !current.answer ? <QuestionCard key={state.turns.length} step={current.step} number={state.turns.length} onAnswer={answer} onBack={back} disabled={loading} />
          : loading ? <Card><p role="status" className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />{answers.length ? "Thinking about your answer…" : "Reading your reports to choose the first question…"}</p></Card>
          : !error ? <Card className="flex items-center justify-between gap-3"><p>Pick up where you left off.</p><Button onClick={retry}>Continue</Button></Card> : null}
        {error && <ErrorBox message={error} onRetry={retry} onBack={state.turns.length ? back : undefined} />}
        {answers.length > 0 && <AnswerList answers={answers} />}
      </div>
      <Thinking causes={working} />
    </div>}

    {state.phase === "done" && state.done && <Result step={state.done} answers={answers} complaint={state.complaint} onBack={back} />}
    <p className="border-t border-border pt-4 text-sm text-muted-foreground">This check suggests likely causes to discuss with a doctor. It is not a diagnosis and does not replace an examination. If you feel very unwell, seek urgent care.</p>
  </div>;
}

function Intro({ fromReports, onStart }: { fromReports: boolean; onStart: (complaint: string | null) => void }) {
  const [complaint, setComplaint] = useState("");
  return <div className="grid gap-4 md:grid-cols-2">
    <Card className={`flex flex-col gap-3 ${fromReports ? "ring-2 ring-primary" : ""}`}>
      <p className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="size-5 text-primary" aria-hidden />Start from my reports</p>
      <p className="flex-1 text-muted-foreground">We'll ask about the results that are outside range across your reports, and narrow down what may be causing them.</p>
      <Button onClick={() => onStart(null)}>Start from my reports</Button>
    </Card>
    <Card className="flex flex-col gap-3">
      <label htmlFor="complaint" className="flex items-center gap-2 text-lg font-semibold"><ClipboardList className="size-5 text-primary" aria-hidden />What's bothering you most?</label>
      <Textarea id="complaint" value={complaint} maxLength={MAX_COMPLAINT} rows={3} placeholder="e.g. Tired all the time for two months, short of breath on stairs" onChange={e => setComplaint(e.target.value)} />
      <Button variant="outline" disabled={!complaint.trim()} onClick={() => onStart(complaint)}>Start with this</Button>
    </Card>
  </div>;
}

function EmergencyScreen({ onDone, onBack, loading }: { onDone: (signs: EmergencySign[]) => void; onBack: () => void; loading: boolean }) {
  const [picked, setPicked] = useState<EmergencySign[]>([]);
  const toggle = (id: EmergencySign) => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  return <Card className="space-y-4">
    <div><p className="text-lg font-semibold">First, a quick safety check</p><p className="text-muted-foreground">Do you have any of these right now, or did they start in the last few days?</p></div>
    <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="sr-only">Warning signs</legend>
      {EMERGENCY_SIGNS.map(s => <label key={s.id} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${picked.includes(s.id) ? "border-status-red-fg/40 bg-status-red-bg" : "border-border"}`}>
        <input type="checkbox" className="mt-1 size-4" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} /><span>{s.label}</span>
      </label>)}
    </fieldset>
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
      <Button variant="ghost" onClick={onBack}><ArrowLeft aria-hidden />Back</Button>
      {picked.length ? <Button variant="destructive" onClick={() => onDone(picked)}>Continue</Button>
        : <Button onClick={() => onDone([])} disabled={loading}>{loading && <Loader2 className="animate-spin" aria-hidden />}None of these, continue</Button>}
    </div>
  </Card>;
}

function Urgent({ signs, onBack }: { signs: EmergencySign[]; onBack: () => void }) {
  const labels = signs.map(id => EMERGENCY_SIGNS.find(s => s.id === id)?.label ?? id);
  return <div role="alert" className="space-y-4 rounded-xl border-2 border-status-red-fg/40 bg-status-red-bg p-6 text-status-red-fg">
    <p className="flex items-center gap-2 text-2xl font-semibold"><AlertTriangle className="size-7 shrink-0" aria-hidden />Please get medical help now</p>
    <p className="text-foreground">You mentioned: <span className="font-semibold">{labels.join("; ")}</span>. This can be a sign of something that needs urgent attention, so we've paused the questions.</p>
    <p className="flex items-start gap-2 text-foreground"><Phone className="mt-0.5 size-5 shrink-0" aria-hidden />Call your local emergency number (112 in India and Europe, 911 in the US, 999 in the UK) or go to the nearest emergency department. If you can't, contact a doctor straight away.</p>
    <Button variant="outline" onClick={onBack} className="bg-background">I chose this by mistake</Button>
  </div>;
}

function Progress({ answered }: { answered: number }) {
  const pct = Math.min(100, Math.round((answered / MAX_QUESTIONS) * 100));
  return <div className="space-y-1"><div className="flex justify-between text-sm text-muted-foreground"><span>{answered} answered</span><span>Usually 6–10 questions</span></div>
    <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={MAX_QUESTIONS} aria-valuenow={answered} aria-label="Questions answered"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
  </div>;
}

function QuestionCard({ step, number, onAnswer, onBack, disabled }: { step: QuestionStep; number: number; onAnswer: (answer: string, note: string) => void; onBack: () => void; disabled: boolean }) {
  const [note, setNote] = useState("");
  const [why, setWhy] = useState(false);
  const [more, setMore] = useState(false);
  return <Card className="space-y-5">
    <div className="space-y-2">
      <p className="text-sm font-medium text-primary">Question {number}</p>
      <h2 className="text-2xl font-semibold leading-snug">{step.text}</h2>
      {step.why_asking && <div><button type="button" className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-2 hover:underline" aria-expanded={why} onClick={() => setWhy(v => !v)}><Info className="size-4" aria-hidden />Why we're asking</button>{why && <p className="mt-1 text-sm text-muted-foreground">{step.why_asking}</p>}</div>}
    </div>
    <div role="group" aria-label="Your answer" className="grid gap-2 sm:grid-cols-2">
      {step.options.map(o => <Button key={o} variant={o === "Not sure" ? "ghost" : "outline"} size="lg" className="h-auto min-h-12 justify-start whitespace-normal py-3 text-left text-base" disabled={disabled} onClick={() => onAnswer(o, note)}>{o}</Button>)}
    </div>
    <div className="space-y-2">
      {more ? <Textarea aria-label="Add a detail (optional)" value={note} maxLength={300} rows={2} placeholder="Anything to add? e.g. only after meals, started in June" onChange={e => setNote(e.target.value)} />
        : <button type="button" className="text-sm text-primary underline-offset-2 hover:underline" onClick={() => setMore(true)}>Add a detail</button>}
    </div>
    <Button variant="ghost" size="sm" onClick={onBack} disabled={disabled}><ArrowLeft aria-hidden />Back</Button>
  </Card>;
}

function Thinking({ causes }: { causes: DoneStep["working_causes"] }) {
  const body = causes.length ? <ol className="space-y-2">{causes.map((c, i) => {
    const Icon = c.change === "up" ? ArrowUp : c.change === "down" ? ArrowDown : c.change === "new" ? Sparkles : Minus;
    const change = c.change === "up" ? "more likely after your last answer" : c.change === "down" ? "less likely after your last answer" : c.change === "new" ? "newly considered" : "unchanged";
    return <li key={c.title} className="flex items-start gap-2"><span className="w-5 shrink-0 text-muted-foreground">{i + 1}.</span><div className="min-w-0 flex-1"><p className="font-medium">{c.title}</p><p className="text-xs text-muted-foreground">{STRENGTH_LABEL[c.strength]}</p></div><Icon className={`mt-1 size-4 shrink-0 ${c.change === "up" ? "text-status-red-fg" : "text-muted-foreground"}`} aria-label={change} /></li>;
  })}</ol> : <p className="text-sm text-muted-foreground">This fills in as you answer.</p>;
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

function Result({ step, answers, complaint, onBack }: { step: DoneStep; answers: InterviewAnswer[]; complaint: string | null; onBack: () => void }) {
  const r = step.result;
  return <div className="space-y-6">
    <Card><p className="text-lg font-medium">{r.summary}</p>{complaint && <p className="mt-2 text-sm text-muted-foreground">You started with: “{complaint}”</p>}</Card>
    {r.likely_causes.length > 0 && <section className="space-y-3"><h2 className="text-xl font-semibold">Likely causes</h2><p className="text-sm text-muted-foreground">Ranked from your answers and your reports. A doctor must confirm any cause.</p>
      <ol className="space-y-3">{r.likely_causes.map((c, i) => <li key={c.title}><Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-lg font-semibold"><span className="mr-2 text-muted-foreground">{i + 1}.</span>{c.title}</p><span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-sm font-medium">{STRENGTH_LABEL[c.strength]}</span></div>
        <div className="grid gap-4 md:grid-cols-2"><div><p className="font-medium">Points toward it</p><ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">{c.evidence_for.map(e => <li key={e}>{e}</li>)}</ul></div>
          {c.evidence_against.length > 0 && <div><p className="font-medium">Points away from it</p><ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">{c.evidence_against.map(e => <li key={e}>{e}</li>)}</ul></div>}</div>
        {c.what_would_confirm && <p><span className="font-medium">What would confirm it: </span><span className="text-muted-foreground">{c.what_would_confirm}</span></p>}
      </Card></li>)}</ol></section>}
    {r.tests_to_upload.length > 0 && <section className="space-y-3"><h2 className="text-xl font-semibold">Tests that would settle it</h2>
      <ul className="grid gap-3 md:grid-cols-2">{r.tests_to_upload.map(t => <li key={t.test} className="flex items-start justify-between gap-3 rounded-lg border border-dashed border-primary/40 bg-card p-4"><div className="flex gap-3"><Link2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden /><div><p className="font-medium">{t.test}</p><p className="text-muted-foreground">{t.reason}</p></div></div><Button asChild size="sm" variant="outline" className="shrink-0 print:hidden"><Link to="/upload"><Upload aria-hidden />Upload</Link></Button></li>)}</ul></section>}
    <div className="grid gap-4 md:grid-cols-2">
      {r.specialist_to_consider && <Card><p className="mb-1 flex items-center gap-2 font-semibold"><Stethoscope className="size-5 text-primary" aria-hidden />Who to see</p><p>{r.specialist_to_consider}</p></Card>}
      {r.seek_care_sooner_if.length > 0 && <Card><p className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="size-5 text-primary" aria-hidden />See a doctor sooner if…</p><ul className="list-disc space-y-1 pl-5">{r.seek_care_sooner_if.map(x => <li key={x}>{x}</li>)}</ul></Card>}
    </div>
    <AnswerList answers={answers} />
    <div className="flex flex-wrap gap-2 print:hidden">
      <Button variant="outline" onClick={() => window.print()}><Printer aria-hidden />Print for doctor</Button>
      <Button asChild variant="outline"><Link to="/insights">See health picture</Link></Button>
      <Button variant="ghost" onClick={onBack}><ArrowLeft aria-hidden />Change my last answer</Button>
    </div>
  </div>;
}
