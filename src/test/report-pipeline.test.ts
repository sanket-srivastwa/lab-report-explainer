import { describe, expect, it } from "vitest";
import { chunkPages, dedupeRows, mapLimit, pageHasLabData, relevantPages, unreadPageRow } from "@/lib/report-pipeline";
import { classifyResult } from "@/lib/report-analysis";
import { validatePageCount } from "@/lib/upload-rules";
const page = (index: number, text: string) => ({ index, text });
const row = { test_name: "Hb", test_key: "hemoglobin", value_raw: "14", value_numeric: 14, unit: "g/dL", ref_low: 12, ref_high: 16, confidence: 0.9, critical_flag: false };
describe("report pipeline", () => {
  it("drops pages without units or ranges but keeps pages with no text layer", () => {
    const pages = [page(0, "Thank you for choosing our laboratory. Collected 2026-11-20"), page(1, "Hemoglobin 14.2 g/dL 13.0 - 17.0"), page(2, "")];
    expect(relevantPages(pages).map(p => p.index)).toEqual([1, 2]);
    expect(pageHasLabData("HDL 38 >40")).toBe(true);
  });
  it("splits only reports with more than 3 pages, one request per page", () => {
    expect(chunkPages([page(0, ""), page(1, ""), page(2, "")])).toHaveLength(1);
    expect(chunkPages([0, 1, 2, 3].map(i => page(i, "")))).toHaveLength(4);
  });
  it("de-duplicates repeated rows, keeping the most confident", () => {
    expect(dedupeRows([row, { ...row, confidence: 0.99 }, { ...row, value_raw: "15", value_numeric: 15 }])).toEqual([{ ...row, confidence: 0.99 }, { ...row, value_raw: "15", value_numeric: 15 }]);
  });
  it("marks rows of a failed page as needs review", () => { expect(classifyResult(unreadPageRow(3))).toBe("needs_review"); });
  it("runs at most 4 requests at once", async () => {
    let active = 0, peak = 0;
    await mapLimit([1, 2, 3, 4, 5, 6, 7], 4, async () => { active++; peak = Math.max(peak, active); await new Promise(r => setTimeout(r, 5)); active--; });
    expect(peak).toBe(4);
  });
  it("rejects PDFs over 25 pages", () => { expect(validatePageCount(25)).toBeNull(); expect(validatePageCount(26)).not.toBeNull(); });
});
