/**
 * Guardrail: a report date must be a real calendar date, not in the future (one day of slack for
 * time zones), not before 1950, and not before the patient was born. Otherwise it's dropped
 * (the report then sorts by upload date) rather than putting trends in the wrong order.
 */
export function safeReportDate(date: string | null | undefined, { dob = null, today = new Date() }: { dob?: string | null; today?: Date } = {}): string | null {
  if (!date) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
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
