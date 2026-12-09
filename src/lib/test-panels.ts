/**
 * Umbrella tests a doctor actually orders. Single parameters (MCV, RDW…) are grouped into
 * their panel (CBC), so "tests to get" reads like a prescription. Curated in code; the AI may
 * add scans or procedures, which stay as their own items.
 */
import { CLUSTERS } from "@/lib/clinical-clusters";

export type TestKind = "lab" | "imaging" | "procedure";
export type PanelTest = { name: string; kind: TestKind; reason: string; includes: string[] };
type Panel = { id: string; name: string; members: string[]; alias?: RegExp };

export const PANELS: Panel[] = [
  { id: "cbc", name: "Complete Blood Count (CBC)", members: ["hb", "rbc", "hct", "mcv", "mch", "rdw", "wbc"], alias: /\b(cbc|complete blood count|full blood count|fbc|ha?emogram)\b/ },
  { id: "iron", name: "Iron studies", members: ["ferritin", "iron", "tibc", "tsat"], alias: /\biron (studies|profile|panel)\b/ },
  { id: "b12", name: "Vitamin B12", members: ["b12"] },
  { id: "folate", name: "Folate (folic acid)", members: ["folate"] },
  { id: "retic", name: "Reticulocyte count", members: ["retic"] },
  { id: "thyroid", name: "Thyroid profile (TSH, T3, T4)", members: ["tsh", "ft4", "ft3"], alias: /\b(thyroid (profile|function|panel)|tft)\b/ },
  { id: "tpo", name: "Anti-TPO antibodies", members: ["tpo"] },
  { id: "lft", name: "Liver function test (LFT)", members: ["alt", "ast", "alp", "ggt", "bili", "albumin"], alias: /\b(lft|liver function( test)?|liver profile)\b/ },
  { id: "kft", name: "Kidney function test (KFT)", members: ["creat", "egfr", "urea", "potassium", "uric"], alias: /\b(kft|rft|kidney function|renal function|renal profile)\b/ },
  { id: "uacr", name: "Urine albumin-creatinine ratio (ACR)", members: ["uacr"] },
  { id: "sugar", name: "Blood sugar tests (HbA1c, fasting glucose)", members: ["hba1c", "fbs", "insulin"], alias: /\b(blood sugar (tests?|profile)|diabetes (panel|profile))\b/ },
  { id: "lipid", name: "Lipid profile", members: ["ldl", "hdl", "tg", "tc"], alias: /\b(lipid (profile|panel)|cholesterol (test|panel))\b/ },
  { id: "inflammation", name: "Inflammation markers (CRP, ESR)", members: ["crp", "esr"] },
  { id: "vitd", name: "Vitamin D (25-OH)", members: ["vitd"] },
  { id: "bone", name: "Bone profile (calcium, phosphorus, PTH)", members: ["calcium", "phos", "pth"], alias: /\bbone (profile|panel)\b/ },
];

const IMAGING = /\b(ultra ?sound|usg|sonograph\w*|mri|ct|cat scan|x ?-?ray|scan|echo\w*|doppler|dexa|mammogra\w*|fibroscan|elastograph\w*)\b/i;
const PROCEDURE = /\b(endoscop\w*|colonoscop\w*|gastroscop\w*|biops\w*|bone marrow|ecg|ekg|stress test|holter|spirometr\w*)\b/i;
const norm = (s: string) => s.toLowerCase().replace(/[_-]/g, " ").replace(/\s+/g, " ").trim();
const MEMBER_LABEL = new Map(CLUSTERS.flatMap(c => c.members.map(m => [m.id, m.label] as const)));

/** The cluster member a test name refers to (e.g. "Serum ferritin" → ferritin). */
function memberFor(name: string): string | undefined {
  const t = norm(name);
  for (const c of CLUSTERS) for (const m of c.members) if (m.pattern.test(t) && !m.exclude?.test(t)) return m.id;
  return undefined;
}
/** The panel a test belongs to, and the member it names (none when it names the panel itself). */
export function panelFor(name: string): { panel: Panel; member: string | null } | null {
  const t = norm(name);
  const byAlias = PANELS.find(p => p.alias?.test(t));
  if (byAlias) return { panel: byAlias, member: null };
  const member = memberFor(name);
  const panel = member ? PANELS.find(p => p.members.includes(member)) : undefined;
  return panel && member ? { panel, member: panel.members.length > 1 ? member : null } : null;
}
export const kindOf = (name: string, given?: TestKind): TestKind => given ?? (PROCEDURE.test(name) ? "procedure" : IMAGING.test(name) ? "imaging" : "lab");

/**
 * Groups single tests into the panel a doctor would order. Tests in the same panel merge into
 * one item listing what it includes; scans, procedures and unknown tests stay as they are.
 * Order follows the first appearance of each panel or test.
 */
export function groupIntoPanels(tests: { test: string; reason: string; kind?: TestKind | undefined; includes?: string[] | undefined }[]): PanelTest[] {
  const out: (PanelTest & { id: string })[] = [];
  for (const t of tests) {
    const kind = kindOf(t.test, t.kind);
    const match = kind === "lab" ? panelFor(t.test) : null;
    const id = match ? match.panel.id : `single:${norm(t.test)}`;
    const existing = out.find(x => x.id === id);
    const includes = match ? (match.member ? [MEMBER_LABEL.get(match.member) ?? t.test] : []) : (t.includes ?? []).slice(0, 8);
    if (existing) {
      for (const i of includes) if (!existing.includes.includes(i)) existing.includes.push(i);
      continue;
    }
    out.push({ id, name: match ? match.panel.name : t.test, kind, reason: t.reason, includes: [...new Set(includes)] });
  }
  return out.map(({ id: _id, ...rest }) => rest);
}

export const KIND_LABEL: Record<TestKind, string> = { lab: "Blood or urine test", imaging: "Scan", procedure: "Procedure" };
