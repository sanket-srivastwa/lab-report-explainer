import type { Json } from "@/integrations/supabase/types";

export const RECORD_TYPES = ["lab_report", "prescription", "imaging", "other"] as const;
export type RecordType = (typeof RECORD_TYPES)[number];
export const RECORD_TYPE_LABEL: Record<RecordType, string> = {
  lab_report: "Lab report",
  prescription: "Prescription",
  imaging: "Imaging",
  other: "Other",
};
/** Longer wording for the upload picker, so people know where endoscopy and biopsy reports go. */
export const RECORD_TYPE_OPTION: Record<RecordType, string> = {
  lab_report: "Lab report (blood, urine…)",
  prescription: "Prescription",
  imaging: "Imaging (X-ray, MRI, CT, ultrasound)",
  other: "Other (endoscopy, biopsy, discharge summary…)",
};
export function normalizeRecordType(t: string | null | undefined): RecordType {
  return (RECORD_TYPES as readonly string[]).includes(t ?? "") ? (t as RecordType) : "lab_report";
}

export type TrendKind = "closer" | "further" | "same" | "none";
export const TREND_LABEL: Record<TrendKind, string> = {
  closer: "↓ Closer to range",
  further: "↑ Further from range",
  same: "→ About the same",
  none: "No earlier data",
};

export type Trend = { kind: TrendKind; previousValue: string | null; previousDate: string | null };

function obj(j: Json | null | undefined): Record<string, Json | undefined> | null {
  return j && typeof j === "object" && !Array.isArray(j) ? j : null;
}

/** Reads results.trend. Accepts a bare direction string or an object with direction/status plus previous_value and previous_date. */
export function parseTrend(j: Json | null | undefined): Trend {
  const o = obj(j);
  const raw = typeof j === "string" ? j : o ? (o["direction"] ?? o["status"] ?? o["trend"]) : null;
  const dir = typeof raw === "string" ? raw : "";
  const kind: TrendKind =
    dir === "closer_to_range" ? "closer"
    : dir === "further_from_range" ? "further"
    : dir === "about_the_same" || dir === "in_range_both_times" ? "same"
    : "none";
  const pv = o ? (o["previous_value"] ?? o["previous_value_raw"]) : null;
  const pd = o ? o["previous_date"] : null;
  return {
    kind,
    previousValue: pv == null || pv === "" ? null : String(pv),
    previousDate: typeof pd === "string" && pd ? pd : null,
  };
}

/** Turns reports.summary into plain-language paragraphs and bullet points. */
export function summaryToText(j: Json | null | undefined): { paragraphs: string[]; points: string[] } {
  const paragraphs: string[] = [];
  const points: string[] = [];
  const str = (v: Json | undefined) => (typeof v === "string" && v.trim() ? v.trim() : null);
  if (typeof j === "string") { if (j.trim()) paragraphs.push(j.trim()); }
  else if (Array.isArray(j)) { for (const x of j) { const s = str(x); if (s) points.push(s); } }
  else {
    const o = obj(j);
    if (o) {
      for (const k of ["text", "overview", "summary", "comparison"]) { const s = str(o[k]); if (s) paragraphs.push(s); }
      for (const k of ["points", "items", "changes", "highlights"]) {
        const v = o[k];
        if (Array.isArray(v)) for (const x of v) { const s = str(x); if (s) points.push(s); }
      }
    }
  }
  return { paragraphs, points };
}
