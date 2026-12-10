import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const { update, eq, invalidate } = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn(), invalidate: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ update: (v: unknown) => { update(v); return { eq }; } }) } }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: invalidate }) }));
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
