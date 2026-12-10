// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
const { gen, pdfOk } = vi.hoisted(() => ({ gen: vi.fn(), pdfOk: vi.fn() }));
vi.mock("@/lib/ai.server", () => ({ generateJson: gen, aiSupportsPdf: pdfOk }));
import { checkSelection, docxLines, groupIntoReports, kindOf, pdfSafe, toPdf, unzipEntry } from "@/lib/file-convert";
import { guessType } from "@/lib/detect-record";
import { detectRecordType } from "@/lib/detect-record.server";
import { readPdfPages } from "@/lib/report-pipeline.server";

/** A minimal zip with one entry, optionally deflated, like a .docx. */
async function zipOf(name: string, content: string, deflate: boolean): Promise<Uint8Array> {
  const raw = new TextEncoder().encode(content);
  const data = deflate ? new Uint8Array(await new Response(new Response(raw).body!.pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()) : raw;
  const n = new TextEncoder().encode(name);
  const local = new Uint8Array(30 + n.length + data.length); const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true); lv.setUint16(8, deflate ? 8 : 0, true); lv.setUint32(18, data.length, true); lv.setUint32(22, raw.length, true); lv.setUint16(26, n.length, true);
  local.set(n, 30); local.set(data, 30 + n.length);
  const central = new Uint8Array(46 + n.length); const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, deflate ? 8 : 0, true); cv.setUint32(20, data.length, true); cv.setUint32(24, raw.length, true); cv.setUint16(28, n.length, true); cv.setUint32(42, 0, true);
  central.set(n, 46);
  const end = new Uint8Array(22); const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, 1, true); ev.setUint16(10, 1, true); ev.setUint32(12, central.length, true); ev.setUint32(16, local.length, true);
  const out = new Uint8Array(local.length + central.length + end.length);
  out.set(local, 0); out.set(central, local.length); out.set(end, local.length + central.length);
  return out;
}
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const DOC = `<?xml version="1.0"?><w:document ${W}><w:body>
  <w:p><w:r><w:t>City Lab — Complete Blood Count</w:t></w:r></w:p>
  <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Haemoglobin</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>10.4 g/dL</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>12 – 15.5</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
  <w:p><w:r><w:t>Platelets ≥ 150</w:t></w:r></w:p>
</w:body></w:document>`;

describe("file selection", () => {
  it("knows the file kinds and rejects mixes and old Word files", () => {
    expect(kindOf({ name: "a.PDF", type: "" })).toBe("pdf");
    expect(kindOf({ name: "a.docx", type: "" })).toBe("docx");
    expect(kindOf({ name: "a.jpg", type: "image/jpeg" })).toBe("image");
    expect(kindOf({ name: "a.txt", type: "text/plain" })).toBeNull();
    expect(checkSelection([{ name: "a.doc", type: "application/msword", size: 1 }])).toMatch(/\.docx or PDF/);
    // Any mix is fine now.
    expect(checkSelection([{ name: "a.pdf", type: "", size: 1 }, { name: "b.docx", type: "", size: 1 }, { name: "c.jpg", type: "image/jpeg", size: 1 }])).toBeNull();
    expect(checkSelection(Array.from({ length: 21 }, (_, i) => ({ name: `${i}.pdf`, type: "", size: 1 })))).toMatch(/up to 20 files/);
  });
  it("makes each PDF and Word file its own report, and joins photos unless asked not to", () => {
    const f = (name: string) => ({ name, type: "" });
    const picked = [f("a.pdf"), f("p1.jpg"), f("b.docx"), f("p2.png")];
    expect(groupIntoReports(picked, false).map(g => g.map(x => x.name))).toEqual([["a.pdf"], ["b.docx"], ["p1.jpg", "p2.png"]]);
    expect(groupIntoReports(picked, true).map(g => g.map(x => x.name))).toEqual([["a.pdf"], ["b.docx"], ["p1.jpg"], ["p2.png"]]);
    expect(groupIntoReports(Array.from({ length: 12 }, (_, i) => f(`${i}.jpg`)), false).map(g => g.length)).toEqual([10, 2]);
  });
  it("keeps what standard PDF fonts can show", () => {
    expect(pdfSafe("Hb ≥ 12 µg — ok ✓")).toBe("Hb >= 12 µg — ok ?");
  });
});

describe("Word files", () => {
  it("unzips stored and deflated entries", async () => {
    for (const deflate of [false, true]) {
      const zip = await zipOf("word/document.xml", "<x/>", deflate);
      expect(new TextDecoder().decode((await unzipEntry(zip, "word/document.xml"))!)).toBe("<x/>");
      expect(await unzipEntry(zip, "missing.xml")).toBeNull();
    }
  });
  it("reads paragraphs and table rows", () => {
    expect(docxLines(DOC)).toEqual(["City Lab — Complete Blood Count", "Haemoglobin | 10.4 g/dL | 12 – 15.5", "Platelets ≥ 150"]);
  });
  it("turns a .docx into a PDF whose text can be read", async () => {
    const zip = await zipOf("word/document.xml", DOC, true);
    const file = new File([zip.slice()], "cbc.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    const { bytes, pages, kind } = await toPdf([file]);
    expect(kind).toBe("docx");
    expect(pages).toBe(1);
    const text = (await readPdfPages(bytes)).map(p => p.text).join("\n");
    expect(text).toContain("Haemoglobin | 10.4 g/dL");
    expect(text).toContain("Platelets >= 150");
    // Same input, same bytes: repeat uploads can be spotted.
    expect((await toPdf([file])).bytes).toEqual(bytes);
  });
});

describe("record type", () => {
  it("guesses from the document's words when no AI can answer", () => {
    expect(guessType("Haemoglobin 10.4 g/dL 12-15.5\nWBC 7.2 x10^3/µL 4-11\nPlatelets 250 x10^3/µL 150-400").type).toBe("lab_report");
    expect(guessType("USG WHOLE ABDOMEN\nImpression: fatty liver grade 1").type).toBe("imaging");
    expect(guessType("Upper GI endoscopy\nFindings: antral gastritis").type).toBe("other");
    expect(guessType("Rx\nTab. Pantoprazole 40 mg OD before food x 14 days").type).toBe("prescription");
  });
  it("asks the AI with the document text, and falls back to word rules if it fails", async () => {
    const zip = await zipOf("word/document.xml", DOC, true);
    const { bytes } = await toPdf([new File([zip.slice()], "cbc.docx")]);
    gen.mockResolvedValueOnce({ type: "lab_report", confidence: 0.95, description: "Blood test (CBC)" });
    expect(await detectRecordType(bytes)).toMatchObject({ type: "lab_report", confidence: 0.95, by: "ai" });
    expect(gen.mock.calls[0]![0]).toMatchObject({ role: "explain", schemaName: "record_type" });
    expect(gen.mock.calls[0]![0].text).toContain("Haemoglobin");
    gen.mockRejectedValueOnce(new Error("all keys down"));
    expect(await detectRecordType(bytes)).toMatchObject({ by: "rules" });
  });
});
