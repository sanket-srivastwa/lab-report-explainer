import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronRight, Clock, Loader2, Printer, QrCode, Search, UsersRound } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { expiresSoon } from "@/lib/doctor";
import { getMyAccount } from "@/lib/doctor.functions";
import { listMyPatients } from "@/lib/doctor-portal.functions";
import { conditionsIn, DEFAULT_FILTERS, filterPatients, type PatientFilters, type PatientSummary } from "@/lib/doctor-portal";

export const Route = createFileRoute("/doctor/")({
  head: () => ({ meta: [{ title: "My patients · AI Lab Report Explainer" }] }),
  component: DoctorHome,
});

const dateText = (iso: string | null) => iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

function DoctorHome() {
  const account = useServerFn(getMyAccount);
  const { data, isLoading } = useQuery({ queryKey: ["my-account"], queryFn: () => account() });
  if (isLoading) return <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Loading…</p>;
  const d = data?.doctor;
  if (!d || d.status !== "approved") {
    return (
      <div className="mx-auto max-w-xl space-y-4 rounded-2xl border border-border bg-card p-6">
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><Clock className="size-6 text-primary" aria-hidden />{d ? "Verification in progress" : "Finish your details"}</h1>
        <p className="text-muted-foreground">{d ? "You'll see patients here once your registration is verified." : "Add your medical registration details so we can verify you."}</p>
        <Button asChild><Link to="/doctor/join">{d ? "See your details" : "Add my details"}</Link></Button>
      </div>
    );
  }
  return (
    <div className="space-y-10">
      <ClinicCode code={d.share_code ?? ""} name={d.full_name} clinic={`${d.clinic_name}, ${d.city}`} />
      <Patients />
    </div>
  );
}

/** The code patients enter (or scan) to share with this doctor; printable for the reception desk. */
function ClinicCode({ code, name, clinic }: { code: string; name: string; clinic: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/share?code=${code}`;
  useEffect(() => { if (url && code) void QRCode.toDataURL(url, { margin: 1, width: 360 }).then(setQr).catch(() => setQr(null)); }, [url, code]);
  return (
    <section aria-labelledby="clinic-code" className="grid gap-6 rounded-2xl border border-border bg-card p-6 sm:grid-cols-[1fr_auto] print:border-0">
      <div className="space-y-3">
        <h2 id="clinic-code" className="flex items-center gap-2 text-xl font-semibold"><QrCode className="size-5 text-primary" aria-hidden />Your clinic code</h2>
        <p className="font-mono text-5xl font-bold tracking-[0.2em]">{code}</p>
        <p className="text-muted-foreground">Patients scan the QR code with their phone camera, or open <span className="font-medium text-foreground">Share with doctor</span> in the app and type this code. They choose what to share and can stop at any time.</p>
        <p className="hidden text-lg print:block">{name} · {clinic}</p>
        <Button variant="outline" onClick={() => window.print()} className="print:hidden"><Printer className="size-4" aria-hidden />Print for reception</Button>
      </div>
      {qr && <img src={qr} alt={`QR code to share records with ${name}`} className="size-44 rounded-lg bg-white p-2 sm:size-48" />}
    </section>
  );
}

function Patients() {
  const list = useServerFn(listMyPatients);
  const { data, isLoading, error } = useQuery({ queryKey: ["doctor-patients"], queryFn: async () => { const r = await list(); if (!r.ok) throw new Error(r.error); return r.patients; } });
  const [f, setF] = useState<PatientFilters>(DEFAULT_FILTERS);
  const patients = data ?? [];
  const shown = useMemo(() => filterPatients(patients, f), [patients, f]);
  const conditions = useMemo(() => conditionsIn(patients), [patients]);
  const set = <K extends keyof PatientFilters>(k: K, v: PatientFilters[K]) => setF(x => ({ ...x, [k]: v }));

  return (
    <section aria-labelledby="patients" className="space-y-4 print:hidden">
      <h1 id="patients" className="flex items-center gap-2 text-3xl font-semibold tracking-tight"><UsersRound className="size-7 text-primary" aria-hidden />My patients</h1>
      <p className="text-muted-foreground">Only patients who shared their records with you appear here, and only what they chose to share.</p>
      <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <label className="relative block">
          <span className="sr-only">Search patients by name</span>
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={f.search} onChange={e => set("search", e.target.value)} placeholder="Search by name" className="h-11 pl-9 text-base" />
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
          {([["all", "All"], ["urgent", "Urgent results"], ["abnormal", "Outside range"], ["new", "New since I looked"], ["expiring", "Sharing ends soon"]] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={f.flag === id} onClick={() => set("flag", id)}
              className={`rounded-full border px-3 py-1.5 text-sm ${f.flag === id ? "border-primary bg-accent text-accent-foreground" : "border-border"}`}>{label}</button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-5">
          <Pick label="Sex" value={f.sex} onChange={v => set("sex", v as PatientFilters["sex"])} options={[["all", "Any sex"], ["female", "Female"], ["male", "Male"]]} />
          <Pick label="Age" value={f.age} onChange={v => set("age", v as PatientFilters["age"])} options={[["all", "Any age"], ["child", "Under 18"], ["adult", "18–64"], ["senior", "65 and over"]]} />
          <Pick label="Condition" value={f.condition} onChange={v => set("condition", v)} options={[["", "Any condition"], ...conditions.map(c => [c, c] as [string, string])]} />
          <Pick label="Shared" value={f.sharedWithinDays == null ? "" : String(f.sharedWithinDays)} onChange={v => set("sharedWithinDays", v ? Number(v) : null)} options={[["", "Any time"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"]]} />
          <Pick label="Sort" value={f.sort} onChange={v => set("sort", v as PatientFilters["sort"])} options={[["recent", "Latest report"], ["urgent", "Most urgent"], ["name", "Name"]]} />
        </div>
      </div>
      {isLoading && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Loading patients…</p>}
      {error && <p role="alert" className="text-destructive">{error.message}</p>}
      {!isLoading && !patients.length && !error && <p className="rounded-xl bg-muted p-4">No patients yet. Share your clinic code with patients so they can send you their reports.</p>}
      {patients.length > 0 && <p className="text-sm text-muted-foreground">{shown.length} of {patients.length} patients</p>}
      <ul className="space-y-2">{shown.map(p => <PatientRow key={p.share_id} p={p} />)}</ul>
    </section>
  );
}

function PatientRow({ p }: { p: PatientSummary }) {
  return (
    <li>
      <Link to="/doctor/patients/$shareId" params={{ shareId: p.share_id }} className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 hover:bg-muted">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-lg font-medium">{p.name}
            {p.new_since_viewed && <span className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground">New</span>}
            {p.urgent > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive"><AlertTriangle className="size-3" aria-hidden />{p.urgent} urgent</span>}
          </p>
          <p className="text-sm text-muted-foreground">
            {[p.sex && p.sex !== "not stated" ? p.sex[0]!.toUpperCase() + p.sex.slice(1) : null, p.age_years != null ? `${p.age_years} y` : null, `${p.report_count} report${p.report_count === 1 ? "" : "s"}`, `latest ${dateText(p.latest_report)}`, p.abnormal ? `${p.abnormal} outside range` : null].filter(Boolean).join(" · ")}
            {expiresSoon(p) && <span className="text-destructive"> · sharing ends {dateText(p.expires_at)}</span>}
          </p>
          {p.conditions.length > 0 && <p className="text-sm">{p.conditions.join(", ")}</p>}
        </div>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}

function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="block"><span className="sr-only">{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)} aria-label={label} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
