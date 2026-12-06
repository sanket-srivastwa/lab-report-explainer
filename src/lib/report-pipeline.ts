import type { ExtractedResult } from "@/lib/report-analysis";

/** A page shorter than this has no usable text layer and is read from the PDF itself. */
export const MIN_TEXT_CHARS = 20;
export const MAX_PARALLEL_CHUNKS = 4;

const UNIT = /(\b(?:mg|g|ng|pg|µg|ug|mcg|mmol|µmol|umol|nmol|pmol|meq|miu|µiu|uiu|iu|u|fl|ml|dl|l)\s*\/\s*(?:dl|l|ml|µl|ul|mm3|h|hr|day|kg|24\s*h)\b|\bx\s*10\^?\d+|\b10\^\d+\s*\/|\bfl\b|\bpg\b|%|\bmm\s*\/\s*hr?\b|\bcells\s*\/)/i;
const RANGE = /(\d+(?:\.\d+)?\s*(?:-|–|—|to)\s*\d+(?:\.\d+)?)|([<>≤≥]\s*=?\s*\d)/;

export type PdfPage = { index: number; text: string };

export function hasTextLayer(page: PdfPage) { return page.text.replace(/\s+/g, "").length >= MIN_TEXT_CHARS; }

/** True when a page's text shows lab-result patterns (a unit or a reference range). */
export function pageHasLabData(text: string) {
  const noDates = text.replace(/\b\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}\b/g, " ");
  return UNIT.test(noDates) || RANGE.test(noDates);
}

/** Pages worth sending to the AI: text pages with lab patterns, plus pages without a text layer (cannot be checked). */
export function relevantPages(pages: PdfPage[]) { return pages.filter(p => !hasTextLayer(p) || pageHasLabData(p.text)); }

/** One request for up to 3 pages; one request per page above that. */
export function chunkPages(pages: PdfPage[]): PdfPage[][] {
  if (pages.length === 0) return [];
  return pages.length > 3 ? pages.map(p => [p]) : [pages];
}

/** Merges chunk rows, keeping the most confident copy of a row repeated across pages. */
export function dedupeRows(rows: ExtractedResult[]) {
  const best = new Map<string, ExtractedResult>();
  for (const row of rows) {
    const key = [row.test_key, row.value_raw.trim().toLowerCase(), (row.unit ?? "").toLowerCase()].join("|");
    const prev = best.get(key);
    if (!prev || row.confidence > prev.confidence) best.set(key, row);
  }
  return [...best.values()];
}

/** Placeholder row for a page that failed twice; null value makes it "needs review" under the existing rules. */
export function unreadPageRow(pageNumber: number): ExtractedResult {
  return { test_name: `Results on page ${pageNumber} could not be read`, test_key: `unread_page_${pageNumber}`, value_raw: "Please check this page of your PDF", value_numeric: null, unit: null, ref_low: null, ref_high: null, confidence: 0, critical_flag: false };
}

/** Runs tasks with at most `limit` in flight, preserving order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i] as T); }
  }));
  return out;
}

export type ExplanationStatus = "pending" | "done" | "failed";
/** Explanations are "loading" only while generation is pending and recent. */
export function explanationsLoading(summary: unknown, now = Date.now()) {
  if (!summary || typeof summary !== "object" || Array.isArray(summary)) return false;
  const s = summary as Record<string, unknown>;
  const started = typeof s["explanations_started_at"] === "string" ? Date.parse(s["explanations_started_at"]) : NaN;
  return s["explanations"] === "pending" && Number.isFinite(started) && now - started < 3 * 60_000;
}
export type ProgressStep = "reading" | "checking" | "explaining";
export function progressStep(summary: unknown): ProgressStep {
  const p = summary && typeof summary === "object" && !Array.isArray(summary) ? (summary as Record<string, unknown>)["progress"] : null;
  return p === "checking" || p === "explaining" ? p : "reading";
}
