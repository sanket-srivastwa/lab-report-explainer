import { useState } from "react";
import { Loader2, LockKeyhole, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ageYears, ALCOHOL_OPTIONS, asksPregnancy, bmi, bmiLabel, CONDITION_CHIPS, FAMILY_CHIPS, healthProfileSchema, MAX_TEXT,
  PREGNANCY_OPTIONS, SEX_OPTIONS, SMOKING_OPTIONS, type HealthProfile,
} from "@/lib/patient-profile";

type Draft = {
  sex: string; dob: string; height: string; feet: string; inches: string; weight: string; pregnancy: string;
  conditions: string[]; conditions_other: string; no_conditions: boolean; allergies: string; no_allergies: boolean;
  medicines: string; no_medicines: boolean; smoking: string; alcohol: string; family_history: string[];
};
const toDraft = (p: HealthProfile | null): Draft => ({
  sex: p?.sex ?? "", dob: p?.dob ?? "", height: p ? String(p.height_cm) : "", feet: "", inches: "", weight: p ? String(p.weight_kg) : "",
  pregnancy: p?.pregnancy ?? "", conditions: p?.conditions ?? [], conditions_other: p?.conditions_other ?? "", no_conditions: p?.no_conditions ?? false,
  allergies: p?.allergies ?? "", no_allergies: p?.no_allergies ?? false, medicines: p?.medicines ?? "", no_medicines: p?.no_medicines ?? false,
  smoking: p?.smoking ?? "", alcohol: p?.alcohol ?? "", family_history: p?.family_history ?? [],
});
const num = (s: string) => s.trim() === "" ? NaN : Number(s);
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Health profile fields, shared by the one-time About-you step and My profile. */
export function HealthProfileForm({ initial, onSave, submitLabel = "Save", showOptional = true }: {
  initial: HealthProfile | null; onSave: (p: HealthProfile) => Promise<void>; submitLabel?: string; showOptional?: boolean;
}) {
  const [d, setD] = useState<Draft>(() => toDraft(initial));
  const [heightUnit, setHeightUnit] = useState<"cm" | "ft">("cm");
  const [weightUnit, setWeightUnit] = useState<"kg" | "lb">("kg");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setD(x => ({ ...x, [k]: v })); setMessage(null); };
  const toggle = (k: "conditions" | "family_history", v: string) => set(k, d[k].includes(v) ? d[k].filter(x => x !== v) : [...d[k], v]);

  const heightCm = heightUnit === "cm" ? num(d.height) : round1((num(d.feet) * 12 + (num(d.inches) || 0)) * 2.54);
  const weightKg = weightUnit === "kg" ? num(d.weight) : round1(num(d.weight) * 0.453592);
  const age = d.dob ? ageYears(d.dob) : null;
  const showPregnancy = asksPregnancy(d.sex, age);
  // Smoking and alcohol questions are not asked about children.
  const isChild = age != null && age >= 0 && age < 13;
  const liveBmi = heightCm > 0 && weightKg > 0 ? bmi(heightCm, weightKg) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = healthProfileSchema.safeParse({
      sex: d.sex || undefined, dob: d.dob, height_cm: heightCm, weight_kg: weightKg,
      pregnancy: showPregnancy && d.pregnancy ? d.pregnancy : null,
      conditions: d.no_conditions ? [] : d.conditions, conditions_other: d.no_conditions ? "" : d.conditions_other, no_conditions: d.no_conditions,
      allergies: d.no_allergies ? "" : d.allergies, no_allergies: d.no_allergies,
      medicines: d.no_medicines ? "" : d.medicines, no_medicines: d.no_medicines,
      smoking: isChild ? null : d.smoking || null, alcohol: isChild ? null : d.alcohol || null, family_history: d.family_history,
    });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const i of parsed.error.issues) {
        const k = String(i.path[0] ?? "form");
        if (errs[k]) continue;
        errs[k] = k === "sex" ? "Choose an option." : k === "height_cm" ? (Number.isNaN(heightCm) ? "Enter your height." : i.message) : k === "weight_kg" ? (Number.isNaN(weightKg) ? "Enter your weight." : i.message) : i.message;
      }
      setErrors(errs);
      return;
    }
    setErrors({}); setSaving(true); setMessage(null);
    try { await onSave(parsed.data); setMessage({ ok: true, text: "Saved." }); }
    catch { setMessage({ ok: false, text: "Could not save. Please try again." }); }
    finally { setSaving(false); }
  }

  const err = (k: string) => errors[k] && <p id={`${k}-error`} className="text-sm text-destructive">{errors[k]}</p>;
  const radios = (name: keyof Draft, options: readonly { id: string; label: string }[], legend: string, hint?: string) => <fieldset className="space-y-2" aria-describedby={errors[name] ? `${name}-error` : undefined}>
    <legend className="font-medium">{legend}{hint && <span className="font-normal text-muted-foreground"> {hint}</span>}</legend>
    <div className="flex flex-wrap gap-2">{options.map(o => <label key={o.id} className={`cursor-pointer rounded-full border px-4 py-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary ${d[name] === o.id ? "border-primary bg-accent font-medium text-primary" : "border-border"}`}>
      <input type="radio" name={name} value={o.id} checked={d[name] === o.id} onChange={() => set(name, o.id as never)} className="sr-only" />{o.label}
    </label>)}</div>
    {err(name)}
  </fieldset>;
  const chipGroup = (k: "conditions" | "family_history", options: readonly string[], legend: string, disabled = false) => <fieldset className="space-y-2" disabled={disabled}>
    <legend className="font-medium">{legend}</legend>
    <div className="flex flex-wrap gap-2">{options.map(o => <label key={o} className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary ${disabled ? "opacity-50" : ""} ${d[k].includes(o) ? "border-primary bg-accent font-medium text-primary" : "border-border"}`}>
      <input type="checkbox" checked={d[k].includes(o)} onChange={() => toggle(k, o)} className="sr-only" />{o}
    </label>)}</div>
  </fieldset>;
  const noneBox = (k: "no_conditions" | "no_allergies" | "no_medicines", label: string) => <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={d[k]} onChange={e => set(k, e.target.checked)} />{label}</label>;
  const unitToggle = (value: string, options: string[], onChange: (v: string) => void, label: string) => <div role="group" aria-label={label} className="inline-flex rounded-md border border-border p-0.5 text-sm">{options.map(o => <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)} className={`rounded px-2 py-0.5 ${value === o ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{o}</button>)}</div>;

  return <form onSubmit={submit} noValidate className="space-y-8">
    <section className="space-y-5 rounded-xl border border-border bg-card p-5 shadow-card" aria-labelledby="basics">
      <div><h2 id="basics" className="text-lg font-semibold">The basics <span className="text-sm font-normal text-muted-foreground">(required)</span></h2>
        <p className="text-sm text-muted-foreground">Normal ranges and likely causes depend on your sex, age and body size.</p></div>
      {radios("sex", SEX_OPTIONS, "Sex at birth")}
      <div className="space-y-1">
        <label htmlFor="dob" className="font-medium">Date of birth</label>
        <Input id="dob" type="date" value={d.dob} max={new Date().toISOString().slice(0, 10)} onChange={e => set("dob", e.target.value)} className="h-11 max-w-56 text-base" aria-invalid={!!errors["dob"]} aria-describedby={errors["dob"] ? "dob-error" : undefined} />
        {age != null && age >= 0 && <p className="text-sm text-muted-foreground">{age} years old</p>}
        {err("dob")}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2"><label htmlFor={heightUnit === "cm" ? "height" : "feet"} className="font-medium">Height</label>{unitToggle(heightUnit, ["cm", "ft"], v => setHeightUnit(v as "cm" | "ft"), "Height unit")}</div>
          {heightUnit === "cm" ? <Input id="height" inputMode="decimal" value={d.height} placeholder="e.g. 165" onChange={e => set("height", e.target.value)} className="h-11 text-base" aria-invalid={!!errors["height_cm"]} />
            : <div className="flex gap-2"><Input id="feet" inputMode="numeric" aria-label="Feet" placeholder="ft" value={d.feet} onChange={e => set("feet", e.target.value)} className="h-11 text-base" /><Input inputMode="numeric" aria-label="Inches" placeholder="in" value={d.inches} onChange={e => set("inches", e.target.value)} className="h-11 text-base" /></div>}
          {err("height_cm")}
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2"><label htmlFor="weight" className="font-medium">Weight</label>{unitToggle(weightUnit, ["kg", "lb"], v => setWeightUnit(v as "kg" | "lb"), "Weight unit")}</div>
          <Input id="weight" inputMode="decimal" value={d.weight} placeholder={weightUnit === "kg" ? "e.g. 62" : "e.g. 137"} onChange={e => set("weight", e.target.value)} className="h-11 text-base" aria-invalid={!!errors["weight_kg"]} />
          {err("weight_kg")}
        </div>
      </div>
      {liveBmi != null && liveBmi > 5 && liveBmi < 100 && <p className="text-sm text-muted-foreground">BMI {liveBmi}, {bmiLabel(liveBmi)}.</p>}
      {showPregnancy && radios("pregnancy", PREGNANCY_OPTIONS, "Are you pregnant or breastfeeding?", "(optional)")}
    </section>

    {showOptional && <section className="space-y-5 rounded-xl border border-border bg-card p-5 shadow-card" aria-labelledby="more">
      <div><h2 id="more" className="text-lg font-semibold">More about your health <span className="text-sm font-normal text-muted-foreground">(optional)</span></h2>
        <p className="text-sm text-muted-foreground">Helps us ask better questions and skip ones you've already answered. You can fill this in later in My profile.</p></div>
      <div className="space-y-2">
        {chipGroup("conditions", CONDITION_CHIPS, "Health conditions you've been told you have", d.no_conditions)}
        <Input aria-label="Other health conditions" placeholder="Anything else, e.g. migraine" maxLength={MAX_TEXT} value={d.conditions_other} disabled={d.no_conditions} onChange={e => set("conditions_other", e.target.value)} className="h-11 text-base" />
        {noneBox("no_conditions", "None")}
      </div>
      <div className="space-y-1">
        <label htmlFor="allergies" className="font-medium">Allergies</label>
        <Textarea id="allergies" rows={2} maxLength={MAX_TEXT} placeholder="e.g. penicillin, peanuts" value={d.allergies} disabled={d.no_allergies} onChange={e => set("allergies", e.target.value)} />
        {noneBox("no_allergies", "None known")}
      </div>
      <div className="space-y-1">
        <label htmlFor="medicines" className="font-medium">Medicines you take regularly</label>
        <Textarea id="medicines" rows={2} maxLength={MAX_TEXT} placeholder="Include supplements" value={d.medicines} disabled={d.no_medicines} onChange={e => set("medicines", e.target.value)} />
        {noneBox("no_medicines", "None")}
      </div>
      {!isChild && <div className="grid gap-5 sm:grid-cols-2">
        {radios("smoking", SMOKING_OPTIONS, "Do you smoke?")}
        {radios("alcohol", ALCOHOL_OPTIONS, "Do you drink alcohol?")}
      </div>}
      {chipGroup("family_history", FAMILY_CHIPS, "Runs in your close family (parents, brothers, sisters)")}
    </section>}

    <p className="flex items-start gap-2 text-sm text-muted-foreground"><LockKeyhole className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />Only you can see this. It is used to personalise your analysis.</p>
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={saving}>{saving ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}{saving ? "Saving…" : submitLabel}</Button>
      {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-primary" : "text-destructive"}>{message.text}</p>}
    </div>
  </form>;
}
