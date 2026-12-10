import { Baby, Info } from "lucide-react";
import type { HealthProfile } from "@/lib/patient-profile";
import { profileCautions } from "@/lib/profile-caution";

/** Code-decided notes for children and pregnancy, shown above results, insights and the symptom check. */
export function ProfileCaution({ profile }: { profile: HealthProfile | null }) {
  const cautions = profileCautions(profile);
  if (!cautions.length) return null;
  return <div className="space-y-2">{cautions.map(c => (
    <section key={c.id} role="note" aria-label={c.title} className="flex gap-3 rounded-xl border border-sky-500/40 bg-sky-50 p-4 text-sky-950 dark:bg-sky-400/10 dark:text-sky-100 print:border-black">
      {c.id === "child" ? <Baby className="mt-0.5 size-5 shrink-0" aria-hidden /> : <Info className="mt-0.5 size-5 shrink-0" aria-hidden />}
      <div><p className="font-semibold">{c.title}</p><p className="text-sm">{c.text}</p></div>
    </section>
  ))}</div>;
}
