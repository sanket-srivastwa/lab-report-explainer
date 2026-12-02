export type ResultStatus = "green" | "yellow" | "red" | "needs_review";
export const RESULT_STATUSES: ResultStatus[] = ["green", "yellow", "red", "needs_review"];

export const STATUS_LABEL: Record<ResultStatus, string> = {
  green: "Within range",
  yellow: "Needs attention",
  red: "Urgent, talk to a doctor",
  needs_review: "Please check",
};

export const STATUS_CHIP: Record<ResultStatus, string> = {
  green: "Green",
  yellow: "Yellow",
  red: "Red",
  needs_review: "Needs review",
};

/** Unknown or missing statuses are treated as needs_review. */
export function normalizeStatus(s: string | null | undefined): ResultStatus {
  return s === "green" || s === "yellow" || s === "red" ? s : "needs_review";
}

export function countByStatus(rows: { status: string | null }[]): Record<ResultStatus, number> {
  const c: Record<ResultStatus, number> = { green: 0, yellow: 0, red: 0, needs_review: 0 };
  for (const r of rows) c[normalizeStatus(r.status)] += 1;
  return c;
}
