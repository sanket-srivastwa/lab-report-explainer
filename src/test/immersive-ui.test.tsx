import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { ask } = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => ask }));
vi.mock("@/lib/symptom-checker.functions", () => ({ nextQuestion: vi.fn() }));
vi.mock("@/lib/symptom-requests.functions", () => ({ answerSymptomRequest: vi.fn() }));
vi.mock("@/lib/doctors.functions", () => ({ findDoctors: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> }));
import { OnboardingWizard } from "@/components/onboarding-wizard";
import { SymptomChecker } from "@/components/symptom-checker";
import { applyTheme, readTheme, saveTheme } from "@/lib/theme";

const REPORT = "3f1c2a54-7b8e-4c2d-9a10-2b3c4d5e6f70";
// Node's own (flag-gated) localStorage can shadow jsdom's, so use a simple in-memory one.
const memoryStorage = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 }; };
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); document.documentElement.classList.remove("dark"); });
beforeEach(() => { ask.mockReset(); vi.stubGlobal("localStorage", memoryStorage()); });

describe("theme", () => {
  it("saves light/dark, and 'match my device' clears the choice", () => {
    saveTheme("dark");
    expect(readTheme()).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");
    saveTheme("light");
    expect(document.documentElement).not.toHaveClass("dark");
    saveTheme("system");
    expect(readTheme()).toBe("system");
    expect(localStorage.getItem("theme")).toBeNull();
    applyTheme("dark");
    expect(document.documentElement).toHaveClass("dark");
  });
});

describe("About-you onboarding", () => {
  it("asks one question per screen, requires the basics, and saves at the end", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<OnboardingWizard initial={null} onSave={save} />);
    const dialog = screen.getByRole("dialog");
    expect(screen.queryByRole("button", { name: /close/i })).toBeNull(); // required: no way out
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose one to continue.");
    fireEvent.click(screen.getByRole("radio", { name: "Male" }));
    await screen.findByRole("heading", { name: "When were you born?" });
    fireEvent.change(screen.getByLabelText("Date of birth"), { target: { value: "1985-04-02" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.change(await screen.findByLabelText("Height"), { target: { value: "175" } });
    fireEvent.change(screen.getByLabelText("Weight"), { target: { value: "80" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    // Optional steps can be skipped; pregnancy is never asked for a man.
    for (const title of ["Any health conditions you've been told you have?", "Any allergies?", "Medicines you take regularly?", "A little about your habits", "Does anything run in your close family?"]) {
      expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    }
    fireEvent.click(await screen.findByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ sex: "male", dob: "1985-04-02", height_cm: 175, weight_kg: 80, pregnancy: null })));
  });
});

describe("Symptom check after an upload, full-screen", () => {
  it("plays on the black stage and can be closed back to the page without losing progress", async () => {
    ask.mockResolvedValueOnce({ ok: true, step: { kind: "question", text: "Do you get breathless on stairs?", why_asking: "", answer_type: "yes_no", options: ["Yes", "No"], working_causes: [], about: null, agenda_index: null, agenda_total: 0 } });
    render(<SymptomChecker reportId={REPORT} immersive />);
    const dialog = screen.getByRole("dialog", { name: "Symptom check" });
    expect(await within(dialog).findByRole("heading", { name: "Do you get breathless on stairs?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close (your answers are kept)" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("heading", { name: "Do you get breathless on stairs?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to full screen" })).toBeInTheDocument();
  });
});
