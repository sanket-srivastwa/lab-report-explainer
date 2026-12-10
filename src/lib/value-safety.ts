/**
 * Code-side safety checks on lab values, independent of the AI and of what the lab printed:
 *  - critical: a level labs treat as urgent (widely used adult critical-value limits).
 *  - implausible: a value no living person could have in that unit, which almost always means
 *    the value or unit was misread. Such values are shown with a warning and kept out of trends,
 *    insights and the symptom check.
 * Only tests and units listed here are checked; anything else (or an unknown unit) passes untouched.
 */

type Limits = { plausible: [number, number]; low?: number; high?: number };
type Rule = { name: string; match: RegExp; exclude?: RegExp; units: { unit: RegExp; limits: Limits; scale?: (v: number) => number }[] };

const PER_UL = /^(\/?(ul|cumm|mm3|cmm)|cells\/(ul|cumm|mm3)|\/cu\.?mm)$/;
const THOUSAND_PER_UL = /^((x|\*)?10\^?3\/?(ul|cumm|mm3)|10\^9\/l|(x|\*)?10\^?9\/l|k\/ul|thou\/(ul|cumm|mm3)|thousand\/(ul|cumm|mm3)|10e3\/ul|10\^3\/µl)$/;
const LAKH = /^lakhs?(\/(ul|cumm|mm3|cmm))?$/;

const RULES: Rule[] = [
  { name: "Haemoglobin", match: /^(ha?emoglobin|hb|hgb)(\b|_|$)/, exclude: /a1c|glyc|corpusc|mch|plasma|urine|fetal|electro/, units: [
    { unit: /^g\/dl$/, limits: { plausible: [1, 25], low: 7, high: 20 } },
    { unit: /^g\/l$/, limits: { plausible: [10, 250], low: 70, high: 200 } },
  ] },
  { name: "Potassium", match: /^(serum_?)?(potassium|k)(\b|_|$)/, exclude: /urine/, units: [
    { unit: /^(mmol\/l|meq\/l)$/, limits: { plausible: [1, 10], low: 2.8, high: 6.2 } },
  ] },
  { name: "Sodium", match: /^(serum_?)?(sodium|na)(\b|_|$)/, exclude: /urine/, units: [
    { unit: /^(mmol\/l|meq\/l)$/, limits: { plausible: [90, 200], low: 120, high: 160 } },
  ] },
  { name: "Glucose", match: /(glucose|blood_?sugar|fbs|rbs|ppbs|sugar)/, exclude: /urine|csf|tolerance_?test_?dose/, units: [
    { unit: /^mg\/dl$/, limits: { plausible: [10, 1500], low: 54, high: 400 } },
    { unit: /^mmol\/l$/, limits: { plausible: [0.5, 85], low: 3, high: 22.2 } },
  ] },
  { name: "Creatinine", match: /^(serum_?)?creatinine(\b|_|$)/, exclude: /urine|clearance|ratio|kinase/, units: [
    { unit: /^mg\/dl$/, limits: { plausible: [0.1, 25], high: 5 } },
    { unit: /^(umol\/l|µmol\/l)$/, limits: { plausible: [9, 2200], high: 440 } },
  ] },
  { name: "Calcium", match: /^(serum_?)?(total_?)?calcium(\b|_|$)/, exclude: /urine|ionized|ionised/, units: [
    { unit: /^mg\/dl$/, limits: { plausible: [2, 20], low: 6.5, high: 13 } },
    { unit: /^mmol\/l$/, limits: { plausible: [0.5, 5], low: 1.6, high: 3.2 } },
  ] },
  { name: "Platelets", match: /(platelet|plt)/, exclude: /mean|volume|mpv|pdw|pct|distribution|large/, units: [
    { unit: THOUSAND_PER_UL, limits: { plausible: [1, 2500], low: 20, high: 1000 } },
    { unit: LAKH, limits: { plausible: [1, 2500], low: 20, high: 1000 }, scale: v => v * 100 },
    { unit: PER_UL, limits: { plausible: [1, 2500], low: 20, high: 1000 }, scale: v => v / 1000 },
  ] },
  { name: "White cells", match: /^(total_?)?(wbc|tlc|leu[ck]ocyte|white_?(blood_?)?cell)s?(_?count)?(\b|_|$)/, exclude: /urine|differential|%|percent/, units: [
    { unit: THOUSAND_PER_UL, limits: { plausible: [0.1, 500], low: 2, high: 30 } },
    { unit: PER_UL, limits: { plausible: [0.1, 500], low: 2, high: 30 }, scale: v => v / 1000 },
  ] },
  { name: "Bilirubin", match: /^(serum_?)?(total_?)?bilirubin(_?total)?(\b|_|$)/, exclude: /direct|indirect|conjugated|urine/, units: [
    { unit: /^mg\/dl$/, limits: { plausible: [0, 50], high: 15 } },
    { unit: /^(umol\/l|µmol\/l)$/, limits: { plausible: [0, 850], high: 256 } },
  ] },
  { name: "INR", match: /(^|_)inr(\b|_|$)/, units: [
    { unit: /^(ratio|-|)$/, limits: { plausible: [0.5, 20], high: 5 } },
  ] },
  { name: "HbA1c", match: /(hba1c|a1c|glycated|glycosylated)/, units: [
    { unit: /^%$/, limits: { plausible: [3, 20] } },
    { unit: /^mmol\/mol$/, limits: { plausible: [9, 195] } },
  ] },
  { name: "TSH", match: /(^|_)tsh(\b|_|$)|thyroid_?stimulating/, units: [
    { unit: /^(uiu\/ml|µiu\/ml|miu\/l|mu\/l|uu\/ml|µu\/ml)$/, limits: { plausible: [0, 500] } },
  ] },
  { name: "Cholesterol", match: /^(total_?)?(serum_?)?cholesterol(_?total)?$/, units: [
    { unit: /^mg\/dl$/, limits: { plausible: [40, 1500] } },
    { unit: /^mmol\/l$/, limits: { plausible: [1, 40] } },
  ] },
];

const key = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[()]/g, " ").trim().replace(/[^a-z0-9%]+/g, "_").replace(/^_|_$/g, "");
export const normalizeUnit = (u: string | null | undefined) => (u ?? "").toLowerCase().replace(/\s+/g, "").replace(/μ/g, "µ").replace(/mcl/g, "ul").replace(/µl/g, "ul").replace(/(cells|cell)\//, "cells/").replace(/×/g, "x");

export type ValueRow = { test_key: string | null; test_name: string | null; value_numeric: number | null; unit: string | null };
export type ValueCheck = { test: string | null; implausible: boolean; critical: "low" | "high" | null };

export function checkValue(r: ValueRow): ValueCheck {
  const none: ValueCheck = { test: null, implausible: false, critical: null };
  const v = r.value_numeric;
  if (v == null || !Number.isFinite(v)) return none;
  const names = [key(r.test_key), key(r.test_name)].filter(Boolean);
  const unit = normalizeUnit(r.unit);
  for (const rule of RULES) {
    if (!names.some(n => rule.match.test(n) && !rule.exclude?.test(n))) continue;
    const u = rule.units.find(x => x.unit.test(unit));
    if (!u) return { ...none, test: rule.name }; // unknown unit: can't judge
    const x = u.scale ? u.scale(v) : v;
    const { plausible: [min, max], low, high } = u.limits;
    if (x < min || x > max) return { test: rule.name, implausible: true, critical: null };
    return { test: rule.name, implausible: false, critical: low != null && x < low ? "low" : high != null && x > high ? "high" : null };
  }
  return none;
}

export const isImplausible = (r: ValueRow) => checkValue(r).implausible;
/** Rows safe to use for trends, insights and the symptom check (misread values left out). */
export const usableRows = <T extends ValueRow>(rows: T[]): T[] => rows.filter(r => !isImplausible(r));
