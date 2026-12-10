import { aiSupportsPdf, generateJson } from "@/lib/ai.server";
import { DETECT_PROMPT, detectionSchema, guessType, type Detection } from "@/lib/detect-record";
import { hasTextLayer } from "@/lib/report-pipeline";
import { pagesAsPdf, readPdfPages } from "@/lib/report-pipeline.server";

const SAMPLE_CHARS = 6000;

/**
 * Works out what kind of record a PDF is. Text pages are sent as text (cheap model);
 * a scan or photo is sent as its first two pages to Gemini when a Gemini key exists.
 * If no AI can answer, simple word rules give a low-confidence guess so the user is asked to confirm.
 */
export async function detectRecordType(bytes: Uint8Array): Promise<Detection & { by: "ai" | "rules" | "none" }> {
  const pages = await readPdfPages(bytes);
  const text = pages.filter(hasTextLayer).slice(0, 4).map(p => p.text).join("\n\n").slice(0, SAMPLE_CHARS);
  const scanned = !text.trim();
  const pdfBase64 = scanned && await aiSupportsPdf() ? await pagesAsPdf(bytes, pages.slice(0, 2).map(p => p.index)) : undefined;
  if (scanned && !pdfBase64) return { type: "other", confidence: 0, description: null, by: "none" };
  try {
    const out = await generateJson({
      role: "explain",
      instructions: DETECT_PROMPT,
      text: scanned ? "Sort the attached document." : `Sort this document.\n\n${text}`,
      pdfBase64,
      schema: detectionSchema,
      schemaName: "record_type",
    });
    return { ...out, description: out.description?.trim() || null, by: "ai" };
  } catch (e) {
    console.error("[detect] AI sorting failed, using word rules", e instanceof Error ? e.message : String(e));
    return scanned ? { type: "other", confidence: 0, description: null, by: "none" } : { ...guessType(text), by: "rules" };
  }
}
