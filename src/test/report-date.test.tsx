import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const { update, eq, invalidate } = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn(), invalidate: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ update: (v: unknown) => { update(v); return { eq }; } }) } }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: invalidate }) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f, createServerFn: () => ({ middleware: () => ({ inputValidator: () => ({ handler: () => vi.fn() }), handler: () => vi.fn() }) }) }));
vi.mock("@/lib/report-fixes.functions", () => ({ resumeReport: vi.fn(), findMissingDates: vi.fn(), STALE_MS: 600000 }));
vi.mock("@/lib/process-report.functions", () => ({ processReport: vi.fn() }));
vi.mock("@/lib/process-record.functions", () => ({ processRecord: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="#">{children}</a> }));
import { parseReportDate, safeReportDate } from "@/lib/report-date";
import { ReportDateEdit } from "@/components/report-date-edit";

afterEach(cleanup);

describe("Reading printed report dates", () => {
  it("understands the formats labs print, day first", () => {
    expect(parseReportDate("2025-11-05")).toBe("2025-11-05");
    expect(parseReportDate("05/11/2025")).toBe("2025-11-05");
    expect(parseReportDate("5-11-2025 10:32 AM")).toBe("2025-11-05");
    expect(parseReportDate("05.11.25")).toBe("2025-11-05");
    expect(parseReportDate("11/25/2025")).toBe("2025-11-25");
    expect(parseReportDate("05-Nov-2025")).toBe("2025-11-05");
    expect(parseReportDate("5th September 2025")).toBe("2025-09-05");
    expect(parseReportDate("02 Sept 2025")).toBe("2025-09-02");
    expect(parseReportDate("August 14, 2025")).toBe("2025-08-14");
    expect(parseReportDate("Collected on")).toBeNull();
  });
  it("validates after parsing", () => {
    expect(safeReportDate("05/11/2025", { today: new Date("2026-12-10") })).toBe("2025-11-05");
    expect(safeReportDate("31/02/2025", { today: new Date("2026-12-10") })).toBeNull();
  });
});

describe("Fixing a report's date", () => {
  it("says when the date is missing and saves a new one", async () => {
    eq.mockResolvedValueOnce({ error: null });
    render(<ReportDateEdit reportId="r1" date={null} />);
    expect(screen.getByText(/charts use the upload day/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add the date" }));
    fireEvent.change(screen.getByLabelText("Report date"), { target: { value: "2025-11-05" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ report_date: "2025-11-05" }));
    expect(eq).toHaveBeenCalledWith("id", "r1");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["trend-points"] });
  });
  it("refuses a future date", () => {
    render(<ReportDateEdit reportId="r1" date="2025-01-01" />);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.change(screen.getByLabelText("Report date"), { target: { value: "2099-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/isn't in the future/);
  });
});

import { findPrintedDate } from "@/lib/report-date";
import { isStuck } from "@/components/report-fixes";

describe("Finding the date printed on old reports", () => {
  const today = new Date("2026-12-10");
  it("prefers the collection date over the report date", () => {
    const text = "Patient: A B   Age: 34\nReported On : 07/11/2025 02:10 PM\nCollected On : 05/11/2025 08:30 AM\nHaemoglobin 13.2";
    expect(findPrintedDate(text, { today })).toBe("2025-11-05");
  });
  it("reads month names and plain Date labels, and ignores impossible dates", () => {
    expect(findPrintedDate("Sample Date: 02-Sep-2025", { today })).toBe("2025-09-02");
    expect(findPrintedDate("Date: 14 August 2025", { today })).toBe("2025-08-14");
    expect(findPrintedDate("Report Date 31/02/2025\nDate 01/03/2025", { today })).toBe("2025-03-01");
    expect(findPrintedDate("Haemoglobin 13.2 g/dL", { today })).toBeNull();
  });
});

describe("Stuck reports", () => {
  it("offers a restart for never-started or long-running reports only", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    expect(isStuck({ status: "uploaded", created_at: "2026-12-10T11:59:00Z" }, now)).toBe(true);
    expect(isStuck({ status: "processing", created_at: "2026-12-10T11:55:00Z" }, now)).toBe(false);
    expect(isStuck({ status: "processing", created_at: "2026-12-10T11:30:00Z" }, now)).toBe(true);
    expect(isStuck({ status: "done", created_at: "2026-12-01T00:00:00Z" }, now)).toBe(false);
  });
});
