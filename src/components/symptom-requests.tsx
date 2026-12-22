import { useEffect, useMemo, useState } from "react";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Send, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ImmersiveShell } from "@/components/immersive-shell";
import { Urgent } from "@/components/symptom-checker";
import { supabase } from "@/integrations/supabase/client";
import { activeScope, setActivePerson, useActiveScope } from "@/lib/active-person";
import { ext, type SymptomRequestsRow } from "@/lib/db-ext";
import { splitQuestions } from "@/lib/doctor-questions";
import { DOCTOR_ANSWERS_PREFIX } from "@/lib/symptom-history";
import { redFlagsInText, type EmergencySign, type InterviewAnswer } from "@/lib/symptom-checker";
import { answerSymptomRequest } from "@/lib/symptom-requests.functions";

export type OpenRequest = Pick<SymptomRequestsRow, "id" | "member_id" | "doctor_name" | "patient_name" | "message" | "created_at">;

/** Doctors' requests for a symptom check that this account hasn't answered yet (any person in the family). */
export const openRequestsQuery = (userId: string) => queryOptions({
  queryKey: ["symptom-requests", userId],
  queryFn: async (): Promise<OpenRequest[]> => {
    const { data, error } = await ext(supabase).from("symptom_requests")
      .select("id, member_id, doctor_name, patient_name, message, created_at")
      .eq("patient_user_id", userId).eq("status", "open").order("created_at", { ascending: false }).limit(10);
    if (error) { console.error("[symptom-request] could not load", error.message); return []; }
    return data ?? [];
  },
  staleTime: 60_000,
});

/** A doctor's questions the patient has answered: shown on the Share page under that doctor. */
export type AnsweredQuestions = { id: string; share_id: string; doctor_name: string; completed_at: string | null; answers: InterviewAnswer[] };

export const answeredQuestionsQuery = (userId: string) => queryOptions({
  queryKey: ["answered-questions", userId],
  queryFn: async (): Promise<AnsweredQuestions[]> => {
    const { data: done, error } = await ext(supabase).from("symptom_requests")
      .select("id, share_id, doctor_name, completed_at, symptom_check_id")
      .eq("patient_user_id", userId).eq("status", "done").order("completed_at", { ascending: false }).limit(100);
    if (error) { console.error("[symptom-request] could not load answers", error.message); return []; }
    const ids = (done ?? []).flatMap(r => r.symptom_check_id ? [r.symptom_check_id] : []);
    if (!ids.length) return [];
    const { data: checks } = await ext(supabase).from("symptom_checks").select("id, answers").in("id", ids);
    const byId = new Map((checks ?? []).map(c => [c.id, Array.isArray(c.answers) ? c.answers as unknown as InterviewAnswer[] : []]));
    return (done ?? []).flatMap(r => r.symptom_check_id && byId.has(r.symptom_check_id)
      ? [{ id: r.id, share_id: r.share_id, doctor_name: r.doctor_name, completed_at: r.completed_at, answers: byId.get(r.symptom_check_id)! }] : []);
  },
});

/** A slim reminder on every signed-in page while a doctor is waiting for answers; answering happens on the Share page. */
export function SymptomRequestBanner({ userId }: { userId: string }) {
  const { data = [] } = useQuery(openRequestsQuery(userId));
  const onShare = useRouterState({ select: s => s.location.pathname === "/share" });
  const { personId } = useActiveScope();
  // The Share page already lists the selected person's questions; the banner points to anyone else's.
  const r = onShare ? data.find(x => x.member_id !== personId) : data[0];
  if (!r) return null;
  const questions = splitQuestions(r.message);
  const more = data.slice(1).reduce((n, x) => n + splitQuestions(x.message).length, 0) + questions.length - 1;
  return (
    <div role="status" className="border-b border-border bg-accent/60">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3 px-4 py-3">
        <Stethoscope className="size-5 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1">
          <span className="font-medium">{r.doctor_name}</span> asked {r.member_id ? `about ${r.patient_name}` : "you"}: <span className="text-muted-foreground">“{questions[0]}”{more > 0 ? ` and ${more} more question${more === 1 ? "" : "s"}` : ""}</span>
        </p>
        <Button asChild size="sm"><Link to="/share" hash="doctor-questions" onClick={() => setActivePerson(r.member_id)}>Answer</Link></Button>
      </div>
    </div>
  );
}

type Item = { request: OpenRequest; index: number; question: string; last: boolean };
const storeKey = (id: string) => `doctor-questions:${id}`;
function loadAnswers(r: OpenRequest): string[] {
  const n = splitQuestions(r.message).length;
  try { const saved = JSON.parse(sessionStorage.getItem(storeKey(r.id)) ?? "null") as unknown; if (Array.isArray(saved)) return Array.from({ length: n }, (_, i) => String(saved[i] ?? "")); } catch { /* start empty */ }
  return Array.from({ length: n }, () => "");
}

/**
 * Doctors' requests for one person on the Symptom check page: the green box with the doctors' own questions.
 * Every waiting question plays in one full-screen sitting, one after another. Each request is sent as soon as its
 * last question is answered, so stopping halfway keeps what's done; reopening loads only the unanswered questions.
 * Answers are saved as a symptom check for that person and go to the asking doctor only. Not the AI symptom check.
 */
export function DoctorQuestions({ requests }: { requests: OpenRequest[] }) {
  const qc = useQueryClient();
  const answer = useServerFn(answerSymptomRequest);
  // Kept for the whole visit: sent requests leave the open list but stay on screen as done.
  const [list, setList] = useState(requests);
  useEffect(() => { setList(l => [...l, ...requests.filter(r => !l.some(x => x.id === r.id))]); }, [requests]);
  const [answers, setAnswers] = useState<Record<string, string[]>>(() => Object.fromEntries(requests.map(r => [r.id, loadAnswers(r)])));
  useEffect(() => { setAnswers(a => ({ ...Object.fromEntries(list.filter(r => !a[r.id]).map(r => [r.id, loadAnswers(r)])), ...a })); }, [list]);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [step, setStep] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAnswers, setShowAnswers] = useState(false);
  const [urgent, setUrgent] = useState<EmergencySign[]>([]);
  useEffect(() => { for (const [id, a] of Object.entries(answers)) { if (sent.has(id)) continue; try { sessionStorage.setItem(storeKey(id), JSON.stringify(a)); } catch { /* memory only */ } } }, [answers, sent]);

  const items: Item[] = useMemo(() => list.flatMap(r => { const qs = splitQuestions(r.message); return qs.map((question, index) => ({ request: r, index, question, last: index === qs.length - 1 })); }), [list]);
  const pending = items.flatMap((it, i) => sent.has(it.request.id) ? [] : [i]);
  const allSent = list.length > 0 && pending.length === 0;
  const answerOf = (it: Item) => answers[it.request.id]?.[it.index] ?? "";
  const doctors = [...new Set(list.map(r => r.doctor_name))];
  const doctorText = doctors.join(" and ");
  const first = list[0];
  const who = first?.member_id ? first.patient_name : "you";
  const doneCount = items.filter(it => sent.has(it.request.id)).length;

  async function sendRequest(r: OpenRequest): Promise<boolean> {
    const qs = splitQuestions(r.message);
    const pairs: InterviewAnswer[] = qs.map((q, i) => ({ question: q, answer: (answers[r.id]?.[i] ?? "").trim() }));
    const { userId } = activeScope();
    const { data, error: saveError } = await ext(supabase).from("symptom_checks").insert({
      user_id: userId ?? "", member_id: r.member_id, complaint: `${DOCTOR_ANSWERS_PREFIX}${r.doctor_name}`, answers: pairs as never, result: null,
    }).select("id").single();
    if (saveError || !data) { setError("Could not save your answers. Please try again."); return false; }
    const res = await answer({ data: { request_id: r.id, symptom_check_id: data.id } }).catch(() => ({ ok: false as const, error: "Could not send your answers to the doctor." }));
    if (!res.ok) { setError(res.error); return false; }
    // Code, not AI, watches for warning signs in what the patient wrote.
    const flags = pairs.flatMap(p => redFlagsInText(p.answer));
    if (flags.length) setUrgent(u => [...new Set([...u, ...flags])]);
    setSent(s => new Set(s).add(r.id));
    try { sessionStorage.removeItem(storeKey(r.id)); } catch { /* ignore */ }
    void qc.invalidateQueries({ queryKey: ["symptom-checks"] });
    void qc.invalidateQueries({ queryKey: ["answered-questions"] });
    return true;
  }

  async function next() {
    if (step == null) return;
    const it = items[step]!;
    const after = pending.filter(i => i > step);
    if (it.last) {
      setSending(true); setError(null);
      const ok = await sendRequest(it.request);
      setSending(false);
      if (!ok) return;
    }
    if (after.length) { setStep(after[0]!); return; }
    setStep(null);
    void qc.invalidateQueries({ queryKey: ["symptom-requests"] });
  }
  const start = () => { setError(null); setStep(pending.find(i => !answerOf(items[i]!).trim()) ?? pending[0] ?? null); };

  const current = step == null ? null : items[step]!;
  const position = step == null ? 0 : pending.indexOf(step);
  const isFinal = step != null && pending.at(-1) === step;
  const before = step == null ? [] : pending.filter(i => i < step);
  if (!first) return null;
  return (
    <div className="space-y-4">
      <div className="space-y-4 rounded-xl border border-primary/30 bg-accent/50 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-2">
            <p className="flex items-center gap-2 font-medium"><Stethoscope className="size-5 shrink-0 text-primary" aria-hidden />{doctorText} {doctors.length > 1 ? "have" : "has"} {items.length === 1 ? "a question" : "questions"} for {who}</p>
            <ol className="list-decimal space-y-0.5 pl-5">
              {items.map((it, i) => <li key={i} className={sent.has(it.request.id) ? "text-muted-foreground" : ""}>{it.question}{sent.has(it.request.id) && <CheckCircle2 className="ml-1.5 inline size-4 text-primary" aria-label="answered" />}{doctors.length > 1 && <span className="text-sm text-muted-foreground"> · {it.request.doctor_name}</span>}</li>)}
            </ol>
            {allSent
              ? <p role="status" className="flex items-center gap-2 font-medium text-primary"><CheckCircle2 className="size-5" aria-hidden />Your answers were sent to {doctorText}.</p>
              : <p className="text-sm text-muted-foreground">{doneCount ? `${doneCount} of ${items.length} answered and sent. ` : ""}When you finish, your answers are sent to {doctorText}. Only these answers are shared.</p>}
          </div>
          {!allSent && <Button size="lg" className="shrink-0" onClick={start}>Answer doctor's questions</Button>}
          {doneCount > 0 && allSent && <Button variant="outline" className="shrink-0" aria-expanded={showAnswers} onClick={() => setShowAnswers(v => !v)}>{showAnswers ? "Hide my answers" : "See my answers"}</Button>}
        </div>
        {allSent && showAnswers && <ul className="space-y-2 border-t border-primary/20 pt-3">{items.map((it, i) => <li key={i}><span className="block text-sm text-muted-foreground">{it.question}</span>{answerOf(it)}</li>)}</ul>}
      </div>
      {urgent.length > 0 && <Urgent signs={urgent} paused="here: your answers were sent to your doctor, but please do not wait for a reply" />}

      {current && step != null && (
        <ImmersiveShell title={`${current.request.doctor_name}'s questions`} stepKey={step} progress={(position + 1) / pending.length}
          onClose={() => setStep(null)} closeLabel="Close (your answers are kept)"
          footer={<p className="text-center text-sm text-muted-foreground">Not a diagnosis. If you feel very unwell, seek urgent care.</p>}>
          <div className="space-y-6">
            <p className="text-sm text-muted-foreground">Question {position + 1} of {pending.length}</p>
            <label htmlFor="doctor-answer" className="block text-2xl font-semibold leading-snug sm:text-3xl">{current.question}</label>
            <Textarea id="doctor-answer" key={step} autoFocus rows={5} maxLength={1000} value={answerOf(current)} className="text-lg"
              onChange={e => { const v = e.target.value; setAnswers(a => ({ ...a, [current.request.id]: (a[current.request.id] ?? []).map((x, i) => i === current.index ? v : x) })); }}
              placeholder="Type your answer" />
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <div className="flex items-center justify-between gap-3">
              {before.length ? <Button variant="ghost" size="lg" disabled={sending} onClick={() => setStep(before.at(-1)!)}><ArrowLeft aria-hidden />Back</Button> : <span />}
              <Button size="lg" disabled={!answerOf(current).trim() || sending} onClick={() => void next()}>
                {sending ? <Loader2 className="animate-spin" aria-hidden /> : isFinal ? <Send aria-hidden /> : null}
                {isFinal ? `Send to ${doctorText}` : "Next"}{!isFinal && !sending && <ArrowRight aria-hidden />}
              </Button>
            </div>
          </div>
        </ImmersiveShell>
      )}
    </div>
  );
}
