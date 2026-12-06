import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InsightSection } from "@/lib/insights-presentation";
import type { Json } from "@/integrations/supabase/types";
const { generate } = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => generate }));
vi.mock("@/lib/insights.functions", () => ({ generateInsights: vi.fn() }));
import { ReportInsights } from "@/components/report-insights";
const saved: Json = {
  headline: "Some results are outside the reference range.", urgent_note: "Discuss these results promptly.",
  patterns: [], possible_explanations: [{ title: "Possible explanation", confidence: "low", based_on: ["Test A"], why_it_may_apply: "Worth discussing.", what_would_help_clarify: "Earlier results." }],
  tests_to_discuss: [{ test: "Follow-up test", reason: "To clarify the result." }], changes_since_last_report: "Some values changed.",
  general_lifestyle_ideas: ["Maintain regular sleep."], questions_for_doctor: ["Should this test be repeated?"], seek_care_sooner_if: ["Symptoms persist."], limits: "Based only on lab values.",
};
function Harness({ insights }: { insights: Json | null }) {
  const [section, setSection] = useState<InsightSection>("explanations");
  return <ReportInsights reportId="report-123" insights={insights} generatedAt="2026-12-06" reportSelector={null} section={section} onSectionChange={setSection} />;
}
function mount(insights: Json | null) { return render(<QueryClientProvider client={new QueryClient()}><Harness insights={insights} /></QueryClientProvider>); }
afterEach(cleanup);
beforeEach(() => { generate.mockReset(); generate.mockResolvedValue({ ok: true }); });
describe("Dedicated Insights behavior", () => {
  it("reuses saved insights until explicitly refreshed", async () => {
    mount(saved);
    expect(generate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Refresh insights" }));
    await waitFor(() => expect(generate).toHaveBeenCalledExactlyOnceWith({ data: { report_id: "report-123" } }));
  });
  it("generates missing insights only once on first open", async () => {
    mount(null);
    await waitFor(() => expect(generate).toHaveBeenCalledExactlyOnceWith({ data: { report_id: "report-123" } }));
  });
  it("switches exclusive sections without generating again and keeps the urgent note visible", () => {
    mount(saved);
    expect(screen.getByRole("button", { name: "Possible explanations" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("checkbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tests and questions" }));
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.getByRole("note")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Lifestyle and safety" }));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("note")).toBeVisible();
    expect(generate).not.toHaveBeenCalled();
  });
});
