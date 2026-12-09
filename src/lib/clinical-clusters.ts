/**
 * Curated map of tests that belong together. Code decides which clusters an abnormal result
 * opens, which related results to show across reports, and which tests are missing or out of
 * date. The AI only explains and ranks what this module finds.
 */
import type { RecordEvent } from "@/lib/clinical-records";
import { latestOutside, persistentFindings, type Direction, type PersistentFinding, type Series } from "@/lib/longitudinal";

type Member = { id: string; label: string; pattern: RegExp; triggers?: ("low" | "high")[] | undefined; workup?: boolean; exclude?: RegExp | undefined };
export type ClusterDef = {
  id: string; title: string; specialist: string; members: Member[];
  /** Words in imaging/endoscopy/biopsy findings and medicine names that relate to this cluster (used once non-lab records are analysed). */
  finding_keywords: RegExp[]; medication_patterns: RegExp[];
};

const m = (id: string, label: string, pattern: RegExp, triggers?: Member["triggers"], workup = true, exclude?: RegExp): Member => ({ id, label, pattern, triggers, workup, exclude });

export const CLUSTERS: ClusterDef[] = [
  { id: "anaemia", title: "Haemoglobin and red blood cells", specialist: "General physician or haematologist", members: [
    m("hb", "Haemoglobin", /\b(hemoglobin|haemoglobin|hgb|hb)\b/, ["low"], true, /\b(glycated|glycosylated|a1c|corpuscular|mch|mchc|urine)\b/),
    m("rbc", "Red blood cell count", /\b(rbc|red blood cell|erythrocyte)s?\b(?! ?(folate|distribution))/, ["low"], false),
    m("hct", "Haematocrit", /\b(hematocrit|haematocrit|hct|pcv|packed cell volume)\b/, ["low"], false),
    m("mcv", "MCV (red cell size)", /\b(mcv|mean corpuscular volume)\b/, ["low", "high"]),
    m("mch", "MCH", /\b(mch|mean corpuscular hemoglobin|mean corpuscular haemoglobin)\b(?! ?conc)/, ["low"], false),
    m("rdw", "RDW", /\b(rdw|red cell distribution width)\b/, ["high"]),
    m("ferritin", "Ferritin", /\bferritin\b/, ["low"]),
    m("iron", "Serum iron", /\b(serum iron|iron)\b/, ["low"], true, /\b(binding|saturation|tibc)\b/),
    m("tibc", "TIBC", /\b(tibc|total iron binding capacity|iron binding)\b/, ["high"]),
    m("tsat", "Transferrin saturation", /\b(transferrin saturation|tsat|iron saturation)\b/, ["low"], false),
    m("b12", "Vitamin B12", /\b(b12|b 12|cobalamin|cyanocobalamin)\b/, ["low"]),
    m("folate", "Folate", /\b(folate|folic acid)\b/, ["low"]),
    m("retic", "Reticulocyte count", /\breticulocytes?\b/, undefined, false),
  ], finding_keywords: [/\b(gastritis|ulcers?|erosions?|bleed\w*|varices|celiac|coeliac|villous atrophy|polyps?|haemorrhoids?|hemorrhoids?|menorrhagia|fibroids?)\b/i, /\b(an(a)?emia|an(a)?emic|iron deficiency|thalass(a)?emia|b12 deficiency|folate deficiency|menorrhagia|heavy periods)\b/i], medication_patterns: [/\b(metformin|omeprazole|pantoprazole|esomeprazole|rabeprazole|lansoprazole|aspirin|clopidogrel|ibuprofen|naproxen|diclofenac|methotrexate|warfarin|apixaban|rivaroxaban)\b/i] },

  { id: "thyroid", title: "Thyroid function", specialist: "Endocrinologist", members: [
    m("tsh", "TSH", /\b(tsh|thyroid stimulating hormone)\b/, ["low", "high"]),
    m("ft4", "Free T4", /\b(free t4|ft4|t4|thyroxine)\b/, ["low", "high"]),
    m("ft3", "Free T3", /\b(free t3|ft3|t3|triiodothyronine)\b/, ["low", "high"], false),
    m("tpo", "Anti-TPO antibodies", /\b(anti ?tpo|thyroid peroxidase)\b/, ["high"], false),
  ], finding_keywords: [/\b(thyroid nodule|goitre|goiter|thyroiditis)\b/i, /\b(hypothyroid\w*|hyperthyroid\w*|hashimoto\w*|graves|thyroiditis|goitre|goiter)\b/i], medication_patterns: [/\b(levothyroxine|thyroxine|carbimazole|methimazole|amiodarone|lithium)\b/i] },

  { id: "liver", title: "Liver", specialist: "Gastroenterologist or hepatologist", members: [
    m("alt", "ALT (SGPT)", /\b(alt|sgpt|alanine aminotransferase)\b/, ["high"]),
    m("ast", "AST (SGOT)", /\b(ast|sgot|aspartate aminotransferase)\b/, ["high"]),
    m("alp", "Alkaline phosphatase", /\b(alp|alkaline phosphatase)\b/, ["high"]),
    m("ggt", "GGT", /\b(ggt|gamma ?gt|gamma glutamyl)\w*\b/, ["high"]),
    m("bili", "Bilirubin", /\bbilirubin\b/, ["high"]),
    m("albumin", "Albumin", /\balbumin\b(?! ?(creatinine|urine))/, ["low"]),
  ], finding_keywords: [/\b(fatty liver|steatosis|hepatomegaly|cirrhosis|gallstones?|cholelithiasis|fibrosis)\b/i, /\b(hepatitis|nafld|masld|fatty liver|cirrhosis|jaundice)\b/i], medication_patterns: [/\b(statin|atorvastatin|rosuvastatin|paracetamol|acetaminophen|isoniazid|methotrexate|valproate)\b/i] },

  { id: "kidney", title: "Kidney", specialist: "Nephrologist", members: [
    m("creat", "Creatinine", /\bcreatinine\b(?! ?(ratio|clearance))/, ["high"]),
    m("egfr", "eGFR", /\b(egfr|gfr|glomerular filtration)\b/, ["low"]),
    m("urea", "Urea / BUN", /\b(urea|bun|blood urea nitrogen)\b/, ["high"]),
    m("potassium", "Potassium", /\bpotassium\b/, ["low", "high"]),
    m("uacr", "Urine albumin (ACR)", /\b(uacr|acr|microalbumin|albumin creatinine ratio|urine albumin)\b/, ["high"]),
    m("uric", "Uric acid", /\buric acid\b/, ["high"], false),
  ], finding_keywords: [/\b(renal calculus|kidney stone|nephrolithiasis|hydronephrosis|renal cyst|small kidneys?|echogenic kidneys?)\b/i, /\b(ckd|chronic kidney|kidney disease|nephropathy|renal (failure|impairment|insufficiency))\b/i], medication_patterns: [/\b(ibuprofen|naproxen|diclofenac|lisinopril|enalapril|ramipril|losartan|telmisartan|furosemide|hydrochlorothiazide|lithium)\b/i] },

  { id: "glucose", title: "Blood sugar", specialist: "Endocrinologist or diabetologist", members: [
    m("fbs", "Fasting glucose", /\b(fasting (blood )?(glucose|sugar)|fbs|fpg|glucose)\b/, ["high"], true, /\b(urine|average|eag|post ?prandial|pp|random)\b/),
    m("hba1c", "HbA1c", /\b(hba1c|a1c|glycated|glycosylated)\b/, ["high"]),
    m("insulin", "Fasting insulin", /\binsulin\b/, ["high"], false),
  ], finding_keywords: [/\b(fatty liver|steatosis|retinopathy)\b/i, /\b(diabetes|diabetic|prediabetes|pre-diabetes|t2dm|dm ?2|insulin resistance|pcos|pcod)\b/i], medication_patterns: [/\b(metformin|glimepiride|gliclazide|sitagliptin|vildagliptin|empagliflozin|dapagliflozin|insulin|prednisolone|dexamethasone)\b/i] },

  { id: "lipids", title: "Cholesterol and fats", specialist: "General physician or cardiologist", members: [
    m("ldl", "LDL cholesterol", /\b(ldl|low density)\b/, ["high"]),
    m("hdl", "HDL cholesterol", /\b(hdl|high density)\b/, ["low"], true, /\b(non hdl|ratio)\b/),
    m("tg", "Triglycerides", /\btriglycerides?\b/, ["high"]),
    m("tc", "Total cholesterol", /\b(total cholesterol|cholesterol total|cholesterol)\b/, ["high"], true, /\b(ldl|hdl|vldl|ratio)\b/),
  ], finding_keywords: [/\b(fatty liver|steatosis|plaque|atheroma|calcification)\b/i, /\b(dyslipid(a)?emia|hypercholesterol(a)?emia|hyperlipid(a)?emia|hypertriglycerid(a)?emia|coronary artery disease|cad)\b/i], medication_patterns: [/\b(atorvastatin|rosuvastatin|simvastatin|ezetimibe|fenofibrate)\b/i] },

  { id: "inflammation", title: "Inflammation and infection markers", specialist: "General physician", members: [
    m("crp", "CRP", /\b(crp|hs ?crp|c reactive protein)\b/, ["high"]),
    m("esr", "ESR", /\b(esr|erythrocyte sedimentation)\b/, ["high"]),
    m("wbc", "White blood cells", /\b(wbc|white blood cells?|leukocytes?|total leucocyte count|tlc)\b/, ["low", "high"]),
  ], finding_keywords: [/\b(inflammation|inflammatory|colitis|abscess|consolidation|effusion|lymphadenopathy)\b/i, /\b(arthritis|lupus|sle|crohn\w*|ulcerative colitis|ibd|tuberculosis|infection)\b/i], medication_patterns: [/\b(prednisolone|methylprednisolone|methotrexate|hydroxychloroquine)\b/i] },

  { id: "bone", title: "Vitamin D, calcium and bone", specialist: "Endocrinologist", members: [
    m("vitd", "Vitamin D", /\b(vitamin d|25 ?oh|25 hydroxy|vit d|cholecalciferol)\b/, ["low"]),
    m("calcium", "Calcium", /\bcalcium\b/, ["low", "high"]),
    m("pth", "PTH", /\b(pth|parathyroid hormone|parathormone)\b/, ["high", "low"]),
    m("phos", "Phosphorus", /\b(phosphorus|phosphate)\b/, ["low", "high"], false),
  ], finding_keywords: [/\b(osteopenia|osteoporosis|fracture|low bone density)\b/i, /\b(vitamin d deficiency|osteoporosis|osteopenia|hyperparathyroid\w*|hypocalc(a)?emia)\b/i], medication_patterns: [/\b(prednisolone|omeprazole|pantoprazole|levothyroxine)\b/i] },
];

const norm = (s: string) => s.toLowerCase().replace(/[_-]/g, " ").replace(/\s+/g, " ").trim();
/** The first member of `def` matching this test, by test key or name. */
export function memberFor(def: ClusterDef, s: Pick<Series, "key" | "name">) {
  const text = `${norm(s.key)} | ${norm(s.name)}`;
  return def.members.find(member => member.pattern.test(text) && !member.exclude?.test(text));
}

export type ClusterTest = { member: string; label: string; series: Series };
export type ClusterMatch = {
  id: string; title: string; specialist: string;
  /** Results that opened this cluster: persistent first, then new in the latest report. */
  triggers: { member: string; name: string; direction: "low" | "high"; persistent: boolean; outside_count: number; first_outside: string; last_outside: string }[];
  /** Every related test on file, each with its full series across reports. */
  related: ClusterTest[];
  /** Findings, conditions and medicines from prescriptions, imaging, endoscopy and biopsy reports that relate to this cluster. */
  events: RecordEvent[];
  /** Workup tests never uploaded. */
  missing: { member: string; label: string }[];
  /** Workup tests whose latest result is more than `staleDays` older than the latest trigger. */
  outdated: { member: string; label: string; last_date: string }[];
  score: number;
};

const days = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;

/** Whether a record event belongs to this cluster: findings and conditions by keyword, medicines by name. */
export function eventMatches(def: ClusterDef, e: RecordEvent) {
  if (e.type === "test_advised") return def.members.some(member => member.pattern.test(norm(e.text)) && !member.exclude?.test(norm(e.text)));
  const patterns = e.type === "medication" ? def.medication_patterns : def.finding_keywords;
  return patterns.some(p => p.test(e.text));
}

/**
 * Clusters opened by lab results outside range, or by an abnormal finding or condition in another record.
 * Medicines and advised tests never open a cluster on their own; they are attached as context.
 */
export function findConnectedClusters(series: Series[], events: RecordEvent[] = [], { staleDays = 120 } = {}): ClusterMatch[] {
  const persistent = persistentFindings(series);
  const latest = latestOutside(series);
  const matches: ClusterMatch[] = [];
  for (const def of CLUSTERS) {
    const related: ClusterTest[] = [];
    for (const s of series) { const member = memberFor(def, s); if (member) related.push({ member: member.id, label: member.label, series: s }); }
    const triggers: ClusterMatch["triggers"] = [];
    for (const { member, series: s } of related) {
      const def_member = def.members.find(x => x.id === member)!;
      const allowed = (d: Direction): d is "low" | "high" => (d === "low" || d === "high") && !!def_member.triggers?.includes(d);
      const p: PersistentFinding | undefined = persistent.find(f => f.key === s.key && allowed(f.direction));
      if (p) { triggers.push({ member, name: s.name, direction: p.direction, persistent: true, outside_count: p.outside_count, first_outside: p.first_outside, last_outside: p.last_outside }); continue; }
      const l = latest.find(f => f.key === s.key);
      if (l && allowed(l.direction)) triggers.push({ member, name: s.name, direction: l.direction, persistent: false, outside_count: 1, first_outside: l.date, last_outside: l.date });
    }
    const linked = events.filter(e => eventMatches(def, e));
    const opening = linked.filter(e => e.abnormal && (e.type === "finding" || e.type === "condition"));
    if (!triggers.length && !opening.length) continue;
    const present = new Set(related.map(r => r.member));
    const missing = def.members.filter(x => x.workup && !present.has(x.id)).map(x => ({ member: x.id, label: x.label }));
    const lastTrigger = [...triggers.map(t => t.last_outside), ...opening.map(e => e.date)].sort().at(-1)!;
    const outdated = related.flatMap(r => {
      const member = def.members.find(x => x.id === r.member)!;
      const last = r.series.points.at(-1)?.date;
      return member.workup && last && days(last, lastTrigger) > staleDays && !triggers.some(t => t.member === r.member) ? [{ member: r.member, label: r.label, last_date: last }] : [];
    });
    const score = triggers.reduce((n, t) => n + (t.persistent ? 2 + t.outside_count : 1), 0) + opening.length;
    matches.push({ id: def.id, title: def.title, specialist: def.specialist, triggers, related, events: linked, missing, outdated, score });
  }
  return matches.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
}
