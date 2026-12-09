/**
 * "Health picture": likely causes across every report on file.
 * Code (longitudinal.ts + clinical-clusters.ts) finds the connected results; the AI only ranks
 * and explains them, and every AI sentence passes cleanHealthText before it is shown.
 */
import { z } from "zod";
import { findConnectedClusters, type ClusterMatch } from "@/lib/clinical-clusters";
import { RECORD_KIND_LABEL, type RecordEvent } from "@/lib/clinical-records";
import { buildSeries, monthLabel, persistentFindings, type Series } from "@/lib/longitudinal";
import type { TrendRow } from "@/lib/trends-presentation";
import { groupIntoPanels, type PanelTest } from "@/lib/test-panels";

export const healthPictureSchema = z.object({
  headline: z.string(),
  connected_findings: z.array(z.object({ cluster_id: z.string(), title: z.string(), tests_involved: z.array(z.string()), timeline: z.string() })),
  likely_causes: z.array(z.object({
    title: z.string(),
    strength: z.enum(["strong", "moderate", "weak"]),
    cluster_ids: z.array(z.string()),
    evidence_for: z.array(z.string()),
    evidence_against: z.array(z.string()),
    what_would_confirm: z.string(),
  })),
  tests_to_upload: z.array(z.object({ test: z.string(), reason: z.string(), cluster_id: z.string().nullable(), kind: z.enum(["lab", "imaging", "procedure"]).optional(), includes: z.array(z.string()).optional() })),
  questions_for_doctor: z.array(z.string()),
  seek_care_sooner_if: z.array(z.string()),
});
export type HealthPictureAi = z.infer<typeof healthPictureSchema>;
export type HealthPicture = Omit<HealthPictureAi, "tests_to_upload"> & {
  /** Grouped into the panels a doctor orders (CBC, Iron studies…) plus any scans or procedures. */
  tests_to_upload: PanelTest[];
  urgent: { test: string; date: string }[];
  specialists: { cluster_id: string; title: string; specialist: string }[];
  generated_at: string;
  report_count: number;
};

/** Ranking language ("likely", "most likely") is allowed here; definitive claims, medicines and doses are not. */
const BANNED = [
  /\byou have\b/i, /\b(definitely|certainly|for sure|without doubt|confirms? that you)\b/i, /\bdiagnosed\b/i,
  /\bbetter\b/i, /\bworse\b/i,
  /\b\d+(\.\d+)?\s?(mg|mcg|µg|iu|g)\b(?!\s*\/)/i,
  /\b(prescri\w*|dose|dosage|supplement\w*|medication|medicine|tablet|pill|capsule|injection|infusion)s?\b/i,
];
export const breaksHealthRules = (s: string) => BANNED.some(r => r.test(s));
export function cleanHealthText(s: string | null | undefined): string | null {
  if (!s) return null;
  const kept = (s.match(/[^.!?]+[.!?]*/g) ?? [s]).filter(p => !breaksHealthRules(p)).join("").trim();
  return kept || null;
}
const cleanList = (xs: string[]) => xs.map(cleanHealthText).filter((x): x is string => !!x);

export const MAX_CAUSES = 5;
export const MAX_EXTRA_TESTS = 3;

/**
 * Keeps every test code found missing or out of date (AI may only add the reason), adds at most
 * MAX_EXTRA_TESTS more from the AI, and drops anything that breaks the wording rules.
 */
export function sanitizeHealthPicture(raw: HealthPictureAi, clusters: ClusterMatch[], extra: Omit<HealthPicture, keyof HealthPictureAi>): HealthPicture {
  // Code-found tests come first so they always appear; groupIntoPanels then folds single tests into panels.
  const fromCode = clusters.flatMap(c => [
    ...c.missing.map(t => ({ test: t.label, cluster_id: c.id, why: `Not on file yet; it helps explain the ${c.title.toLowerCase()} results.` })),
    ...c.outdated.map(t => ({ test: t.label, cluster_id: c.id, why: `Last checked ${monthLabel(t.last_date)}; a newer result would help.` })),
  ]);
  const same = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]/g, "") === b.toLowerCase().replace(/[^a-z0-9]/g, "");
  const tests = fromCode.map(t => {
    const ai = raw.tests_to_upload.find(x => same(x.test, t.test));
    return { test: t.test, reason: cleanHealthText(ai?.reason) ?? t.why };
  });
  const extras = raw.tests_to_upload.filter(x => !fromCode.some(t => same(t.test, x.test))).slice(0, MAX_EXTRA_TESTS + 3)
    .flatMap(x => { const r = cleanHealthText(x.reason); const t = cleanHealthText(x.test); return r && t ? [{ test: t, reason: r, kind: x.kind, includes: cleanList(x.includes ?? []) }] : []; });
  const codePanels = groupIntoPanels(tests);
  // AI panels that repeat a code panel (e.g. "CBC") merge into it; at most MAX_EXTRA_TESTS new items are added.
  const merged = groupIntoPanels([...tests, ...extras]);
  const grouped = [...merged.slice(0, codePanels.length), ...merged.slice(codePanels.length, codePanels.length + MAX_EXTRA_TESTS)];
  const ids = new Set(clusters.map(c => c.id));
  return {
    headline: cleanHealthText(raw.headline) ?? "Here is how your results connect across your reports.",
    connected_findings: raw.connected_findings.filter(f => ids.has(f.cluster_id)).flatMap(f => {
      const t = cleanHealthText(f.title); const tl = cleanHealthText(f.timeline);
      return t && tl ? [{ ...f, title: t, timeline: tl }] : [];
    }),
    likely_causes: raw.likely_causes.slice(0, MAX_CAUSES).flatMap(c => {
      const title = cleanHealthText(c.title);
      const evidence_for = cleanList(c.evidence_for);
      return title && evidence_for.length ? [{ ...c, title, evidence_for, evidence_against: cleanList(c.evidence_against), what_would_confirm: cleanHealthText(c.what_would_confirm) ?? "", cluster_ids: c.cluster_ids.filter(id => ids.has(id)) }] : [];
    }),
    tests_to_upload: grouped,
    questions_for_doctor: cleanList(raw.questions_for_doctor),
    seek_care_sooner_if: cleanList(raw.seek_care_sooner_if),
    ...extra,
  };
}

const point = (p: Series["points"][number]) => ({ date: p.date, value: p.value ?? p.value_raw, unit: p.unit, range: [p.ref_low, p.ref_high], status: p.direction });

const event = (e: RecordEvent) => ({ date: e.date, record: RECORD_KIND_LABEL[e.record_kind], type: e.type, text: e.text, abnormal: e.abnormal });
export const MAX_UNLINKED_EVENTS = 30;

/**
 * The structured, AI-facing view of every report: connected clusters with full lab series and
 * linked record events, other persistent results, and record events no cluster claimed.
 */
export function healthPicturePayload(rows: TrendRow[], events: RecordEvent[] = []) {
  const series = buildSeries(rows);
  const clusters = findConnectedClusters(series, events);
  const inClusters = new Set(clusters.flatMap(c => c.related.map(r => r.series.key)));
  const dates = [...new Set([...series.flatMap(s => s.points.map(p => p.date)), ...events.map(e => e.date)])].sort();
  const linked = new Set(clusters.flatMap(c => c.events));
  const urgent = rows.filter(r => r.status === "red").map(r => ({ test: r.test_name ?? r.test_key ?? "Result", date: r.reports.report_date ?? r.reports.created_at?.slice(0, 10) ?? "" }));
  const payload = {
    report_dates: dates,
    connected_clusters: clusters.map(c => ({
      cluster_id: c.id, title: c.title,
      opened_by: c.triggers.map(t => ({ test: t.name, direction: t.direction, outside_in_reports: t.outside_count, first: t.first_outside, last: t.last_outside, persistent: t.persistent })),
      related_results: c.related.map(r => ({ test: r.series.name, mixed_units: r.series.mixed_units, points: r.series.points.map(point) })),
      from_other_records: c.events.map(event),
      missing_tests: c.missing.map(t => t.label),
      outdated_tests: c.outdated.map(t => ({ test: t.label, last_date: t.last_date })),
    })),
    other_persistent_results: persistentFindings(series).filter(f => !inClusters.has(f.key)).map(f => ({ test: f.name, direction: f.direction, outside_in_reports: f.outside_count, first: f.first_outside, last: f.last_outside })),
    other_record_events: events.filter(e => !linked.has(e) && (e.abnormal || e.type === "medication")).slice(-MAX_UNLINKED_EVENTS).map(event),
  };
  return { payload, clusters, series, urgent, reportCount: new Set([...rows.map(r => r.report_id), ...events.map(e => e.record_id)]).size };
}
