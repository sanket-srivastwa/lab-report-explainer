import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => () => new Promise(() => {}) }));
vi.mock("@/lib/health-picture.functions", () => ({ generateHealthPicture: vi.fn() }));
vi.mock("@/lib/doctors.functions", () => ({ findDoctors: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> }));
import { HealthPicturePage } from "@/components/health-picture";
import type { TrendRow } from "@/lib/trends-presentation";

const row = (test: string, date: string, v: number, low: number, high: number): TrendRow => ({ id: `${test}${date}`, report_id: date, test_key: test.toLowerCase(), test_name: test, value_numeric: v, value_raw: String(v), unit: null, ref_low: low, ref_high: high, status: v < low || v > high ? "yellow" : "green", trend: null, reports: { report_date: date, created_at: `${date}T00:00:00Z` } });
afterEach(cleanup);

describe("Health picture layout", () => {
  it("opens only the first finding, has no 'Not on file yet', and folds the rest", () => {
    const qc = new QueryClient();
    qc.setQueryData(["trend-points", "me"], [row("Haemoglobin", "2026-03-01", 11.8, 12, 15.5), row("Haemoglobin", "2026-07-01", 12.4, 12.5, 15.5), row("TSH", "2026-07-01", 6.2, 0.4, 4)]);
    qc.setQueryData(["health-records", "me"], []);
    render(<QueryClientProvider client={qc}><HealthPicturePage /></QueryClientProvider>);
    const toggles = screen.getAllByRole("button", { expanded: true }).concat(screen.getAllByRole("button", { expanded: false })).filter(b => b.getAttribute("aria-controls")?.startsWith("finding-"));
    expect(toggles).toHaveLength(2);
    expect(toggles.filter(b => b.getAttribute("aria-expanded") === "true")).toHaveLength(1);
    expect(screen.queryByText(/Not on file yet/)).toBeNull();
    const closed = toggles.find(b => b.getAttribute("aria-expanded") === "false")!;
    expect(document.getElementById(closed.getAttribute("aria-controls")!)).toHaveClass("hidden");
    fireEvent.click(closed);
    expect(closed).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: /Connected findings/ })).toHaveAttribute("href", "#findings");
  });
});
