import { z } from "zod";

const explanation = z.object({ what_it_measures: z.string(), meaning: z.string(), possible_factors: z.string(), lifestyle_tips: z.string(), talk_to_doctor: z.string() });
export const extractedReportSchema = z.object({
  lab_name: z.string().nullable(), report_date: z.string().nullable(),
  results: z.array(z.object({
    test_name: z.string().min(1), test_key: z.string().min(1), value_raw: z.string(),
    value_numeric: z.number().nullable(), unit: z.string().nullable(),
    ref_low: z.number().nullable(), ref_high: z.number().nullable(),
    confidence: z.number().min(0).max(1), critical_flag: z.boolean(), explanation,
  })).min(1),
});
export type ExtractedResult = z.infer<typeof extractedReportSchema>["results"][number];
export type PreviousResult = { test_key: string | null; value_numeric: number | null; value_raw: string | null; unit: string | null; date: string };
export function rangeDistance(value: number, low: number | null, high: number | null) {
  return Math.max(low == null ? 0 : low - value, high == null ? 0 : value - high, 0);
}
export function classifyResult(row: ExtractedResult) {
  if (row.confidence < 0.85 || row.value_numeric == null || (row.ref_low == null && row.ref_high == null) || (row.ref_low != null && row.ref_high != null && row.ref_low > row.ref_high)) return "needs_review";
  if (row.critical_flag) return "red";
  return rangeDistance(row.value_numeric, row.ref_low, row.ref_high) === 0 ? "green" : "yellow";
}
export function compareResult(row: ExtractedResult, date: string | null, previous: PreviousResult[]) {
  const prior = date ? previous.filter(p => p.test_key === row.test_key && p.unit === row.unit && p.date < date && p.value_numeric != null).sort((a,b) => b.date.localeCompare(a.date))[0] : undefined;
  if (!prior || prior.value_numeric == null || !row.unit || classifyResult(row) === "needs_review") return { direction: "not_comparable", previous_value: null, previous_date: null };
  const now = rangeDistance(row.value_numeric ?? 0, row.ref_low, row.ref_high);
  const before = rangeDistance(prior.value_numeric, row.ref_low, row.ref_high);
  return { direction: now === before ? "about_the_same" : now < before ? "closer_to_range" : "further_from_range", previous_value: prior.value_raw ?? String(prior.value_numeric), previous_date: prior.date };
}
