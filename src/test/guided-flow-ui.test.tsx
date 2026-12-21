import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { ask } = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => ask }));
vi.mock("@/lib/symptom-checker.functions", () => ({ nextQuestion: vi.fn() }));
vi.mock("@/lib/symptom-requests.functions", () => ({ answerSymptomRequest: vi.fn() }));
vi.mock("@/lib/doctors.functions", () => ({ findDoctors: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> }));
import { GetStarted } from "@/components/get-started";
import { SymptomChecker } from "@/components/symptom-checker";

const REPORT = "3f1c2a54-7b8e-4c2d-9a10-2b3c4d5e6f70";
const question = (text: string) => ({ ok: true, step: { kind: "question", text, why_asking: "", answer_type: "yes_no", options: ["Yes", "No", "Sometimes", "Not sure"], working_causes: [] } });
const result = (focus: unknown, tests = [{ name: "Iron studies", kind: "lab", reason: "Shows iron stores.", includes: ["Ferritin"] }]) => ({ ok: true, step: { kind: "done", working_causes: [], focus, result: {
  summary: "Your low haemoglobin and tiredness point toward iron deficiency.", value_insights: [{ item: "Haemoglobin", meaning: "Low haemoglobin fits with your breathlessness on stairs." }],
  likely_causes: [{ title: "Iron deficiency", strength: "moderate", evidence_for: ["Hb 10.4 g/dL."], evidence_against: [], what_would_confirm: "Iron studies." }],
  tests_to_upload: tests, specialist_to_consider: "General physician", seek_care_sooner_if: [] } } });
const focus = { id: REPORT, is_lab: true, label: "City Lab", date: "2026-12-01", impression: null, abnormal: [{ item: "Haemoglobin", value: "10.4", unit: "g/dL", range: "12–15.5", direction: "low", critical: false }] };
// There is no checklist before the questions any more; kept as a no-op so the steps still read in order.
const passScreen = () => undefined;

afterEach(() => { cleanup(); sessionStorage.clear(); });
beforeEach(() => { ask.mockReset(); });

describe("First-run chooser", () => {
  it("offers uploading a report or checking symptoms", () => {
    render(<GetStarted />);
    expect(screen.getByRole("link", { name: /Upload a report/ })).toHaveAttribute("href", "/upload");
    expect(screen.getByRole("link", { name: /Check my symptoms/ })).toHaveAttribute("href", "/symptoms");
  });
});

describe("Symptom check after an upload", () => {
  it("goes straight to a question about the report, with no checklist first", async () => {
    ask.mockResolvedValueOnce(question("Do you get breathless on stairs?"));
    render(<SymptomChecker reportId={REPORT} />);
    expect(screen.queryByRole("button", { name: "Start from my reports" })).toBeNull();
    expect(screen.queryByRole("button", { name: "None of these" })).toBeNull();
    expect(await screen.findByRole("heading", { name: "Do you get breathless on stairs?" })).toBeInTheDocument();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith({ data: { complaint: null, emergency: [], answers: [], focus_report_id: REPORT } });
  });

  it("waits while the report is being read, then starts the questions", async () => {
    ask.mockResolvedValueOnce({ ok: false, error: "Your report is still being read.", waiting: true }).mockResolvedValueOnce(question("Have your periods been heavier than usual?"));
    render(<SymptomChecker reportId={REPORT} />);
    passScreen();
    expect(await screen.findByText(/Your questions will start as soon as it's ready/)).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Have your periods been heavier than usual?" }, { timeout: 5000 })).toBeInTheDocument();
    expect(ask).toHaveBeenCalledTimes(2);
  }, 8000);

  it("offers to continue with symptoms only when the report can't be read", async () => {
    ask.mockResolvedValueOnce({ ok: false, error: "We couldn't read this report.", report_failed: true }).mockResolvedValueOnce(question("What is bothering you most?"));
    render(<SymptomChecker reportId={REPORT} />);
    passScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Continue with symptoms only" }));
    await waitFor(() => expect(ask).toHaveBeenLastCalledWith({ data: expect.objectContaining({ focus_report_id: null }) }));
  });

  it("shows the combined report: values from the report with what they mean alongside the symptoms", async () => {
    ask.mockResolvedValueOnce(result(focus));
    render(<SymptomChecker reportId={REPORT} />);
    passScreen();
    const glance = (await screen.findByRole("heading", { name: "Your report at a glance" })).closest("section")!;
    expect(within(glance).getByText("Haemoglobin")).toBeInTheDocument();
    expect(within(glance).getByText(/10.4 g\/dL/)).toBeInTheDocument();
    expect(within(glance).getByText("Below range")).toBeInTheDocument();
    expect(within(glance).getByText("Low haemoglobin fits with your breathlessness on stairs.")).toBeInTheDocument();
    // The top causes are shown on the result, with the evidence in words; Insights is linked for the wider view.
    const causes = screen.getByRole("heading", { name: "What might be going on" }).closest("section")!;
    expect(within(causes).getByText("Iron deficiency")).toBeInTheDocument();
    expect(within(causes).getByText("Moderate evidence")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What to do next" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Share with my doctor/ })).toHaveAttribute("href", "/share");
    expect(screen.getByRole("link", { name: /See causes across all your reports/ })).toHaveAttribute("href", "/insights");
    expect(screen.queryByText(/isn't saved yet/)).toBeNull();
  });
});

describe("Coming back to the page", () => {
  it("offers to continue an unfinished check instead of jumping back in", async () => {
    ask.mockResolvedValueOnce(question("Do you get breathless on stairs?")).mockResolvedValueOnce(question("Since when?"));
    const first = render(<SymptomChecker />);
    fireEvent.change(screen.getByLabelText("What's bothering you most?"), { target: { value: "Tired" } });
    fireEvent.click(screen.getByRole("button", { name: "Start with this" }));
    fireEvent.click(await screen.findByRole("button", { name: "Yes" }));
    await screen.findByRole("heading", { name: "Since when?" });
    first.unmount();
    render(<SymptomChecker />);
    expect(await screen.findByText("You have a check in progress")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start from my reports" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(await screen.findByRole("heading", { name: "Since when?" })).toBeInTheDocument();
  });

  it("opens on the start screen after a finished check, with New check on the result", async () => {
    ask.mockResolvedValueOnce(result(focus));
    const first = render(<SymptomChecker reportId={REPORT} />);
    await screen.findByRole("heading", { name: "Your report at a glance" });
    fireEvent.click(screen.getByRole("button", { name: /New check/ }));
    first.unmount();
    render(<SymptomChecker />);
    expect(screen.getByRole("button", { name: "Start from my reports" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Your report at a glance" })).toBeNull();
    expect(screen.queryByText("You have a check in progress")).toBeNull();
  });
});

describe("Symptom check without any reports", () => {
  it("hides 'Start from my reports' and lists the tests to consider", async () => {
    ask.mockResolvedValueOnce(result(null));
    render(<SymptomChecker hasReports={false} />);
    expect(screen.queryByRole("button", { name: "Start from my reports" })).toBeNull();
    fireEvent.change(screen.getByLabelText("What's bothering you most?"), { target: { value: "Tired all the time" } });
    fireEvent.click(screen.getByRole("button", { name: "Start with this" }));
    passScreen();
    await screen.findByRole("heading", { name: "Tests to consider" });
    const headings = screen.getAllByRole("heading", { level: 2 }).map(h => h.textContent);
    expect(headings.slice(0, 2)).toEqual(["What might be going on", "What to do next"]);
    expect(screen.queryByRole("link", { name: /See causes across all your reports/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Your report at a glance" })).toBeNull();
  });
});

describe("Questions tied to report values", () => {
  it("shows which value the question is about, from code data", async () => {
    const about = { item: "Haemoglobin", value: "12.4", unit: "g/dL", range: "12.5–15.5", direction: "low", critical: false, history: null };
    ask.mockResolvedValueOnce({ ok: true, step: { kind: "question", text: "Do you get breathless on stairs?", why_asking: "Your haemoglobin is 12.4 g/dL, below range.", answer_type: "yes_no", options: ["Yes", "No"], working_causes: [], about, agenda_index: 0, agenda_total: 3 } })
      .mockResolvedValueOnce(question("Next?"));
    render(<SymptomChecker reportId={REPORT} />);
    passScreen();
    expect(await screen.findByText(/About your Haemoglobin · 12.4 g\/dL, below range/)).toBeInTheDocument();
    expect(screen.getByText("Result 1 of 3 from your reports")).toBeInTheDocument();
    expect(screen.getByText("Your haemoglobin is 12.4 g/dL, below range.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(ask).toHaveBeenLastCalledWith({ data: expect.objectContaining({ answers: [{ question: "Do you get breathless on stairs?", answer: "Yes", about: "Haemoglobin" }] }) }));
  });
});

describe("Answering in your own words", () => {
  it("sends a typed answer instead of a button choice", async () => {
    ask.mockResolvedValueOnce(question("How long have you felt tired?")).mockResolvedValueOnce(question("Next?"));
    render(<SymptomChecker reportId={REPORT} />);
    passScreen();
    await screen.findByRole("heading", { name: "How long have you felt tired?" });
    fireEvent.click(screen.getByRole("button", { name: "Answer in my own words" }));
    const send = screen.getByRole("button", { name: "Send my answer" });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Your answer in your own words"), { target: { value: "  Since my second baby in March  " } });
    fireEvent.click(send);
    await waitFor(() => expect(ask).toHaveBeenLastCalledWith({ data: expect.objectContaining({ answers: [{ question: "How long have you felt tired?", answer: "Since my second baby in March" }] }) }));
  });
});

describe("Safety screen buttons", () => {
  it("opens on demand mid-check; typing a concern disables 'None of these' and enables 'Continue'", async () => {
    ask.mockResolvedValueOnce(question("Do you get breathless on stairs?"));
    render(<SymptomChecker reportId={REPORT} />);
    await screen.findByRole("heading", { name: "Do you get breathless on stairs?" });
    fireEvent.click(screen.getByRole("button", { name: "Feeling very unwell right now?" }));
    const none = screen.getByRole("button", { name: "None of these" });
    expect(none).toBeEnabled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Weakness" } });
    expect(none).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  " } });
    expect(none).toBeEnabled();
    // Nothing urgent: back to the same question, without asking the AI again.
    fireEvent.click(none);
    expect(screen.getByRole("heading", { name: "Do you get breathless on stairs?" })).toBeInTheDocument();
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe("Who to see", () => {
  it("opens a full-screen doctor search for the specialist named", async () => {
    const withSpecialist = result(focus);
    (withSpecialist.step.result as Record<string, unknown>)["specialist_to_consider"] = "A haematologist, or your GP first";
    ask.mockResolvedValueOnce(withSpecialist);
    render(<SymptomChecker reportId={REPORT} />);
    passScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Find a doctor near me" }));
    const dialog = await screen.findByRole("dialog", { name: "Find a doctor" });
    expect(within(dialog).getByRole("heading", { name: "Find a haematologist near you" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Use my location" })).toBeInTheDocument();
  });
});
