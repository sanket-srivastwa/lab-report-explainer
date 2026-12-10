const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: number) => String(n).padStart(2, "0");
const year = (y: string) => y.length === 2 ? 2000 + +y : +y;
/**
 * Turns a date as printed on a report into YYYY-MM-DD. Numeric dates are read day first
 * (05/11/2025 = 5 Nov), as Indian, UK and European labs print them, unless the first number
 * can only be a month's partner (e.g. 11/25/2025). A time after the date is ignored.
 */
export function parseReportDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim().toLowerCase().replace(/(st|nd|rd|th)\b/g, "").replace(/,/g, " ").replace(/\s+/g, " ");
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${pad(+m[2]!)}-${pad(+m[3]!)}`;
  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})\b/.exec(t);
  if (m) {
    let [d, mo] = [+m[1]!, +m[2]!];
    if (mo > 12 && d <= 12) [d, mo] = [mo, d];
    return `${year(m[3]!)}-${pad(mo)}-${pad(d)}`;
  }
  m = /^(\d{1,2})[-/. ]?([a-z]{3,9})[-/. ]?(\d{4}|\d{2})\b/.exec(t);
  if (m && MONTHS[m[2]!.slice(0, m[2]!.startsWith("sept") ? 4 : 3)]) return `${year(m[3]!)}-${pad(MONTHS[m[2]!.slice(0, m[2]!.startsWith("sept") ? 4 : 3)]!)}-${pad(+m[1]!)}`;
  m = /^([a-z]{3,9})[-/. ]?(\d{1,2})[-/. ]+(\d{4})\b/.exec(t);
  if (m && MONTHS[m[1]!.slice(0, 3)]) return `${m[3]}-${pad(MONTHS[m[1]!.slice(0, 3)]!)}-${pad(+m[2]!)}`;
  return null;
}

/**
 * Guardrail: a report date must be a real calendar date, not in the future (one day of slack for
 * time zones), not before 1950, and not before the patient was born. Otherwise it's dropped
 * (the report then sorts by upload date) rather than putting trends in the wrong order.
 */
export function safeReportDate(date: string | null | undefined, { dob = null, today = new Date() }: { dob?: string | null; today?: Date } = {}): string | null {
  if (!date) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(parseReportDate(date) ?? "");
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  // Rejects 2026-02-31 and the like.
  if (d.getUTCFullYear() !== +m[1]! || d.getUTCMonth() !== +m[2]! - 1 || d.getUTCDate() !== +m[3]!) return null;
  const iso = d.toISOString().slice(0, 10);
  const tomorrow = new Date(today.getTime() + 86_400_000).toISOString().slice(0, 10);
  if (iso > tomorrow || iso < "1950-01-01") return null;
  if (dob && /^\d{4}-\d{2}-\d{2}$/.test(dob) && iso < dob) return null;
  return iso;
}

const DATE = String.raw`(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/. ]\d{1,2}[-/. ]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?[-/. ]?[A-Za-z]{3,9}[-/. ,]+\d{2,4}|[A-Za-z]{3,9}\.? \d{1,2},? \d{4})`;
/** Labels in order of preference: when the sample was taken beats when it was reported. */
const LABELS = [
  String.raw`(?:sample\s+)?collect(?:ed|ion)(?:\s+(?:date|on|at|time|date\s*&\s*time))?`,
  String.raw`sample\s+(?:date|drawn|taken)`,
  String.raw`(?:registered|registration|received)(?:\s+(?:date|on|at))?`,
  String.raw`report(?:ed)?(?:\s+(?:date|on|at))?`,
  String.raw`(?:test\s+|visit\s+)?date`,
];
/**
 * Finds the report date printed in a lab report's text, no AI needed: the value after a
 * "Collected on" / "Sample date" / "Reported" / "Date" label, then validated.
 */
export function findPrintedDate(text: string, opts: { dob?: string | null; today?: Date } = {}): string | null {
  for (const label of LABELS) {
    const re = new RegExp(String.raw`\b${label}\s*[:\-–]?\s*${DATE}`, "gi");
    for (const m of text.matchAll(re)) {
      const ok = safeReportDate(m[1] ?? null, opts);
      if (ok) return ok;
    }
  }
  return null;
}
