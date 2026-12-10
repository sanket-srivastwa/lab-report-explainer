/**
 * Guardrail: is an uploaded report about the account holder? Code decides, from the patient
 * details the AI read off the report (name, sex, age) and what we know about the user
 * (account name, names on their earlier reports, About-you sex and age).
 * It is deliberately lenient: spelling variants, initials, titles and name order are all fine;
 * only a clearly different person is flagged.
 */
import { z } from "zod";

export const reportPatientSchema = z.object({
  name: z.string().max(120).nullable(),
  sex: z.enum(["male", "female"]).nullable(),
  age_years: z.number().min(0).max(120).nullable(),
});
export type ReportPatient = z.infer<typeof reportPatientSchema>;

export type Holder = { names: string[]; sex: "male" | "female" | "not stated" | null; age_years: number | null };
export type Mismatch = { reason: "name" | "sex" | "age"; on_report: string };

const TITLES = new Set(["mr", "mrs", "ms", "miss", "mx", "dr", "prof", "master", "baby", "baby of", "smt", "shri", "sri", "shrimati", "kumari", "km", "kum", "mst", "md", "late", "patient", "name", "pt", "b", "o"]);
export function nameTokens(name: string): string[] {
  return name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/\b(s|d|w)\s*\/\s*o\b.*$/, "") // drop "S/O father's name" and the like
    .split(/[^a-z]+/).filter(t => t && !TITLES.has(t));
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}
/** Same word allowing a typo or a transliteration variant (Srivastwa / Srivastava), or an initial. */
function tokenMatch(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length === 1 || b.length === 1) return a[0] === b[0];
  const allowed = Math.min(a.length, b.length) >= 6 ? 2 : Math.min(a.length, b.length) >= 4 ? 1 : 0;
  return a[0] === b[0] && editDistance(a, b) <= allowed;
}
/**
 * Two names are the same person when every word of the shorter name matches a different word of
 * the longer one. "Sanket S" = "Mr. SANKET SRIVASTAVA"; "Srivastwa Sanket" = "Sanket Srivastwa";
 * but "Ramesh Srivastwa" ≠ "Sanket Srivastwa" (a shared surname is not enough).
 */
export function sameName(a: string, b: string): boolean | null {
  const x = nameTokens(a), y = nameTokens(b);
  if (!x.length || !y.length) return null;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  // A lone initial or surname-only name can't tell people apart.
  if (short.every(t => t.length === 1)) return null;
  const used = new Set<number>();
  // Full words first, so an initial doesn't take the slot a full word needs.
  const order = [...short].sort((p, q) => q.length - p.length);
  for (const t of order) {
    const i = long.findIndex((u, k) => !used.has(k) && tokenMatch(t, u));
    if (i < 0) return false;
    used.add(i);
  }
  return true;
}

/** Null when the report could be the account holder's; otherwise why not. */
export function checkSamePerson(p: ReportPatient | null, holder: Holder): Mismatch | null {
  if (!p) return null;
  const known = holder.names.filter(n => nameTokens(n).length);
  if (p.name && known.length) {
    const results = known.map(n => sameName(p.name!, n));
    if (results.every(r => r === false)) return { reason: "name", on_report: p.name.trim() };
  }
  if (p.sex && (holder.sex === "male" || holder.sex === "female") && p.sex !== holder.sex) return { reason: "sex", on_report: p.sex };
  // Reports can be years old, so only a very large gap counts.
  if (p.age_years != null && holder.age_years != null && Math.abs(p.age_years - holder.age_years) > 20) return { reason: "age", on_report: `${p.age_years} years` };
  return null;
}

/** A family member in the account (family profiles). `names` holds every known name for them. */
export type Person = Holder & { id: string };

/**
 * Where an uploaded report belongs, given the person the user chose:
 * - chosen: keep it with the chosen person
 * - other: it looks like another family member's report; offer to move it
 * - ask: it fits several other people equally well; let the user pick
 * - none: it fits nobody in the family; remove it (with It's mine / Add this person)
 */
export type PersonMatch =
  | { kind: "chosen"; personId: string }
  | { kind: "other"; personId: string }
  | { kind: "ask"; personIds: string[] }
  | { kind: "none" };

/** Report ages can be a few years old; within this many years counts as "the same age". */
const CLOSE_AGE_YEARS = 3;

/**
 * Same rules as checkSamePerson, applied to every person in the family. A positive name match
 * beats a person we simply know nothing against; the user's choice wins any tie it is part of.
 */
export function matchPerson(patient: ReportPatient | null, people: Person[], chosenId: string): PersonMatch {
  const chosen = people.find(x => x.id === chosenId);
  if (!patient || !chosen) return { kind: "chosen", personId: chosenId };

  // Not ruled out by name, sex or age.
  const fits = people.filter(x => checkSamePerson(patient, x) === null);
  // Of those, the ones whose name actually matches the report.
  let named = patient.name ? fits.filter(x => x.names.some(n => sameName(patient.name!, n) === true)) : [];
  // Several people share a matching name (father and son "R. Sharma"): prefer the close age.
  if (named.length > 1 && patient.age_years != null) {
    const close = named.filter(x => x.age_years != null && Math.abs(x.age_years - patient.age_years!) <= CLOSE_AGE_YEARS);
    if (close.length) named = close;
  }

  const pick = (list: Person[]): PersonMatch => {
    if (list.some(x => x.id === chosenId)) return { kind: "chosen", personId: chosenId };
    if (list.length === 1) return { kind: "other", personId: list[0]!.id };
    if (list.length > 1) return { kind: "ask", personIds: list.map(x => x.id) };
    return { kind: "none" };
  };
  if (named.length) return pick(named);
  // No positive name match: anyone not ruled out still fits (unreadable name, or names unknown).
  return pick(fits);
}

/** Plain-words reason shown to the user. */
export function mismatchText(fileLabel: string, m: Mismatch, accountName: string | null): string {
  if (m.reason === "name") return `"${fileLabel}" is for ${m.on_report}${accountName ? `, not ${accountName}` : ", not the name on your other reports"}.`;
  if (m.reason === "sex") return `"${fileLabel}" is for a ${m.on_report} patient, which doesn't match your profile.`;
  return `"${fileLabel}" is for a patient aged ${m.on_report}, which doesn't match your age.`;
}

/** Names from reports the user kept, saved in auth metadata (no schema change). */
export const REPORT_NAMES_KEY = "report_names";
export function readReportNames(metadata: Record<string, unknown> | null | undefined): string[] {
  const v = metadata?.[REPORT_NAMES_KEY];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 10) : [];
}
