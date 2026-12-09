import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { explainBatch, extractReport, stageTimer } from "@/lib/report-pipeline.server";
import { generateInsightsJson } from "@/lib/insights.server";
import { resetAiState } from "@/lib/ai.server";

const KEYS = ["AI_PROVIDER", "GROQ_API_KEY", "GROQ_API_KEYS", "GEMINI_API_KEY", "GEMINI_API_KEYS"];
const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const groq = (obj: unknown) => reply({ choices: [{ message: { content: JSON.stringify(obj) } }] });

async function pdf(pages: string[]) {
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const t of pages) doc.addPage().drawText(t, { x: 40, y: 700, size: 12, font });
  return new Uint8Array(await doc.save());
}
const row = { test_name: "Hemoglobin", test_key: "hemoglobin", value_raw: "14.2", value_numeric: 14.2, unit: "g/dL", ref_low: 13, ref_high: 17, confidence: 0.95, critical_flag: false };

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { resetAiState(); KEYS.forEach(k => delete process.env[k]); process.env["AI_PROVIDER"] = "groq"; process.env["GROQ_API_KEY"] = "k"; fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { vi.unstubAllGlobals(); KEYS.forEach(k => delete process.env[k]); });

describe("pipeline on the new AI provider", () => {
  it("extracts lab rows from a text PDF through Groq", async () => {
    fetchMock.mockResolvedValue(groq({ lab_name: "Test Lab", report_date: "2026-11-20", results: [row] }));
    const out = await extractReport(await pdf(["Hemoglobin 14.2 g/dL 13.0 - 17.0"]), [], stageTimer("t"));
    expect(out.results).toEqual([row]);
    expect(out.lab_name).toBe("Test Lab");
    const sent = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(sent.messages[1].content).toContain("Hemoglobin 14.2 g/dL");
  });
  it("marks a scanned (no text) page as needs-review on Groq instead of failing the whole report", async () => {
    fetchMock.mockResolvedValue(groq({ lab_name: null, report_date: null, results: [row] }));
    const out = await extractReport(await pdf(["Hemoglobin 14.2 g/dL 13.0 - 17.0", ""]), [], stageTimer("t"));
    expect(out.failedPages).toEqual([2]);
    expect(out.results.some(r => r.test_key === "unread_page_2")).toBe(true);
  });
  it("tells the user a fully scanned PDF needs Gemini", async () => {
    await expect(extractReport(await pdf([""]), [], stageTimer("t"))).rejects.toMatchObject({ code: "unsupported_pdf" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("surfaces a real provider failure (bad key) rather than a generic error", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: { message: "invalid key" } }), { status: 401 }));
    await expect(extractReport(await pdf(["Hemoglobin 14.2 g/dL 13.0 - 17.0"]), [], stageTimer("t"))).rejects.toMatchObject({ code: "auth" });
  });
  it("sends scanned pages to Gemini as an inline PDF", async () => {
    process.env["AI_PROVIDER"] = "gemini"; process.env["GEMINI_API_KEY"] = "g";
    fetchMock.mockResolvedValue(reply({ candidates: [{ content: { parts: [{ text: JSON.stringify({ lab_name: null, report_date: null, results: [row] }) }] } }] }));
    const out = await extractReport(await pdf([""]), [], stageTimer("t"));
    expect(out.results).toEqual([row]);
    const sent = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(sent.contents[0].parts[1].inlineData.mimeType).toBe("application/pdf");
    expect(sent.contents[0].parts[1].inlineData.data.length).toBeGreaterThan(100);
  });
  it("maps explanations back to rows and reuses stored 'what it measures' text", async () => {
    fetchMock.mockResolvedValue(groq({ items: [{ id: "r1", what_it_measures: "", meaning: "Within range.", possible_factors: "-", lifestyle_tips: "-", talk_to_doctor: "-" }] }));
    const { explanations } = await explainBatch([{ id: "uuid-1", test_key: "hemoglobin", test_name: "Hemoglobin", value_raw: "14.2", unit: "g/dL", ref_low: 13, ref_high: 17, status: "green" }], new Map([["hemoglobin", "Oxygen-carrying protein."]]), stageTimer("t"));
    expect(explanations.get("uuid-1")).toMatchObject({ what_it_measures: "Oxygen-carrying protein.", meaning: "Within range." });
  });
  it("generates insights JSON through the new module", async () => {
    const insights = { headline: "All in range.", urgent_note: null, patterns: [], possible_explanations: [], tests_to_discuss: [], changes_since_last_report: null, general_lifestyle_ideas: [], questions_for_doctor: [], seek_care_sooner_if: [], limits: "Not a diagnosis." };
    fetchMock.mockResolvedValue(groq(insights));
    expect(await generateInsightsJson({ results: [] })).toEqual(insights);
  });
});
