import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronDown, Clock, ExternalLink, Loader2, Plus, Send, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { joinQuestions, MAX_DOCTOR_QUESTIONS, splitQuestions } from "@/lib/doctor-questions";
import { cancelSymptomRequest, MAX_OPEN_REQUESTS, MAX_REQUEST_MESSAGE, requestSymptomCheck } from "@/lib/symptom-requests.functions";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TrendsView } from "@/components/trends-view";
import { getPatientDetail, openSharedFile } from "@/lib/doctor-portal.functions";
import type { LabValue, PatientDetail, SharedReport } from "@/lib/doctor-portal";
import { RECORD_KIND_LABEL } from "@/lib/clinical-records";

export const Route = createFileRoute("/doctor/patients/$shareId")({
  head: () => ({ meta: [{ title: "Patient · CareThread" }] }),
  // The doctor's Ask chat can open a patient on a given tab (and trend).
  validateSearch: (s: Record<string, unknown>): { tab?: string; test?: string } => ({
    ...(typeof s["tab"] === "string" && TABS.includes(s["tab"]) ? { tab: s["tab"] } : {}),
    ...(typeof s["test"] === "string" && s["test"].length <= 120 ? { test: s["test"] } : {}),
  }),
  component: PatientPage,
});

const TABS = ["overview", "labs", "trends", "rx", "records", "symptoms"];
const dateText = (iso: string | null) => iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Date not printed";
const FLAG_TEXT: Record<NonNullable<LabValue["flag"]>, string> = { low: "Low", high: "High", critical_low: "Critically low", critical_high: "Critically high", check: "Check: may be misread" };
const rangeText = (low: number | null, high: number | null) => low != null && high != null ? `${low}–${high}` : low != null ? `≥ ${low}` : high != null ? `≤ ${high}` : "—";
const isCritical = (v: LabValue) => v.flag === "critical_low" || v.flag === "critical_high";
const noneish = (v: string | null | undefined) => !v || v === "none";

type LabReport = Extract<SharedReport, { kind: "lab" }>;
type OtherRecord = Extract<SharedReport, { kind: "record" }>;

function PatientPage() {
  const { shareId } = Route.useParams();
  const get = useServerFn(getPatientDetail);
  const { data, isLoading, error } = useQuery({ queryKey: ["doctor-patient", shareId], queryFn: async () => { const r = await get({ data: { share_id: shareId } }); if (!r.ok) throw new Error(r.error); return r.patient; } });
  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" className="-ml-3"><Link to="/doctor"><ArrowLeft className="size-4" aria-hidden />My patients</Link></Button>
      {isLoading && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Loading records…</p>}
      {error && <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-destructive">{error.message}</p>}
      {data && <Detail p={data} />}
    </div>
  );
}

function Detail({ p }: { p: PatientDetail }) {
  const x = p.profile;
  const labs = p.reports.filter((r): r is LabReport => r.kind === "lab");
  const records = p.reports.filter((r): r is OtherRecord => r.kind === "record");
  const others = records.filter(r => r.record?.kind !== "prescription");
  const search = Route.useSearch();
  const [trendKey, setTrendKey] = useState(search.test ?? "");
  const [tab, setTab] = useState(search.tab ?? "overview");
  useEffect(() => { if (search.tab) setTab(search.tab); if (search.test) setTrendKey(search.test); }, [search.tab, search.test]);
  const facts = [x?.sex && x.sex !== "not stated" ? x.sex[0]!.toUpperCase() + x.sex.slice(1) : null, x?.age_years != null ? `${x.age_years} y` : null, x?.height_cm ? `${x.height_cm} cm` : null, x?.weight_kg ? `${x.weight_kg} kg` : null, x?.bmi ? `BMI ${x.bmi}` : null, x?.pregnancy && !["no", "prefer_not", "not_applicable"].includes(x.pregnancy) ? `Pregnancy: ${x.pregnancy}` : null].filter(Boolean);
  const showTrend = (key: string) => { setTrendKey(key); setTab("trends"); };

  return (
    <>
      <header className="space-y-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{p.name}</h1>
          <p className="mt-1 text-lg text-muted-foreground">{facts.join(" · ") || "No profile details shared"}</p>
        </div>
        <dl className="grid gap-x-6 gap-y-2 rounded-xl border border-border bg-card p-4 text-base sm:grid-cols-[auto_1fr]">
          <Row label="Allergies" value={noneish(x?.allergies) ? (x?.allergies === "none" ? "None known" : "Not recorded") : x!.allergies!} warn={!noneish(x?.allergies)} />
          <Row label="Medicines" value={x?.regular_medicines === "none" ? "None" : x?.regular_medicines || "Not recorded"} />
          <Row label="Conditions" value={x?.known_conditions === "none" ? "None" : x?.known_conditions || "Not recorded"} />
          {x?.family_history && x.family_history !== "none" && <Row label="Family history" value={x.family_history} />}
          {(x?.smoking || x?.alcohol) && <Row label="Smoking / alcohol" value={[x?.smoking, x?.alcohol].filter(Boolean).join(" / ")} />}
        </dl>
        <p className="text-sm text-muted-foreground">Shared {dateText(p.shared_at)}{p.expires_at ? `, until ${dateText(p.expires_at)}` : ", until the patient stops it"}. Values are as printed by the lab; flags are calculated by rules, not AI.</p>
      </header>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted p-1">
          <Tab value="overview">Overview</Tab>
          <Tab value="labs">Lab results <Count n={labs.length} /></Tab>
          <Tab value="trends">Trends</Tab>
          <Tab value="rx">Prescriptions <Count n={p.prescriptions.length} /></Tab>
          <Tab value="records">Other records <Count n={others.length} /></Tab>
          <Tab value="symptoms">Symptoms <Count n={p.symptom_checks.length} /></Tab>
        </TabsList>

        <TabsContent value="overview" className="mt-6"><Overview p={p} labs={labs} onTrend={showTrend} onTab={setTab} /></TabsContent>
        <TabsContent value="labs" className="mt-6"><LabResults labs={labs} shareId={p.share_id} onTrend={showTrend} /></TabsContent>
        <TabsContent value="trends" className="mt-6"><TrendsView rows={p.trend_rows} selectedKey={trendKey} onSelect={setTrendKey} embedded /></TabsContent>
        <TabsContent value="rx" className="mt-6"><Prescriptions p={p} /></TabsContent>
        <TabsContent value="records" className="mt-6"><OtherRecords records={others} shareId={p.share_id} /></TabsContent>
        <TabsContent value="symptoms" className="mt-6"><Symptoms p={p} /></TabsContent>
      </Tabs>
    </>
  );
}

/** What a doctor needs first: critical values, what's out of range now, the latest medicines and complaint. */
function Overview({ p, labs, onTrend, onTab }: { p: PatientDetail; labs: LabReport[]; onTrend: (key: string) => void; onTab: (t: string) => void }) {
  const latest = useMemo(() => latestFlagged(labs), [labs]);
  const critical = latest.filter(v => isCritical(v));
  const rx = p.prescriptions[0];
  const symptom = p.symptom_checks[0];
  if (!labs.length && !rx && !symptom) return <p className="text-muted-foreground">Nothing shared yet.</p>;
  return (
    <div className="space-y-6">
      {critical.length > 0 && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4">
          <p className="flex items-center gap-2 font-semibold text-destructive"><AlertTriangle className="size-5" aria-hidden />{critical.length} critical value{critical.length === 1 ? "" : "s"} in the latest results</p>
        </div>
      )}
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Outside range in the latest results</h2>
        {latest.length ? (
          <ValueTable rows={latest} showDate onTrend={onTrend} />
        ) : <p className="text-muted-foreground">{labs.length ? "All latest values are within range." : "No lab results shared."}</p>}
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <SummaryCard title="Latest prescription" empty="No prescriptions shared." onMore={rx ? () => onTab("rx") : undefined}>
          {rx && <><p className="text-sm text-muted-foreground">{dateText(rx.date)}{rx.facility ? ` · ${rx.facility}` : ""}</p><ul className="mt-1 space-y-0.5">{rx.medicines.slice(0, 5).map((m, i) => <li key={i}>{m.name}{m.strength ? ` ${m.strength}` : ""}{m.frequency ? ` · ${m.frequency}` : ""}</li>)}</ul></>}
        </SummaryCard>
        <SummaryCard title="Latest symptom check" empty={p.requests.some(r => r.status === "open") ? "Waiting for the patient to answer your requests." : "No symptom checks shared."} onMore={symptom ? () => onTab("symptoms") : undefined}>
          {symptom && <><p className="font-medium">{symptom.complaint}</p><p className="text-sm text-muted-foreground">{dateText(symptom.created_at)} · {symptom.answers.length} answers</p></>}
        </SummaryCard>
      </div>
    </div>
  );
}

/** For each test, its most recent value; kept only when flagged. */
function latestFlagged(labs: LabReport[]) {
  const seen = new Map<string, LabValue & { date: string | null }>();
  for (const r of [...labs].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))) {
    for (const v of r.values) if (!seen.has(v.key)) seen.set(v.key, { ...v, date: r.date });
  }
  const rank = (v: LabValue) => isCritical(v) ? 0 : v.flag === "check" ? 2 : 1;
  return [...seen.values()].filter(v => v.flag).sort((a, b) => rank(a) - rank(b) || a.test.localeCompare(b.test));
}

function LabResults({ labs, shareId, onTrend }: { labs: LabReport[]; shareId: string; onTrend: (key: string) => void }) {
  const [openId, setOpenId] = useState<string | null>(labs[0]?.id ?? null);
  if (!labs.length) return <p className="text-muted-foreground">No lab reports shared.</p>;
  return (
    <ul className="space-y-2">
      {labs.map(r => {
        const flagged = r.values.filter(v => v.flag).length;
        const open = openId === r.id;
        return (
          <li key={r.id} className="rounded-xl border border-border bg-card">
            <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : r.id)} className="flex w-full items-center gap-3 p-4 text-left">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{r.label}</span>
                <span className="block text-sm text-muted-foreground">{dateText(r.date)} · {r.values.length} results{flagged ? ` · ${flagged} flagged` : ""}</span>
              </span>
              <ChevronDown className={`size-5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {open && <div className="border-t border-border"><LabReportBody r={r} shareId={shareId} onTrend={onTrend} /></div>}
          </li>
        );
      })}
    </ul>
  );
}

function LabReportBody({ r, shareId, onTrend }: { r: LabReport; shareId: string; onTrend: (key: string) => void }) {
  const flagged = r.values.filter(v => v.flag);
  const [all, setAll] = useState(!flagged.length);
  return (
    <div className="space-y-2 p-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2">
        {flagged.length > 0 && flagged.length < r.values.length ? (
          <div className="flex gap-1" role="group" aria-label="Show">
            <Button size="sm" variant={all ? "ghost" : "secondary"} aria-pressed={!all} onClick={() => setAll(false)}>Flagged ({flagged.length})</Button>
            <Button size="sm" variant={all ? "secondary" : "ghost"} aria-pressed={all} onClick={() => setAll(true)}>All ({r.values.length})</Button>
          </div>
        ) : <span />}
        {r.has_file && <OpenFile shareId={shareId} reportId={r.id} />}
      </div>
      <ValueTable rows={all ? r.values : flagged} onTrend={onTrend} />
    </div>
  );
}

function ValueTable({ rows, showDate = false, onTrend }: { rows: (LabValue & { date?: string | null })[]; showDate?: boolean; onTrend: (key: string) => void }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-muted-foreground">
          <tr><th className="px-3 py-2 font-medium">Test</th><th className="px-3 py-2 font-medium">Result</th><th className="px-3 py-2 font-medium">Reference</th><th className="px-3 py-2 font-medium">Flag</th>{showDate && <th className="px-3 py-2 font-medium">Date</th>}</tr>
        </thead>
        <tbody>
          {rows.map((v, i) => (
            <tr key={i} className="border-t border-border">
              <td className="px-3 py-2">{v.key ? <button type="button" onClick={() => onTrend(v.key.trim().toLowerCase())} className="text-left underline-offset-2 hover:text-primary hover:underline" title="See trend">{v.test}</button> : v.test}</td>
              <td className={`px-3 py-2 font-medium tabular-nums ${isCritical(v) ? "text-destructive" : ""}`}>{v.value} <span className="font-normal text-muted-foreground">{v.unit ?? ""}</span></td>
              <td className="px-3 py-2 tabular-nums text-muted-foreground">{rangeText(v.low, v.high)}</td>
              <td className={`px-3 py-2 ${isCritical(v) ? "font-medium text-destructive" : ""}`}>{v.flag ? FLAG_TEXT[v.flag] : ""}</td>
              {showDate && <td className="px-3 py-2 text-muted-foreground">{dateText(v.date ?? null)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Prescriptions({ p }: { p: PatientDetail }) {
  if (!p.prescriptions.length) return <p className="text-muted-foreground">No prescriptions shared.</p>;
  return (
    <div className="space-y-4">
      {p.prescriptions.map(rx => (
        <section key={rx.report_id} className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">{dateText(rx.date)}{rx.facility ? <span className="font-normal text-muted-foreground"> · {rx.facility}</span> : null}</h3>
            <OpenFile shareId={p.share_id} reportId={rx.report_id} />
          </div>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-muted-foreground"><tr><th className="px-3 py-2 font-medium">Medicine</th><th className="px-3 py-2 font-medium">Strength</th><th className="px-3 py-2 font-medium">How often</th><th className="px-3 py-2 font-medium">For how long</th></tr></thead>
              <tbody>{rx.medicines.map((m, i) => <tr key={i} className="border-t border-border"><td className="px-3 py-2 font-medium">{m.name}</td><td className="px-3 py-2">{m.strength ?? "—"}</td><td className="px-3 py-2">{m.frequency ?? "—"}</td><td className="px-3 py-2">{m.duration ?? "—"}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

function OtherRecords({ records, shareId }: { records: OtherRecord[]; shareId: string }) {
  if (!records.length) return <p className="text-muted-foreground">No scans, procedures or other records shared.</p>;
  return (
    <ul className="space-y-3">
      {records.map(r => (
        <li key={r.id} className="space-y-2 rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="font-medium">{r.label} <span className="font-normal text-muted-foreground">· {dateText(r.date)}{r.record ? ` · ${RECORD_KIND_LABEL[r.record.kind]}` : ""}</span></p>
            {r.has_file && <OpenFile shareId={shareId} reportId={r.id} />}
          </div>
          {r.record?.impression && <p><span className="text-muted-foreground">Impression:</span> {r.record.impression}</p>}
          {!!r.record?.findings.length && <ul className="list-disc space-y-0.5 pl-5 text-sm">{r.record.findings.map((f, i) => <li key={i} className={f.significance === "abnormal" ? "font-medium" : ""}>{f.body_site ? `${f.body_site}: ` : ""}{f.finding}{f.significance === "abnormal" ? " (abnormal)" : ""}</li>)}</ul>}
        </li>
      ))}
    </ul>
  );
}

function Symptoms({ p }: { p: PatientDetail }) {
  const requested = new Set(p.requests.flatMap(r => r.symptom_check_id ? [r.symptom_check_id] : []));
  // Answers to this doctor's own questions go in one dropdown; the patient's AI symptom checks stay listed on their own.
  const replies = p.symptom_checks.filter(c => requested.has(c.id));
  const checks = p.symptom_checks.filter(c => !requested.has(c.id));
  const [openId, setOpenId] = useState<string | null>(replies.length ? "replies" : checks[0]?.id ?? null);
  const toggle = (id: string) => setOpenId(o => o === id ? null : id);
  const answerCount = replies.reduce((n, c) => n + c.answers.length, 0);
  return (
    <div className="space-y-6">
      <AskForSymptoms p={p} />
      {!p.symptom_checks.length ? (
        <p className="text-muted-foreground">{p.include_symptoms ? "The patient hasn't done a symptom check yet." : "The patient didn't share their symptom checks. You'll see the answers to your questions here."}</p>
      ) : (
        <ul className="space-y-2">
          {replies.length > 0 && (
            <li className="rounded-xl border border-border bg-card">
              <Toggle open={openId === "replies"} onClick={() => toggle("replies")} title="Answers to your questions"
                sub={`${answerCount} answer${answerCount === 1 ? "" : "s"} · latest ${dateText(replies[0]!.created_at)}`} />
              {openId === "replies" && (
                <div className="divide-y divide-border border-t border-border">
                  {replies.map(c => (
                    <div key={c.id} className="space-y-2 p-4">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Answered {dateText(c.created_at)}</p>
                      <QA answers={c.answers} />
                    </div>
                  ))}
                </div>
              )}
            </li>
          )}
          {checks.map(c => (
            <li key={c.id} className="rounded-xl border border-border bg-card">
              <Toggle open={openId === c.id} onClick={() => toggle(c.id)} title={c.complaint}
                sub={`${dateText(c.created_at)} · ${c.answers.length} answer${c.answers.length === 1 ? "" : "s"} · symptom check`} />
              {openId === c.id && <div className="border-t border-border p-4"><QA answers={c.answers} /></div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Toggle({ open, onClick, title, sub }: { open: boolean; onClick: () => void; title: string; sub: string }) {
  return (
    <button type="button" aria-expanded={open} onClick={onClick} className="flex w-full items-center gap-3 p-4 text-left">
      <span className="min-w-0 flex-1"><span className="block font-medium">{title}</span><span className="block text-sm text-muted-foreground">{sub}</span></span>
      <ChevronDown className={`size-5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
    </button>
  );
}

function QA({ answers }: { answers: PatientDetail["symptom_checks"][number]["answers"] }) {
  return (
    <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {answers.map((a, i) => <div key={i} className="contents"><dt className="text-muted-foreground">{a.question}</dt><dd className="font-medium">{a.answer}{a.note ? <span className="font-normal text-muted-foreground"> ({a.note})</span> : null}</dd></div>)}
    </dl>
  );
}

/** Send the patient your own questions; they answer in the app and the answers come back here. */
function AskForSymptoms({ p }: { p: PatientDetail }) {
  const qc = useQueryClient();
  const send = useServerFn(requestSymptomCheck);
  const cancel = useServerFn(cancelSymptomRequest);
  const open = p.requests.filter(r => r.status === "open");
  const answered = p.requests.filter(r => r.status === "done");
  const [questions, setQuestions] = useState<string[]>([""]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["doctor-patient", p.share_id] });
  const full = open.length >= MAX_OPEN_REQUESTS;
  const used = (joinQuestions(questions) ?? "").length;
  const setAt = (i: number, v: string) => setQuestions(qs => qs.map((q, k) => k === i ? v.replace(/\n/g, " ") : q));
  async function submit() {
    if (!joinQuestions(questions)) { setError("Write at least one question."); return; }
    setBusy(true); setError(null);
    const r = await send({ data: { share_id: p.share_id, questions } }).catch(() => ({ ok: false as const, error: "Could not send the questions. Please try again." }));
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setQuestions([""]); await refresh();
  }
  async function withdraw(id: string) {
    setBusy(true); setError(null);
    const r = await cancel({ data: { request_id: id } }).catch(() => ({ ok: false as const, error: "Could not withdraw the request." }));
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    await refresh();
  }
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4" aria-labelledby="ask-symptoms">
      <h2 id="ask-symptoms" className="font-semibold">Ask {p.name} about their symptoms</h2>
      <p className="text-sm text-muted-foreground">Write your questions. The patient sees them in the app, answers each one in their own words, and the answers appear below.</p>
      <ol className="space-y-2">
        {questions.map((q, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="w-5 shrink-0 text-right text-sm text-muted-foreground">{i + 1}.</span>
            <Input value={q} disabled={full} maxLength={MAX_REQUEST_MESSAGE} aria-label={`Question ${i + 1}`} onChange={e => setAt(i, e.target.value)}
              placeholder={i === 0 ? "e.g. How is the cough since starting the new medicine?" : "Another question"} className="h-10" />
            {questions.length > 1 && <Button size="icon" variant="ghost" aria-label={`Remove question ${i + 1}`} onClick={() => setQuestions(qs => qs.filter((_, k) => k !== i))}><X className="size-4" aria-hidden /></Button>}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        {questions.length < MAX_DOCTOR_QUESTIONS && <Button variant="outline" size="sm" disabled={full} onClick={() => setQuestions(qs => [...qs, ""])}><Plus className="size-4" aria-hidden />Add a question</Button>}
        <Button onClick={() => void submit()} disabled={busy || full || used > MAX_REQUEST_MESSAGE}>{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}Send to patient</Button>
        <span className={`text-sm ${used > MAX_REQUEST_MESSAGE ? "text-destructive" : "text-muted-foreground"}`}>{used}/{MAX_REQUEST_MESSAGE} characters</span>
      </div>
      {full && <p className="text-sm text-muted-foreground">{MAX_OPEN_REQUESTS} requests are waiting. Withdraw one to send another.</p>}
      {open.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Waiting for the patient ({open.length})</h3>
          <ul className="space-y-2">
            {open.map(r => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-muted p-3">
                <div className="flex min-w-0 flex-1 items-start gap-2"><Clock className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  <div className="min-w-0"><ol className="list-decimal space-y-0.5 pl-5">{splitQuestions(r.message).map((q, k) => <li key={k}>{q}</li>)}</ol><p className="text-sm text-muted-foreground">Sent {dateText(r.created_at)}</p></div>
                </div>
                <Button size="sm" variant="ghost" disabled={busy} className="text-destructive" onClick={() => void withdraw(r.id)}>Withdraw</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {answered.length > 0 && <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="size-4 text-primary" aria-hidden />{answered.length} request{answered.length === 1 ? "" : "s"} answered, last on {dateText(answered[0]!.completed_at)}. The answers are below.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

function OpenFile({ shareId, reportId }: { shareId: string; reportId: string }) {
  const open = useServerFn(openSharedFile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true); setError(null);
    const tab = window.open("", "_blank");
    const r = await open({ data: { share_id: shareId, report_id: reportId } }).catch(() => ({ ok: false as const, error: "Could not open the file." }));
    setBusy(false);
    if (!r.ok) { tab?.close(); setError(r.error); return; }
    if (tab) { tab.opener = null; tab.location.href = r.url; } else window.location.href = r.url;
  }
  return <span className="inline-flex items-center gap-2"><Button variant="outline" size="sm" onClick={() => void go()} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ExternalLink className="size-4" aria-hidden />}Original</Button>{error && <span role="alert" className="text-sm text-destructive">{error}</span>}</span>;
}

function Tab({ value, children }: { value: string; children: React.ReactNode }) {
  return <TabsTrigger value={value} className="h-9 gap-1.5 px-3 text-base data-[state=active]:bg-card data-[state=active]:text-foreground">{children}</TabsTrigger>;
}
function Count({ n }: { n: number }) {
  return n ? <span className="rounded-full bg-background px-1.5 text-xs tabular-nums text-muted-foreground">{n}</span> : null;
}
function Row({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return <div className="contents"><dt className="text-muted-foreground">{label}</dt><dd className={warn ? "font-semibold text-destructive" : "font-medium"}>{value}</dd></div>;
}
function SummaryCard({ title, empty, onMore, children }: { title: string; empty: string; onMore?: (() => void) | undefined; children: React.ReactNode }) {
  return (
    <section className="space-y-1 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">{title}</h2>{onMore && <Button variant="link" size="sm" className="h-auto p-0" onClick={onMore}>See all</Button>}</div>
      {onMore ? children : <p className="text-muted-foreground">{empty}</p>}
    </section>
  );
}
