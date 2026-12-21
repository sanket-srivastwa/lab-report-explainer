import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const { check, remember, del } = vi.hoisted(() => ({ check: vi.fn(), remember: vi.fn(), del: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="#">{children}</a> }));
vi.mock("@/lib/report-owner.functions", () => ({ checkMyReports: check, rememberMyName: remember, OWNER_CHECK_MAX: 20 }));
vi.mock("@/lib/delete-report", () => ({ deleteReport: del, REPORT_DATA_KEYS: [["reports"]] }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { updateUser: vi.fn() } } }));
import { safeReportDate } from "@/lib/report-date";
import { profileCautions } from "@/lib/profile-caution";
import { hasAiConsent, CONSENT_VERSION } from "@/lib/ai-consent";
import { ProfileCaution } from "@/components/profile-caution";
import { newSince, OwnerCheck } from "@/components/owner-check";
import { AiConsentDialog } from "@/components/ai-consent-dialog";

afterEach(cleanup);
const today = new Date("2026-12-10T10:00:00Z");
const profile = (dob: string, sex: "male" | "female", pregnancy: "no" | "pregnant" | "breastfeeding" | null = null) =>
  ({ sex, dob, height_cm: 160, weight_kg: 55, pregnancy, conditions: [], no_conditions: true, conditions_other: "", no_allergies: true, allergies: "", no_medicines: true, medicines: "", smoking: null, alcohol: null, family_history: [] }) as never;

describe("Report dates", () => {
  it("keeps real past dates and drops future, impossible, too-old and before-birth dates", () => {
    expect(safeReportDate("2026-11-02", { today })).toBe("2026-11-02");
    expect(safeReportDate("2026-12-11", { today })).toBe("2026-12-11"); // one day of time-zone slack
    expect(safeReportDate("2027-03-01", { today })).toBeNull();
    expect(safeReportDate("2026-02-31", { today })).toBeNull();
    expect(safeReportDate("1901-05-05", { today })).toBeNull();
    expect(safeReportDate("1990-05-05", { today, dob: "1992-01-01" })).toBeNull();
    expect(safeReportDate("05/11/2026", { today })).toBe("2026-11-05"); // printed formats are read now
    expect(safeReportDate(null)).toBeNull();
  });
});

describe("Children and pregnancy", () => {
  it("adds a caution for under-18s and for pregnancy or breastfeeding only", () => {
    expect(profileCautions(profile("2015-01-01", "male"), today).map(c => c.id)).toEqual(["child"]);
    expect(profileCautions(profile("1995-01-01", "female", "pregnant"), today).map(c => c.id)).toEqual(["pregnancy"]);
    expect(profileCautions(profile("1995-01-01", "female", "breastfeeding"), today)[0]?.title).toBe("You're breastfeeding");
    expect(profileCautions(profile("1995-01-01", "female", "no"), today)).toEqual([]);
    expect(profileCautions(null)).toEqual([]);
  });
  it("renders the caution as a note", () => {
    render(<ProfileCaution profile={profile("2016-01-01", "female")} />);
    expect(screen.getByRole("note", { name: "Results for a child" })).toHaveTextContent(/paediatrician/);
  });
});

describe("AI notice", () => {
  it("counts only an agreement to the current notice", () => {
    expect(hasAiConsent({ ai_consent: { version: CONSENT_VERSION, at: "2026-12-10" } })).toBe(true);
    expect(hasAiConsent({ ai_consent: { version: 0, at: "x" } })).toBe(false);
    expect(hasAiConsent({})).toBe(false);
  });
  it("names the AI services and offers agree or sign out", () => {
    const out = vi.fn();
    render(<AiConsentDialog onSignOut={out} />);
    expect(screen.getByRole("alertdialog", { name: /How your reports are read/ })).toHaveTextContent(/Google Gemini and Groq/);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(out).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "I understand and agree" })).toBeEnabled();
  });
});

describe("Checking earlier reports", () => {
  it("lists reports that look like someone else's, and removes or keeps them", async () => {
    check.mockResolvedValueOnce({ ok: true, checked: 3, skipped: 0, not_mine: [
      { id: "a", label: "CBC", is_lab: true, message: "\"CBC\" is for Asha Verma, not Vikram Choudhary.", name: "Asha Verma" },
      { id: "b", label: "Thyroid", is_lab: true, message: "\"Thyroid\" is for V Choudhary, not Vikram Choudhary.", name: "V Choudhary" },
    ] });
    del.mockResolvedValueOnce(undefined);
    remember.mockResolvedValueOnce({ ok: true });
    const confirmed = vi.fn();
    render(<OwnerCheck newCount={2} onConfirmed={confirmed} />);
    expect(screen.getByText(/You added 2 new reports/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check my reports" }));
    expect(await screen.findByText("2 reports may be someone else's")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]!);
    await waitFor(() => expect(del).toHaveBeenCalledWith("a"));
    await waitFor(() => expect(screen.queryByText(/Asha Verma/)).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "It's mine" }));
    await waitFor(() => expect(remember).toHaveBeenCalledWith({ data: { name: "V Choudhary" } }));
    expect(await screen.findByText(/They all look like yours/)).toBeInTheDocument();
    expect(confirmed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
  });

  it("counts only reports added since the last confirmation", () => {
    const reports = [{ status: "done", created_at: "2026-12-20T10:00:00Z" }, { status: "done", created_at: "2026-12-22T10:00:00Z" }, { status: "processing", created_at: "2026-12-22T11:00:00Z" }];
    expect(newSince(reports, null)).toBe(2);
    expect(newSince(reports, "2026-12-21T00:00:00Z")).toBe(1);
    expect(newSince(reports, "2026-12-23T00:00:00Z")).toBe(0);
  });
});
