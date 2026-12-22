import { useEffect, useState } from "react";
import { answeredQuestionsQuery, DoctorQuestions, openRequestsQuery } from "@/components/symptom-requests";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { BadgeCheck, ChevronDown, Eye, Loader2, MessageSquareText, Share2, ShieldCheck, StopCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useActiveScope } from "@/lib/active-person";
import { SHARE_DURATIONS, type PublicDoctor, type ShareDuration } from "@/lib/doctor";
import { personKey, type PersonId } from "@/lib/family";
import { familyQuery } from "@/lib/family-client";
import { displayName } from "@/lib/profile";
import { reportsQuery } from "@/lib/reports-query";
import { findDoctorByCode, listMyShares, shareWithDoctor, stopSharing, type MyShare } from "@/lib/sharing.functions";

export const Route = createFileRoute("/_authenticated/share")({
  validateSearch: z.object({ code: z.string().max(20).optional() }),
  head: () => ({ meta: [{ title: "Share with doctor · CareThread" }, { name: "description", content: "Share reports and symptoms with the doctor you're seeing, and stop any time." }] }),
  component: SharePage,
});

const dateText = (iso: string | null) => iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

/** The person picked in the header, with a display name: the whole page is about them only. */
function useSelectedPerson(): { id: PersonId; name: string; isMe: boolean } {
  const { user } = Route.useRouteContext();
  const { personId } = useActiveScope();
  const { data: family = [] } = useQuery(familyQuery(user.id));
  if (!personId) return { id: null, name: displayName(user.user_metadata) || "you", isMe: true };
  return { id: personId, name: family.find(m => m.id === personId)?.name ?? "this family member", isMe: false };
}

function SharePage() {
  const { code: fromQr } = Route.useSearch();
  const person = useSelectedPerson();
  return (
    <div className="mx-auto max-w-2xl space-y-10">
      <div className="space-y-2">
        <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight"><Share2 className="size-7 text-primary" aria-hidden />Share with your doctor</h1>
        <p className="text-lg text-muted-foreground">Ask your doctor for their clinic code, or scan the QR code at their clinic. You choose what to share, and you can stop at any time.</p>
        <p className="text-muted-foreground">{person.isMe ? "Showing your own sharing." : `Showing ${person.name}'s sharing.`} To share someone else's records, switch person at the top.</p>
      </div>
      <DoctorQuestionsSection />
      <NewShare initialCode={fromQr ?? ""} />
      <MyShares />
    </div>
  );
}

/** Doctors' questions waiting for an answer from the selected person. */
function DoctorQuestionsSection() {
  const { user } = Route.useRouteContext();
  const { personId } = useActiveScope();
  const { data: all = [] } = useQuery(openRequestsQuery(user.id));
  const open = all.filter(r => r.member_id === personId);
  // People stay on screen for this visit, so the "sent" confirmation doesn't vanish when the last answer goes.
  const [people, setPeople] = useState<string[]>([]);
  useEffect(() => { setPeople(p => [...p, ...[...new Set(open.map(r => r.member_id ?? "me"))].filter(k => !p.includes(k))]); }, [open]);
  if (!people.length) return null;
  return (
    <section id="doctor-questions" aria-labelledby="doctor-questions-heading" className="scroll-mt-24 space-y-3">
      <h2 id="doctor-questions-heading" className="text-2xl font-semibold">Questions from your doctor</h2>
      {people.map(k => <DoctorQuestions key={k} requests={open.filter(r => (r.member_id ?? "me") === k)} />)}
    </section>
  );
}

function NewShare({ initialCode }: { initialCode: string }) {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();
  const find = useServerFn(findDoctorByCode);
  const share = useServerFn(shareWithDoctor);
  const selected = useSelectedPerson();
  const person = selected.id;
  const [code, setCode] = useState(initialCode);
  const [doctor, setDoctor] = useState<PublicDoctor | null>(null);
  const [what, setWhat] = useState<"all" | "pick">("all");
  const [picked, setPicked] = useState<string[]>([]);
  const [symptoms, setSymptoms] = useState(true);
  const [duration, setDuration] = useState<ShareDuration>("6m");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const { data: reports = [] } = useQuery({ ...reportsQuery({ userId: user.id, personId: person }), enabled: !!doctor && what === "pick" });
  const personName = selected.isMe ? "you" : selected.name;

  async function lookUp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setDone(null);
    const r = await find({ data: { code } }).catch(() => ({ ok: false as const, error: "Could not check the code. Please try again." }));
    setBusy(false);
    if (r.ok) setDoctor(r.doctor); else setError(r.error);
  }
  async function confirm() {
    if (what === "pick" && !picked.length) { setError("Choose at least one report, or share all reports."); return; }
    setBusy(true); setError(null);
    const r = await share({ data: { code, member_id: person, report_ids: what === "pick" ? picked : null, include_symptoms: symptoms, duration } })
      .catch(() => ({ ok: false as const, error: "Could not share right now. Please try again." }));
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setDone(`${selected.isMe ? "Your" : `${selected.name}'s`} records are now shared with ${doctor!.full_name}.`);
    setDoctor(null); setCode(""); setPicked([]); setWhat("all");
    await qc.invalidateQueries({ queryKey: ["my-shares"] });
  }

  if (!doctor) {
    return (
      <form onSubmit={lookUp} className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <label className="block space-y-2">
          <span className="text-base font-medium">Clinic code</span>
          <Input value={code} onChange={e => setCode(e.target.value.toUpperCase())} maxLength={9} autoComplete="off" placeholder="e.g. K7M2QX" className="h-12 font-mono text-xl tracking-widest" />
        </label>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {done && <p role="status" className="flex items-center gap-2 text-primary"><BadgeCheck className="size-5" aria-hidden />{done}</p>}
        <Button type="submit" size="lg" disabled={busy || code.trim().length < 6}>{busy && <Loader2 className="size-4 animate-spin" aria-hidden />}Find my doctor</Button>
      </form>
    );
  }

  return (
    <div className="space-y-6 rounded-2xl border border-border bg-card p-5">
      <div className="flex gap-3 rounded-xl bg-muted p-4">
        <ShieldCheck className="size-6 shrink-0 text-primary" aria-hidden />
        <div>
          <p className="text-lg font-semibold">{doctor.full_name}</p>
          <p className="text-muted-foreground">{doctor.specialty} · {doctor.clinic_name}, {doctor.city}</p>
          <p className="text-sm text-muted-foreground">Verified registration {doctor.registration_number} · {doctor.council}</p>
        </div>
      </div>
      <p className="font-medium">Is this the doctor you're seeing? Only continue if it is.</p>

      <div className="rounded-xl border border-border p-4">
        <p className="font-medium">Sharing {selected.isMe ? `your own records${selected.name !== "you" ? ` (${selected.name})` : ""}` : `${selected.name}'s records`}</p>
        <p className="text-sm text-muted-foreground">The doctor sees only this person. To share someone else, switch person at the top and share again.</p>
      </div>

      <Choice legend="What to share" value={what} onChange={v => setWhat(v as "all" | "pick")}
        options={[["all", "All reports, including ones I add later"], ["pick", "Only reports I choose"]]} />
      {what === "pick" && (
        <fieldset className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-border p-3">
          <legend className="sr-only">Reports to share</legend>
          {!reports.length && <p className="text-muted-foreground">No reports for {personName} yet.</p>}
          {reports.filter(r => r.status === "done").map(r => (
            <label key={r.id} className="flex items-center gap-3 rounded-lg p-2 hover:bg-muted">
              <input type="checkbox" className="size-4" checked={picked.includes(r.id)} onChange={e => setPicked(x => e.target.checked ? [...x, r.id] : x.filter(id => id !== r.id))} />
              <span>{r.title || r.lab_name || "Report"} <span className="text-muted-foreground">· {dateText(r.report_date ?? r.created_at)}</span></span>
            </label>
          ))}
        </fieldset>
      )}
      <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-4" checked={symptoms} onChange={e => setSymptoms(e.target.checked)} /><span>Include symptom checks (your answers about how you feel)</span></label>
      <p className="-mt-3 text-sm text-muted-foreground">Basic details (age, sex, height, weight), allergies, regular medicines and conditions from the health profile are always included, so the doctor can read results safely.</p>

      <Choice legend="For how long?" value={duration} onChange={v => setDuration(v as ShareDuration)} options={SHARE_DURATIONS.map(d => [d.id, d.label] as [string, string])} />

      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="lg" onClick={() => void confirm()} disabled={busy}>{busy && <Loader2 className="size-4 animate-spin" aria-hidden />}Share with {doctor.full_name}</Button>
        <Button variant="ghost" size="lg" onClick={() => { setDoctor(null); setError(null); }}>Cancel</Button>
      </div>
    </div>
  );
}

function MyShares() {
  const list = useServerFn(listMyShares);
  const { data, isLoading } = useQuery({ queryKey: ["my-shares"], queryFn: async () => { const r = await list(); return r.ok ? r.shares : []; } });
  const selected = useSelectedPerson();
  const shares = (data ?? []).filter(s => s.member_id === selected.id);
  if (isLoading) return null;
  return (
    <section aria-labelledby="my-shares" className="space-y-3">
      <h2 id="my-shares" className="text-2xl font-semibold">Shared with doctors</h2>
      {!shares.length && <p className="text-muted-foreground">{selected.isMe ? "You haven't shared your records with a doctor yet." : `${selected.name}'s records aren't shared with a doctor yet.`}</p>}
      <ul className="space-y-3">{shares.map(s => <ShareRow key={s.id} s={s} />)}</ul>
    </section>
  );
}

const SHOW_ACCESS_LOG = false;

function ShareRow({ s }: { s: MyShare }) {
  const qc = useQueryClient();
  const stop = useServerFn(stopSharing);
  const m = useMutation({ mutationFn: async () => { const r = await stop({ data: { share_id: s.id } }); if (!r.ok) throw new Error("Could not stop sharing. Please try again."); }, onSuccess: () => qc.invalidateQueries({ queryKey: ["my-shares"] }) });
  const [showLog, setShowLog] = useState(false);
  const [showAnswers, setShowAnswers] = useState(false);
  const { user } = Route.useRouteContext();
  const { data: answered = [] } = useQuery(answeredQuestionsQuery(user.id));
  const mine = answered.filter(a => a.share_id === s.id);
  const answerCount = mine.reduce((n, a) => n + a.answers.length, 0);
  const active = s.state === "active";
  return (
    <li className={`space-y-2 rounded-2xl border border-border p-4 ${active ? "bg-card" : "bg-muted/50"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-lg font-medium">{s.doctor.full_name} <span className="font-normal text-muted-foreground">· {s.doctor.specialty}</span></p>
          <p className="text-muted-foreground">{s.patient_name}'s records · {s.report_count == null ? "all reports" : `${s.report_count} report${s.report_count === 1 ? "" : "s"}`}{s.include_symptoms ? " and symptom checks" : ""}</p>
          <p className="text-sm text-muted-foreground">
            {active ? (s.expires_at ? `Shared until ${dateText(s.expires_at)}` : "Shared until you stop it") : s.state === "expired" ? `Ended ${dateText(s.expires_at)}` : "Stopped"}
            {s.last_viewed_at ? ` · last viewed ${dateText(s.last_viewed_at)}` : " · not viewed yet"}
          </p>
        </div>
        {active && <Button variant="outline" onClick={() => m.mutate()} disabled={m.isPending} className="text-destructive">{m.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <StopCircle className="size-4" aria-hidden />}Stop sharing</Button>}
      </div>
      {/* Hidden for now (owner's call, 22 Dec 2026): the log is still written, just not shown. Set SHOW_ACCESS_LOG to bring it back. */}
      {SHOW_ACCESS_LOG && s.access.length > 0 && <Button variant="ghost" size="sm" onClick={() => setShowLog(v => !v)}><Eye className="size-4" aria-hidden />{showLog ? "Hide" : "See"} when the doctor looked</Button>}
      {SHOW_ACCESS_LOG && showLog && <ul className="space-y-1 pl-2 text-sm">{s.access.map((a, i) => <li key={i}>{a.action} · {a.at ? new Date(a.at).toLocaleString("en-IN") : ""}</li>)}</ul>}
      {mine.length > 0 && (
        <div className="rounded-xl border border-border">
          <button type="button" aria-expanded={showAnswers} onClick={() => setShowAnswers(v => !v)} className="flex w-full items-center gap-3 p-3 text-left">
            <MessageSquareText className="size-4 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1"><span className="block font-medium">Your answers to {s.doctor.full_name}'s questions</span><span className="block text-sm text-muted-foreground">{answerCount} answer{answerCount === 1 ? "" : "s"} · latest {dateText(mine[0]!.completed_at)}</span></span>
            <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${showAnswers ? "rotate-180" : ""}`} aria-hidden />
          </button>
          {showAnswers && (
            <div className="divide-y divide-border border-t border-border">
              {mine.map(a => (
                <div key={a.id} className="space-y-2 p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Sent {dateText(a.completed_at)}</p>
                  <dl className="space-y-2">{a.answers.map((x, i) => <div key={i}><dt className="text-sm text-muted-foreground">{x.question}</dt><dd>{x.answer}</dd></div>)}</dl>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {m.error && <p role="alert" className="text-destructive">{m.error.message}</p>}
    </li>
  );
}

function Choice({ legend, value, onChange, options }: { legend: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-base font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([id, label]) => (
          <label key={id} className={`cursor-pointer rounded-full border px-4 py-2 ${value === id ? "border-primary bg-accent text-accent-foreground" : "border-border"}`}>
            <input type="radio" className="sr-only" checked={value === id} onChange={() => onChange(id)} />{label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
