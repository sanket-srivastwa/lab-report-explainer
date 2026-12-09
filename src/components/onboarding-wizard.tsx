import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ImmersiveShell } from "@/components/immersive-shell";
import {
  ageYears, ALCOHOL_OPTIONS, asksPregnancy, bmi, bmiLabel, CONDITION_CHIPS, FAMILY_CHIPS, healthProfileSchema, MAX_TEXT,
  PREGNANCY_OPTIONS, SEX_OPTIONS, SMOKING_OPTIONS, type HealthProfile,
} from "@/lib/patient-profile";

type Draft = {
  sex: string; dob: string; heightCm: string; feet: string; inches: string; weight: string; heightUnit: "cm" | "ft"; weightUnit: "kg" | "lb";
  pregnancy: string; conditions: string[]; conditions_other: string; no_conditions: boolean; allergies: string; no_allergies: boolean;
  medicines: string; no_medicines: boolean; smoking: string; alcohol: string; family_history: string[];
};
const fromProfile = (p: HealthProfile | null): Draft => ({
  sex: p?.sex ?? "", dob: p?.dob ?? "", heightCm: p ? String(p.height_cm) : "", feet: "", inches: "", weight: p ? String(p.weight_kg) : "", heightUnit: "cm", weightUnit: "kg",
  pregnancy: p?.pregnancy ?? "", conditions: p?.conditions ?? [], conditions_other: p?.conditions_other ?? "", no_conditions: p?.no_conditions ?? false,
  allergies: p?.allergies ?? "", no_allergies: p?.no_allergies ?? false, medicines: p?.medicines ?? "", no_medicines: p?.no_medicines ?? false,
  smoking: p?.smoking ?? "", alcohol: p?.alcohol ?? "", family_history: p?.family_history ?? [],
});
const num = (s: string) => s.trim() === "" ? NaN : Number(s);
const r1 = (n: number) => Math.round(n * 10) / 10;
const heightOf = (d: Draft) => d.heightUnit === "cm" ? num(d.heightCm) : r1((num(d.feet) * 12 + (num(d.inches) || 0)) * 2.54);
const weightOf = (d: Draft) => d.weightUnit === "kg" ? num(d.weight) : r1(num(d.weight) * 0.453592);

type StepId = "sex" | "dob" | "body" | "pregnancy" | "conditions" | "allergies" | "medicines" | "lifestyle" | "family" | "done";

/**
 * "About you", one question per screen on the immersive black stage. The four basics are required;
 * everything after them can be skipped. Saves once, at the end, through `onSave`.
 */
export function OnboardingWizard({ initial, onSave, onClose }: { initial: HealthProfile | null; onSave: (p: HealthProfile) => Promise<void>; onClose?: (() => void) | undefined }) {
  const [d, setD] = useState<Draft>(() => fromProfile(initial));
  const [i, setI] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setD(x => ({ ...x, [k]: v })); setError(null); };
  const age = d.dob ? ageYears(d.dob) : null;
  const steps: StepId[] = ["sex", "dob", "body", ...(asksPregnancy(d.sex, age) ? ["pregnancy" as const] : []), "conditions", "allergies", "medicines", "lifestyle", "family", "done"];
  const step = steps[Math.min(i, steps.length - 1)]!;
  const required = step === "sex" || step === "dob" || step === "body";
  const h = heightOf(d), w = weightOf(d);

  function check(): string | null {
    if (step === "sex" && !d.sex) return "Choose one to continue.";
    if (step === "dob") { const a = d.dob ? ageYears(d.dob) : null; if (a == null || a < 0 || a > 120) return "Enter a real date of birth."; }
    if (step === "body") {
      if (!(h >= 40 && h <= 250)) return Number.isNaN(h) ? "Enter your height." : "That height looks off. Check the unit.";
      if (!(w >= 2 && w <= 300)) return Number.isNaN(w) ? "Enter your weight." : "That weight looks off. Check the unit.";
    }
    return null;
  }
  const next = () => { const e = check(); if (e) { setError(e); return; } setError(null); setI(x => Math.min(x + 1, steps.length - 1)); };
  const back = () => { setError(null); setI(x => Math.max(0, x - 1)); };
  const pick = <K extends keyof Draft>(k: K, v: Draft[K]) => { set(k, v); setTimeout(() => setI(x => Math.min(x + 1, steps.length - 1)), 220); };
  const toggle = (k: "conditions" | "family_history", v: string) => set(k, d[k].includes(v) ? d[k].filter(x => x !== v) : [...d[k], v]);

  async function finish() {
    const parsed = healthProfileSchema.safeParse({
      sex: d.sex, dob: d.dob, height_cm: h, weight_kg: w, pregnancy: asksPregnancy(d.sex, age) && d.pregnancy ? d.pregnancy : null,
      conditions: d.no_conditions ? [] : d.conditions, conditions_other: d.no_conditions ? "" : d.conditions_other, no_conditions: d.no_conditions,
      allergies: d.no_allergies ? "" : d.allergies, no_allergies: d.no_allergies, medicines: d.no_medicines ? "" : d.medicines, no_medicines: d.no_medicines,
      smoking: d.smoking || null, alcohol: d.alcohol || null, family_history: d.family_history,
    });
    if (!parsed.success) { setError("Something in the basics needs fixing."); setI(0); return; }
    setSaving(true); setError(null);
    try { await onSave(parsed.data); } catch { setError("Could not save. Please try again."); } finally { setSaving(false); }
  }

  const choice = (k: keyof Draft, options: readonly { id: string; label: string }[], auto = true) => <div role="radiogroup" className="grid gap-3 sm:grid-cols-2">{options.map(o => {
    const on = d[k] === o.id;
    return <button key={o.id} type="button" role="radio" aria-checked={on} onClick={() => auto ? pick(k, o.id as never) : set(k, o.id as never)}
      className={`flex items-center justify-between rounded-2xl border px-5 py-4 text-left text-lg font-medium transition-all hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-primary ${on ? "border-primary bg-primary/15 text-foreground shadow-[0_0_30px_-8px] shadow-primary/60" : "border-white/15 bg-white/[0.04] hover:border-white/35"}`}>
      {o.label}{on && <Check className="size-5 text-primary" aria-hidden />}
    </button>;
  })}</div>;
  const chips = (k: "conditions" | "family_history", options: readonly string[], disabled = false) => <div className="flex flex-wrap gap-2">{options.map(o => {
    const on = d[k].includes(o);
    return <button key={o} type="button" aria-pressed={on} disabled={disabled} onClick={() => toggle(k, o)}
      className={`rounded-full border px-4 py-2 transition-all disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-primary ${on ? "border-primary bg-primary/20 text-foreground" : "border-white/15 bg-white/[0.04] hover:border-white/35"}`}>{on && <Check className="mr-1 inline size-4 text-primary" aria-hidden />}{o}</button>;
  })}</div>;
  const none = (k: "no_conditions" | "no_allergies" | "no_medicines", label: string) => <label className="inline-flex cursor-pointer items-center gap-2 text-muted-foreground"><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={d[k]} onChange={e => set(k, e.target.checked)} />{label}</label>;
  const unit = (value: string, opts: string[], onChange: (v: string) => void, label: string) => <div role="group" aria-label={label} className="inline-flex rounded-full border border-white/15 p-0.5 text-sm">{opts.map(o => <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)} className={`rounded-full px-3 py-1 ${value === o ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{o}</button>)}</div>;
  const big = "h-14 rounded-2xl border-white/15 bg-white/[0.04] text-xl";

  const Q = ({ n, title, hint }: { n?: string; title: string; hint?: string }) => <div className="mb-8 space-y-2">
    {n && <p className="text-sm font-medium text-muted-foreground">{n}</p>}
    <h2 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{title}</h2>
    {hint && <p className="text-lg text-muted-foreground">{hint}</p>}
  </div>;
  const qn = `${Math.min(i + 1, steps.length - 1)} of ${steps.length - 1}`;

  const body: Record<StepId, React.ReactNode> = {
    sex: <><Q n={qn} title="What sex were you assigned at birth?" hint="Normal ranges for many tests differ between women and men." />{choice("sex", SEX_OPTIONS)}</>,
    dob: <><Q n={qn} title="When were you born?" hint="Some causes are more likely at certain ages." />
      <label className="sr-only" htmlFor="ob-dob">Date of birth</label>
      <Input id="ob-dob" type="date" autoFocus value={d.dob} max={new Date().toISOString().slice(0, 10)} onChange={e => set("dob", e.target.value)} onKeyDown={e => e.key === "Enter" && next()} className={`${big} max-w-xs`} />
      {age != null && age >= 0 && <p className="mt-3 text-lg text-primary">{age} years old</p>}</>,
    body: <><Q n={qn} title="Your height and weight" hint="Used for BMI, which matters for sugar, liver and cholesterol results." />
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="space-y-2"><div className="flex items-center justify-between"><label htmlFor={d.heightUnit === "cm" ? "ob-h" : "ob-ft"} className="font-medium">Height</label>{unit(d.heightUnit, ["cm", "ft"], v => set("heightUnit", v as "cm" | "ft"), "Height unit")}</div>
          {d.heightUnit === "cm" ? <Input id="ob-h" inputMode="decimal" autoFocus placeholder="165" value={d.heightCm} onChange={e => set("heightCm", e.target.value)} className={big} />
            : <div className="flex gap-2"><Input id="ob-ft" inputMode="numeric" aria-label="Feet" placeholder="ft" value={d.feet} onChange={e => set("feet", e.target.value)} className={big} /><Input inputMode="numeric" aria-label="Inches" placeholder="in" value={d.inches} onChange={e => set("inches", e.target.value)} className={big} /></div>}</div>
        <div className="space-y-2"><div className="flex items-center justify-between"><label htmlFor="ob-w" className="font-medium">Weight</label>{unit(d.weightUnit, ["kg", "lb"], v => set("weightUnit", v as "kg" | "lb"), "Weight unit")}</div>
          <Input id="ob-w" inputMode="decimal" placeholder={d.weightUnit === "kg" ? "62" : "137"} value={d.weight} onChange={e => set("weight", e.target.value)} onKeyDown={e => e.key === "Enter" && next()} className={big} /></div>
      </div>
      {h > 40 && w > 2 && <p className="mt-5 text-lg">BMI <span className="font-semibold text-primary">{bmi(h, w)}</span><span className="text-muted-foreground">, {bmiLabel(bmi(h, w))}</span></p>}</>,
    pregnancy: <><Q n={qn} title="Are you pregnant or breastfeeding?" hint="This changes which questions and tests make sense." />{choice("pregnancy", PREGNANCY_OPTIONS)}</>,
    conditions: <><Q n={qn} title="Any health conditions you've been told you have?" hint="Pick any that apply." />
      <div className="space-y-4">{chips("conditions", CONDITION_CHIPS, d.no_conditions)}
        <Input aria-label="Other health conditions" placeholder="Anything else, e.g. migraine" maxLength={MAX_TEXT} disabled={d.no_conditions} value={d.conditions_other} onChange={e => set("conditions_other", e.target.value)} className="h-12 rounded-xl border-white/15 bg-white/[0.04] text-base" />
        {none("no_conditions", "None")}</div></>,
    allergies: <><Q n={qn} title="Any allergies?" hint="Medicines, foods or anything else." />
      <div className="space-y-4"><Textarea aria-label="Allergies" rows={3} maxLength={MAX_TEXT} placeholder="e.g. penicillin, peanuts" disabled={d.no_allergies} value={d.allergies} onChange={e => set("allergies", e.target.value)} className="rounded-xl border-white/15 bg-white/[0.04] text-base" />{none("no_allergies", "None known")}</div></>,
    medicines: <><Q n={qn} title="Medicines you take regularly?" hint="Include supplements. Some can affect test results." />
      <div className="space-y-4"><Textarea aria-label="Regular medicines" rows={3} maxLength={MAX_TEXT} placeholder="e.g. thyroid tablet, vitamin D" disabled={d.no_medicines} value={d.medicines} onChange={e => set("medicines", e.target.value)} className="rounded-xl border-white/15 bg-white/[0.04] text-base" />{none("no_medicines", "None")}</div></>,
    lifestyle: <><Q n={qn} title="A little about your habits" />
      <div className="space-y-6"><div className="space-y-3"><p className="text-lg font-medium">Do you smoke?</p>{choice("smoking", SMOKING_OPTIONS, false)}</div>
        <div className="space-y-3"><p className="text-lg font-medium">Do you drink alcohol?</p>{choice("alcohol", ALCOHOL_OPTIONS, false)}</div></div></>,
    family: <><Q n={qn} title="Does anything run in your close family?" hint="Parents, brothers or sisters." />{chips("family_history", FAMILY_CHIPS)}</>,
    done: <div className="space-y-6 text-center">
      <div className="mx-auto flex size-20 items-center justify-center rounded-full bg-primary/15 shadow-[0_0_60px_-10px] shadow-primary"><Sparkles className="size-9 text-primary" aria-hidden /></div>
      <h2 className="text-4xl font-semibold tracking-tight">You're all set</h2>
      <p className="mx-auto max-w-md text-lg text-muted-foreground">Your questions and results will now be tailored to you. You can change these any time in My profile.</p>
    </div>,
  };

  const footer = <div className="space-y-3">
    {error && <p role="alert" className="text-center text-destructive">{error}</p>}
    <div className="flex items-center justify-between gap-3">
      {i > 0 ? <Button variant="ghost" size="lg" onClick={back} disabled={saving}><ArrowLeft aria-hidden />Back</Button> : <span />}
      {step === "done" ? <Button size="lg" className="h-12 rounded-full px-8 text-base" onClick={() => void finish()} disabled={saving}>{saving ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}{saving ? "Saving…" : "Save and continue"}</Button>
        : <div className="flex items-center gap-2">
          {!required && <Button variant="ghost" size="lg" onClick={() => setI(x => Math.min(x + 1, steps.length - 1))}>Skip</Button>}
          <Button size="lg" className="h-12 rounded-full px-8 text-base" onClick={next}>Next<ArrowRight aria-hidden /></Button>
        </div>}
    </div>
  </div>;

  return <ImmersiveShell title="About you" stepKey={step} progress={i / (steps.length - 1)} onClose={onClose} closeLabel="Close and finish later" footer={footer}>
    {body[step]}
  </ImmersiveShell>;
}
