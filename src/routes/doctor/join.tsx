import { useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Clock, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { COUNCILS, DOCTOR_SPECIALTIES, doctorProfileSchema } from "@/lib/doctor";
import { getMyAccount, registerDoctor } from "@/lib/doctor.functions";
import { forgetRole } from "@/lib/roles-client";

export const Route = createFileRoute("/doctor/join")({
  head: () => ({ meta: [{ title: "Doctor details · AI Lab Report Explainer" }] }),
  component: JoinPage,
});

type Draft = { full_name: string; registration_number: string; council: string; registration_year: string; specialty: string; clinic_name: string; city: string; phone: string };

function JoinPage() {
  const account = useServerFn(getMyAccount);
  const register = useServerFn(registerDoctor);
  const qc = useQueryClient();
  const router = useRouter();
  const { data, isLoading } = useQuery({ queryKey: ["my-account"], queryFn: () => account() });
  const d = data?.doctor;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (isLoading) return <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />Loading…</p>;
  const form: Draft = draft ?? {
    full_name: d?.full_name ?? "", registration_number: d?.registration_number ?? "", council: d?.council ?? "", registration_year: d?.registration_year ? String(d.registration_year) : "",
    specialty: d?.specialty ?? "", clinic_name: d?.clinic_name ?? "", city: d?.city ?? "", phone: d?.phone ?? "",
  };
  const set = (k: keyof Draft, v: string) => setDraft({ ...form, [k]: v });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = doctorProfileSchema.safeParse({ ...form, registration_year: form.registration_year ? Number(form.registration_year) : null });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Please check your details."); return; }
    setSaving(true); setError(null);
    const r = await register({ data: { ...form, council: parsed.data.council, specialty: parsed.data.specialty, registration_year: parsed.data.registration_year } }).catch(() => ({ ok: false as const, error: "Could not save. Please try again." }));
    setSaving(false);
    if (!r.ok) { setError(r.error); return; }
    forgetRole();
    setEditing(false); setDraft(null);
    await qc.invalidateQueries({ queryKey: ["my-account"] });
    await router.invalidate();
  }

  if (d && !editing) {
    return (
      <div className="mx-auto max-w-xl space-y-6">
        {d.status === "pending" && <Status icon={<Clock className="size-6 text-primary" aria-hidden />} title="We're verifying your registration">We check your registration number with {d.council}. This usually takes 1–2 working days. You'll be able to see patients who share with you once it's approved.</Status>}
        {d.status === "approved" && <Status icon={<BadgeCheck className="size-6 text-primary" aria-hidden />} title="You're verified">Your clinic code is ready. <Link to="/doctor" className="font-medium text-primary underline">Go to your patients</Link></Status>}
        {d.status === "rejected" && <Status icon={<XCircle className="size-6 text-destructive" aria-hidden />} title="We couldn't verify your registration">{d.rejection_reason ?? "Please check your details and send them again."}</Status>}
        <dl className="grid gap-2 rounded-2xl border border-border bg-card p-5 text-base sm:grid-cols-[auto_1fr] sm:gap-x-6">
          {([["Name", d.full_name], ["Registration", `${d.registration_number} · ${d.council}`], ["Specialty", d.specialty], ["Clinic", `${d.clinic_name}, ${d.city}`]] as const).map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}
        </dl>
        {d.status !== "approved" && <Button variant="outline" onClick={() => setEditing(true)}>Edit and send again</Button>}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-xl space-y-5" noValidate>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Your doctor details</h1>
        <p className="mt-1 text-muted-foreground">We verify your medical registration before any patient can share records with you.</p>
      </div>
      <Field label="Full name, as registered"><Input value={form.full_name} onChange={e => set("full_name", e.target.value)} className="h-12 text-base" autoComplete="name" /></Field>
      <Field label="Medical registration number"><Input value={form.registration_number} onChange={e => set("registration_number", e.target.value)} className="h-12 text-base" /></Field>
      <Field label="Registered with"><Select value={form.council} onChange={v => set("council", v)} options={COUNCILS} /></Field>
      <Field label="Year of registration (optional)"><Input inputMode="numeric" value={form.registration_year} onChange={e => set("registration_year", e.target.value.replace(/\D/g, "").slice(0, 4))} className="h-12 text-base" /></Field>
      <Field label="Specialty"><Select value={form.specialty} onChange={v => set("specialty", v)} options={DOCTOR_SPECIALTIES} /></Field>
      <Field label="Clinic or hospital"><Input value={form.clinic_name} onChange={e => set("clinic_name", e.target.value)} className="h-12 text-base" /></Field>
      <Field label="City"><Input value={form.city} onChange={e => set("city", e.target.value)} className="h-12 text-base" /></Field>
      <Field label="Clinic phone (optional)"><Input inputMode="tel" value={form.phone} onChange={e => set("phone", e.target.value)} className="h-12 text-base" /></Field>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="lg" disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" aria-hidden />}Send for verification</Button>
        {d && <Button type="button" variant="ghost" onClick={() => { setEditing(false); setDraft(null); }}>Cancel</Button>}
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-2"><span className="text-base font-medium">{label}</span>{children}</label>;
}
function Select({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: readonly string[] }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} className="h-12 w-full rounded-md border border-input bg-background px-3 text-base">
      <option value="">Choose…</option>
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}
function Status({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return <div className="flex gap-3 rounded-2xl border border-border bg-card p-5">{icon}<div><h1 className="text-xl font-semibold">{title}</h1><p className="mt-1 text-muted-foreground">{children}</p></div></div>;
}
