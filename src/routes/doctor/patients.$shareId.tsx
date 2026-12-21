import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, ExternalLink, Loader2, Pill } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPatientDetail, openSharedFile } from "@/lib/doctor-portal.functions";
import type { LabValue, PatientDetail, SharedReport, TrendSeries } from "@/lib/doctor-portal";
import { RECORD_KIND_LABEL } from "@/lib/clinical-records";

export const Route = createFileRoute("/doctor/patients/$shareId")({
  head: () => ({ meta: [{ title: "Patient · AI Lab Report Explainer" }] }),
  component: PatientPage,
});

const dateText = (iso: string | null) => iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Date not printed";
const FLAG_TEXT: Record<NonNullable<LabValue["flag"]>, string> = { low: "Low", high: "High", critical_low: "Critically low", critical_high: "Critically high", check: "Check: may be misread" };
const rangeText = (low: number | null, high: number | null) => low != null && high != null ? `${low}–${high}` : low != null ? `≥ ${low}` : high != null ? `≤ ${high}` : "—";

function PatientPage() {
  const { shareId } = Route.useParams();
  const get = useServerFn(getPatientDetail);
  const { data, isLoading, error } = useQuery({ queryKey: ["doctor-patient", shareId], queryFn: async () => { const r = await get({ data: { share_id: shareId } }); if (!r.ok) throw new Error(r.error); return r.patient; } });
  return (
    <div className="space-y-8">
      <Button asChild variant="ghost" className="-ml-3"><Link to="/doctor"><ArrowLeft className="size-4" aria-hidden />My patients</Link></Button>
      {isLoading && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Loading records…</p>}
      {error && <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-destructive">{error.message}</p>}
      {data && <Detail p={data} />}
    </div>
  );
}

function Detail({ p }: { p: PatientDetail }) {
  const x = p.profile;
  const urgent = p.reports.flatMap(r => r.kind === "lab" ? r.values.filter(v => v.flag === "critical_low" || v.flag === "critical_high").map(v => ({ ...v, date: r.date })) : []);
  const labs = p.reports.filter((r): r is Extract<SharedReport, { kind: "lab" }> => r.kind === "lab");
  const records = p.reports.filter((r): r is Extract<SharedReport, { kind: "record" }> => r.kind === "record");
  return (
    <>
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{p.name}</h1>
        <p className="text-lg text-muted-foreground">{[x?.sex && x.sex !== "not stated" ? x.sex : null, x?.age_years != null ? `${x.age_years} years` : null, x?.height_cm ? `${x.height_cm} cm` : null, x?.weight_kg ? `${x.weight_kg} kg` : null, x?.bmi ? `BMI ${x.bmi}` : null, x?.pregnancy && x.pregnancy !== "no" && x.pregnancy !== "prefer_not" ? x.pregnancy : null].filter(Boolean).join(" · ") || "No profile details shared"}</p>
        <p className="text-sm text-muted-foreground">Shared {dateText(p.shared_at)}{p.expires_at ? ` · until ${dateText(p.expires_at)}` : " · until the patient stops it"}. Values are as printed by the lab; flags are calculated, not AI interpretations.</p>
      </header>

      <section aria-label="Patient background" className="grid gap-3 sm:grid-cols-2">
        <Fact label="Allergies" value={x?.allergies === "none" ? "None known" : x?.allergies} warn={!!x?.allergies && x.allergies !== "none"} />
        <Fact label="Regular medicines" value={x?.regular_medicines === "none" ? "None" : x?.regular_medicines} />
        <Fact label="Known conditions" value={x?.known_conditions === "none" ? "None" : x?.known_conditions} />
        <Fact label="Family history" value={x?.family_history} />
        {(x?.smoking || x?.alcohol) && <Fact label="Smoking / alcohol" value={[x?.smoking && `Smoking: ${x.smoking}`, x?.alcohol && `Alcohol: ${x.alcohol}`].filter(Boolean).join(" · ")} />}
      </section>

      {urgent.length > 0 && (
        <section aria-labelledby="urgent" className="rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
          <h2 id="urgent" className="flex items-center gap-2 text-lg font-semibold text-destructive"><AlertTriangle className="size-5" aria-hidden />Critical values</h2>
          <ul className="mt-2 space-y-1">{urgent.map((v, i) => <li key={i}>{v.test}: <b>{v.value}</b> {v.unit} ({FLAG_TEXT[v.flag!]}) · {dateText(v.date)}</li>)}</ul>
        </section>
      )}

      {p.include_symptoms && (
        <Section title="Symptoms reported by the patient" empty={!p.symptom_checks.length ? "No symptom checks shared." : null}>
          {p.symptom_checks.map(c => (
            <details key={c.id} className="rounded-xl border border-border bg-card p-4">
              <summary className="cursor-pointer"><span className="font-medium">{c.complaint}</span> <span className="text-muted-foreground">· {dateText(c.created_at)}</span></summary>
              <ul className="mt-3 space-y-1 text-base">{c.answers.map((a, i) => <li key={i}><span className="text-muted-foreground">{a.question}</span> — {a.answer}{a.note ? ` (${a.note})` : ""}</li>)}</ul>
            </details>
          ))}
        </Section>
      )}

      <Section title="Lab reports" empty={!labs.length ? "No lab reports shared." : null}>
        {labs.map(r => <LabReport key={r.id} r={r} shareId={p.share_id} />)}
      </Section>

      <Section title="Trends" empty={!p.trends.length ? "Trends appear once a test has been done at least twice." : null}>
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border text-left text-muted-foreground"><th className="p-3">Test</th><th className="p-3">Values over time (oldest → latest)</th></tr></thead>
            <tbody>{p.trends.map(t => <TrendRow key={t.key} t={t} />)}</tbody>
          </table>
        </div>
      </Section>

      <Section title="Prescriptions" empty={!p.prescriptions.length ? "No prescriptions shared." : null}>
        {p.prescriptions.map(rx => (
          <div key={rx.report_id} className="rounded-xl border border-border bg-card p-4">
            <p className="flex items-center gap-2 font-medium"><Pill className="size-4 text-primary" aria-hidden />{dateText(rx.date)}{rx.facility ? ` · ${rx.facility}` : ""}</p>
            <ul className="mt-2 space-y-1">{rx.medicines.map((m, i) => <li key={i}>{m.name}{m.strength ? ` ${m.strength}` : ""}{m.frequency ? ` · ${m.frequency}` : ""}{m.duration ? ` · ${m.duration}` : ""}</li>)}</ul>
            <OpenFile shareId={p.share_id} reportId={rx.report_id} />
          </div>
        ))}
      </Section>

      <Section title="Scans, procedures and other records" empty={!records.filter(r => r.record?.kind !== "prescription").length ? "No other records shared." : null}>
        {records.filter(r => r.record?.kind !== "prescription").map(r => (
          <div key={r.id} className="rounded-xl border border-border bg-card p-4">
            <p className="font-medium">{r.label} <span className="font-normal text-muted-foreground">· {dateText(r.date)}{r.record ? ` · ${RECORD_KIND_LABEL[r.record.kind]}` : ""}</span></p>
            {r.record?.impression && <p className="mt-2"><span className="text-muted-foreground">Impression:</span> {r.record.impression}</p>}
            {!!r.record?.findings.length && <ul className="mt-2 list-disc space-y-1 pl-5">{r.record.findings.map((f, i) => <li key={i} className={f.significance === "abnormal" ? "font-medium" : ""}>{f.body_site ? `${f.body_site}: ` : ""}{f.finding}{f.significance === "abnormal" ? " (abnormal)" : ""}</li>)}</ul>}
            {r.has_file && <OpenFile shareId={p.share_id} reportId={r.id} />}
          </div>
        ))}
      </Section>
    </>
  );
}

function LabReport({ r, shareId }: { r: Extract<SharedReport, { kind: "lab" }>; shareId: string }) {
  const [all, setAll] = useState(false);
  const flagged = r.values.filter(v => v.flag);
  const rows = all ? r.values : flagged.length ? flagged : r.values;
  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4">
        <p className="font-medium">{r.label} <span className="font-normal text-muted-foreground">· {dateText(r.date)} · {r.values.length} results{flagged.length ? `, ${flagged.length} flagged` : ""}</span></p>
        {r.has_file && <OpenFile shareId={shareId} reportId={r.id} />}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-y border-border text-left text-muted-foreground"><th className="p-3">Test</th><th className="p-3">Result</th><th className="p-3">Unit</th><th className="p-3">Reference</th><th className="p-3">Flag</th></tr></thead>
          <tbody>{rows.map((v, i) => (
            <tr key={i} className="border-b border-border last:border-0">
              <td className="p-3">{v.test}</td><td className={`p-3 font-medium ${v.flag?.startsWith("critical") ? "text-destructive" : ""}`}>{v.value}</td><td className="p-3">{v.unit ?? ""}</td><td className="p-3">{rangeText(v.low, v.high)}</td><td className="p-3">{v.flag ? FLAG_TEXT[v.flag] : ""}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {flagged.length > 0 && flagged.length < r.values.length && <Button variant="ghost" size="sm" className="m-2" onClick={() => setAll(a => !a)}>{all ? "Show flagged only" : `Show all ${r.values.length} results`}</Button>}
    </div>
  );
}

function TrendRow({ t }: { t: TrendSeries }) {
  return (
    <tr className="border-b border-border align-top last:border-0">
      <td className="p-3 font-medium">{t.test}{t.unit ? <span className="font-normal text-muted-foreground"> ({t.unit})</span> : null}</td>
      <td className="p-3"><div className="flex flex-wrap gap-x-4 gap-y-1">{t.points.map((pt, i) => {
        const out = (pt.low != null && pt.value < pt.low) || (pt.high != null && pt.value > pt.high);
        return <span key={i} className={out ? "font-semibold text-destructive" : ""}>{pt.value} <span className="text-xs font-normal text-muted-foreground">{dateText(pt.date)}</span></span>;
      })}</div></td>
    </tr>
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
  return <span className="inline-flex flex-col"><Button variant="outline" size="sm" onClick={() => void go()} disabled={busy} className="mt-2 w-fit">{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ExternalLink className="size-4" aria-hidden />}Open original</Button>{error && <span role="alert" className="text-sm text-destructive">{error}</span>}</span>;
}

function Section({ title, empty, children }: { title: string; empty: string | null; children: React.ReactNode }) {
  return <section className="space-y-3"><h2 className="text-xl font-semibold">{title}</h2>{empty ? <p className="text-muted-foreground">{empty}</p> : children}</section>;
}
function Fact({ label, value, warn = false }: { label: string; value: string | null | undefined; warn?: boolean }) {
  return <div className={`rounded-xl border p-4 ${warn ? "border-destructive/40 bg-destructive/5" : "border-border bg-card"}`}><p className="text-sm text-muted-foreground">{label}</p><p className="text-base font-medium">{value || "Not recorded"}</p></div>;
}
