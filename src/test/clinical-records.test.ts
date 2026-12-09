import { describe, expect, it } from "vitest";
import { CLUSTERS, eventMatches, findConnectedClusters } from "@/lib/clinical-clusters";
import { cleanRecord, parseRecord, recordEvents, type ExtractedRecord, type RecordEvent } from "@/lib/clinical-records";
import { healthPicturePayload } from "@/lib/health-picture";
import { buildSeries } from "@/lib/longitudinal";
import type { TrendRow } from "@/lib/trends-presentation";

const empty: ExtractedRecord = { kind: "other", record_date: null, facility: null, procedure: null, findings: [], impression: null, conditions_noted: [], medications: [], tests_advised: [], confidence: 0.9 };
const endoscopy: ExtractedRecord = { ...empty, kind: "endoscopy", record_date: "2026-08-20", procedure: "Upper GI endoscopy",
  findings: [{ body_site: "Stomach antrum", finding: "Erythematous mucosa with erosions", significance: "abnormal" }, { body_site: "Oesophagus", finding: "Normal", significance: "normal" }],
  impression: "Erosive antral gastritis", conditions_noted: [], medications: [], tests_advised: ["H. pylori biopsy urease test"] };
const prescription: ExtractedRecord = { ...empty, kind: "prescription", record_date: "2026-03-02", conditions_noted: ["Type 2 diabetes"],
  medications: [{ name: "Metformin", strength: "500 mg", frequency: "twice daily", duration: "3 months" }], tests_advised: ["HbA1c after 3 months", "Serum vitamin B12"] };

const rec = (id: string, r: ExtractedRecord, report_date: string | null = null) => ({ id, report_date, created_at: "2026-12-01T00:00:00Z", summary: { record: r, file_hash: "x" } });

describe("record transcription", () => {
  it("cleans model output: invalid dates, blank rows and long text", () => {
    const out = cleanRecord({ ...empty, record_date: "20/08/2026", facility: "  City   Hospital ", findings: [{ body_site: null, finding: "   ", significance: "abnormal" }], medications: [{ name: "", strength: null, frequency: null, duration: null }], impression: "x".repeat(2000) });
    expect(out.record_date).toBeNull();
    expect(out.facility).toBe("City Hospital");
    expect(out.findings).toEqual([]);
    expect(out.medications).toEqual([]);
    expect(out.impression).toHaveLength(1200);
  });
  it("reads summary.record and ignores other shapes", () => {
    expect(parseRecord({ record: endoscopy })?.kind).toBe("endoscopy");
    expect(parseRecord({ progress: "reading" })).toBeNull();
    expect(parseRecord(null)).toBeNull();
  });
  it("turns records into dated events, skipping normal findings and unread records", () => {
    const events = recordEvents([rec("e1", endoscopy), rec("p1", prescription), { id: "x", report_date: "2026-01-01", created_at: null, summary: { progress: "reading" } }]);
    expect(events.map(e => [e.record_id, e.type, e.date])).toEqual([
      ["p1", "condition", "2026-03-02"], ["p1", "medication", "2026-03-02"], ["p1", "test_advised", "2026-03-02"], ["p1", "test_advised", "2026-03-02"],
      ["e1", "finding", "2026-08-20"], ["e1", "finding", "2026-08-20"], ["e1", "test_advised", "2026-08-20"],
    ]);
    expect(events.find(e => e.type === "medication")?.text).toBe("Metformin 500 mg");
  });
  it("prefers the date the user entered over the date read from the document", () => {
    expect(recordEvents([rec("e1", endoscopy, "2026-08-25")])[0]?.date).toBe("2026-08-25");
  });
});

let n = 0;
const lab = (date: string, test_name: string, value: number, low: number, high: number): TrendRow => ({
  id: `l${++n}`, report_id: `rep-${date}`, test_key: test_name.toLowerCase(), test_name, value_numeric: value, value_raw: String(value),
  unit: "u", ref_low: low, ref_high: high, status: value < low || value > high ? "yellow" : "green", trend: null, reports: { report_date: date, created_at: null },
});

describe("connecting records with lab results", () => {
  const anaemia = CLUSTERS.find(c => c.id === "anaemia")!;
  const glucose = CLUSTERS.find(c => c.id === "glucose")!;
  const ev = (type: RecordEvent["type"], text: string, abnormal = true): RecordEvent => ({ record_id: "r", record_kind: "other", date: "2026-08-01", type, text, abnormal });

  it("matches findings by keyword, medicines by name and advised tests by test pattern", () => {
    expect(eventMatches(anaemia, ev("finding", "Erosive antral gastritis"))).toBe(true);
    expect(eventMatches(anaemia, ev("medication", "Metformin 500 mg", false))).toBe(true);
    expect(eventMatches(anaemia, ev("test_advised", "Serum vitamin B12", false))).toBe(true);
    expect(eventMatches(glucose, ev("condition", "Type 2 diabetes"))).toBe(true);
    expect(eventMatches(anaemia, ev("finding", "Mild disc bulge at L4-L5"))).toBe(false);
  });
  it("attaches an endoscopy finding and a long-term medicine to the low-haemoglobin cluster", () => {
    const series = buildSeries([lab("2026-07-10", "Haemoglobin", 10.9, 12, 15.5), lab("2026-10-12", "Haemoglobin", 10.4, 12, 15.5)]);
    const events = recordEvents([rec("e1", endoscopy), rec("p1", prescription)]);
    const c = findConnectedClusters(series, events).find(x => x.id === "anaemia")!;
    expect(c.events.map(e => e.text)).toEqual(expect.arrayContaining(["Metformin 500 mg", "Erosive antral gastritis", "Serum vitamin B12"]));
  });
  it("opens a cluster from an abnormal record finding alone, but never from a medicine alone", () => {
    const fromFinding = findConnectedClusters([], recordEvents([rec("e1", endoscopy)]));
    expect(fromFinding.map(c => c.id)).toContain("anaemia");
    expect(fromFinding.find(c => c.id === "anaemia")?.missing.map(m => m.member)).toEqual(expect.arrayContaining(["hb", "ferritin"]));
    const medicineOnly = findConnectedClusters([], recordEvents([rec("p1", { ...prescription, conditions_noted: [] })]));
    expect(medicineOnly).toEqual([]);
  });
  it("sends linked events inside clusters and the rest separately to the AI", () => {
    const disc: ExtractedRecord = { ...empty, kind: "imaging", record_date: "2026-05-01", findings: [{ body_site: "L4-L5", finding: "Disc bulge", significance: "abnormal" }] };
    const { payload, reportCount } = healthPicturePayload([lab("2026-07-10", "Haemoglobin", 10.9, 12, 15.5), lab("2026-10-12", "Haemoglobin", 10.4, 12, 15.5)], recordEvents([rec("e1", endoscopy), rec("m1", disc)]));
    const a = payload.connected_clusters.find(c => c.cluster_id === "anaemia")!;
    expect(a.from_other_records.map(e => e.record)).toContain("Endoscopy report");
    expect(payload.other_record_events.map(e => e.text)).toEqual(["L4-L5: Disc bulge"]);
    expect(payload.report_dates).toContain("2026-08-20");
    expect(reportCount).toBe(4);
  });
});
