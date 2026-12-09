import { describe, expect, it } from "vitest";
import { CLUSTERS, findConnectedClusters, memberFor } from "@/lib/clinical-clusters";
import { cleanHealthText, healthPicturePayload, sanitizeHealthPicture, type HealthPictureAi } from "@/lib/health-picture";
import { buildSeries, directionOf, persistentFindings } from "@/lib/longitudinal";
import type { TrendRow } from "@/lib/trends-presentation";

let n = 0;
const row = (date: string, test_name: string, value: number | null, unit: string, ref_low: number | null, ref_high: number | null, status = "green"): TrendRow => ({
  id: `r${++n}`, report_id: `rep-${date}`, test_key: test_name.toLowerCase(), test_name, value_numeric: value, value_raw: value == null ? null : String(value),
  unit, ref_low, ref_high, status, trend: null, reports: { report_date: date, created_at: `${date}T10:00:00Z` },
});

// Hb low in July and October; MCV low in October; ferritin only in December; no B12 or folate ever.
const anaemiaRows = [
  row("2026-07-10", "Haemoglobin", 10.9, "g/dL", 12, 15.5, "yellow"),
  row("2026-07-10", "MCV", 82, "fL", 80, 100),
  row("2026-07-10", "Glycated Haemoglobin (HbA1c)", 5.4, "%", null, 5.7),
  row("2026-10-12", "Haemoglobin", 10.4, "g/dL", 12, 15.5, "yellow"),
  row("2026-10-12", "MCV", 76, "fL", 80, 100, "yellow"),
  row("2026-12-01", "Ferritin", 8, "ng/mL", 15, 150, "yellow"),
  row("2026-12-01", "TSH", 2.1, "mIU/L", 0.4, 4.5),
];

describe("longitudinal series", () => {
  it("classifies direction from the report's own range", () => {
    expect(directionOf({ value_numeric: 10, ref_low: 12, ref_high: 15 })).toBe("low");
    expect(directionOf({ value_numeric: 16, ref_low: 12, ref_high: 15 })).toBe("high");
    expect(directionOf({ value_numeric: 13, ref_low: 12, ref_high: 15 })).toBe("in_range");
    expect(directionOf({ value_numeric: 13, ref_low: null, ref_high: null })).toBe("unknown");
    expect(directionOf({ value_numeric: 13, ref_low: 20, ref_high: 10 })).toBe("unknown");
  });
  it("finds a result outside range in two reports as persistent, with first and last dates", () => {
    const p = persistentFindings(buildSeries(anaemiaRows));
    expect(p).toHaveLength(1);
    expect(p[0]!).toMatchObject({ name: "Haemoglobin", direction: "low", outside_count: 2, first_outside: "2026-07-10", last_outside: "2026-10-12", drift: "away_from_range" });
  });
  it("does not treat mixed units as a drift", () => {
    const p = persistentFindings(buildSeries([row("2026-01-01", "Glucose", 130, "mg/dL", 70, 100), row("2026-02-01", "Glucose", 7.5, "mmol/L", 3.9, 5.6)]));
    expect(p[0]!.drift).toBe("single");
  });
});

describe("clinical clusters", () => {
  const anaemia = CLUSTERS.find(c => c.id === "anaemia")!;
  it("does not mistake HbA1c or MCH for haemoglobin", () => {
    expect(memberFor(anaemia, { key: "hba1c", name: "Glycated Haemoglobin (HbA1c)" })).toBeUndefined();
    expect(memberFor(anaemia, { key: "mch", name: "Mean Corpuscular Haemoglobin" })?.id).toBe("mch");
    expect(memberFor(anaemia, { key: "hb", name: "Haemoglobin" })?.id).toBe("hb");
    expect(memberFor(anaemia, { key: "tibc", name: "Total Iron Binding Capacity" })?.id).toBe("tibc");
  });
  it("connects low Hb in July and October to MCV and ferritin, and lists missing B12 and folate", () => {
    const [first, ...rest] = findConnectedClusters(buildSeries(anaemiaRows));
    const c = first!;
    expect(c.id).toBe("anaemia");
    expect(c.triggers.map(t => [t.member, t.persistent])).toEqual(expect.arrayContaining([["hb", true], ["ferritin", false]]));
    expect(c.related.map(r => r.member).sort()).toEqual(["ferritin", "hb", "mcv"]);
    expect(c.missing.map(m => m.member)).toEqual(expect.arrayContaining(["b12", "folate", "iron", "rdw"]));
    expect(rest.map(r => r.id)).not.toContain("thyroid");
  });
  it("flags a related test as outdated when it predates the latest abnormal result by months", () => {
    const rows = [row("2026-01-05", "Vitamin B12", 300, "pg/mL", 200, 900), row("2026-07-10", "Haemoglobin", 10.9, "g/dL", 12, 15.5, "yellow"), row("2026-10-12", "Haemoglobin", 10.4, "g/dL", 12, 15.5, "yellow")];
    const c = findConnectedClusters(buildSeries(rows))[0]!;
    expect(c.outdated).toEqual([{ member: "b12", label: "Vitamin B12", last_date: "2026-01-05" }]);
  });
  it("opens no cluster when everything is within range", () => {
    expect(findConnectedClusters(buildSeries([row("2026-07-10", "Haemoglobin", 13, "g/dL", 12, 15.5)]))).toEqual([]);
  });
});

describe("health picture", () => {
  it("sends the AI the full cross-report series for connected clusters", () => {
    const { payload } = healthPicturePayload(anaemiaRows);
    expect(payload.report_dates).toEqual(["2026-07-10", "2026-10-12", "2026-12-01"]);
    const a = payload.connected_clusters[0]!;
    expect(a.related_results.find(r => r.test === "Haemoglobin")?.points.map(p => p.status)).toEqual(["low", "low"]);
    expect(a.missing_tests).toContain("Vitamin B12");
  });
  it("allows ranking language but drops definitive claims, medicines and doses", () => {
    expect(cleanHealthText("Iron deficiency is the most likely cause. You have anaemia.")).toBe("Iron deficiency is the most likely cause.");
    expect(cleanHealthText("Ferritin was 8 ng/mL. Take 65 mg iron tablets.")).toBe("Ferritin was 8 ng/mL.");
    expect(cleanHealthText("This is definitely the cause.")).toBeNull();
  });
  it("always keeps code-found missing tests, limits extras, and drops unknown clusters", () => {
    const { clusters } = healthPicturePayload(anaemiaRows);
    const raw: HealthPictureAi = {
      headline: "Haemoglobin has stayed below range.",
      connected_findings: [{ cluster_id: "anaemia", title: "Low haemoglobin", tests_involved: ["Hb"], timeline: "Below range in Jul and Oct 2026." }, { cluster_id: "made-up", title: "x", tests_involved: [], timeline: "y." }],
      likely_causes: Array.from({ length: 7 }, (_, i) => ({ title: `Cause ${i}`, strength: "moderate" as const, cluster_ids: ["anaemia", "made-up"], evidence_for: ["Hb 10.4 g/dL in Oct 2026."], evidence_against: [], what_would_confirm: "Iron studies." })),
      tests_to_upload: [{ test: "vitamin b12", reason: "Low B12 can also lower haemoglobin.", cluster_id: "anaemia" }, ...["Stool occult blood", "Coeliac serology", "Reticulocyte count", "Peripheral smear"].map(t => ({ test: t, reason: "Helps separate causes.", cluster_id: "anaemia" }))],
      questions_for_doctor: ["What could explain the low haemoglobin?"], seek_care_sooner_if: ["You feel breathless at rest."],
    };
    const out = sanitizeHealthPicture(raw, clusters, { urgent: [], specialists: [], generated_at: "x", report_count: 3 });
    expect(out.connected_findings.map(f => f.cluster_id)).toEqual(["anaemia"]);
    expect(out.likely_causes).toHaveLength(5);
    expect(out.likely_causes[0]!.cluster_ids).toEqual(["anaemia"]);
    const b12 = out.tests_to_upload.find(t => t.name === "Vitamin B12");
    expect(b12?.reason).toBe("Low B12 can also lower haemoglobin.");
    expect(out.tests_to_upload.filter(t => t.reason === "Helps separate causes.")).toHaveLength(3);
    expect(out.tests_to_upload.some(t => t.name === "Folate (folic acid)")).toBe(true);
    // Single missing parameters are prescribed as the panel a doctor orders.
    expect(out.tests_to_upload.find(t => t.name === "Iron studies")?.includes).toEqual(expect.arrayContaining(["Serum iron", "TIBC"]));
    expect(out.tests_to_upload.some(t => t.name === "Ferritin" || t.name === "MCV (red cell size)")).toBe(false);
  });
});
