import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { ask } = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => ask }));
vi.mock("@/lib/symptom-checker.functions", () => ({ nextQuestion: vi.fn() }));
vi.mock("@/lib/symptom-requests.functions", () => ({ answerSymptomRequest: vi.fn() }));
vi.mock("@/lib/doctors.functions", () => ({ findDoctors: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="#">{children}</a> }));
import { SymptomChecker } from "@/components/symptom-checker";

const question = (text: string) => ({ ok: true, step: { kind: "question", text, why_asking: "It helps tell causes apart.", answer_type: "yes_no", options: ["Yes", "No", "Sometimes", "Not sure"], working_causes: [{ title: "Iron deficiency", strength: "moderate", change: "new" }] } });

afterEach(() => { cleanup(); sessionStorage.clear(); });
beforeEach(() => { ask.mockReset(); });

describe("Symptom check page", () => {
  it("stops with urgent advice when a warning sign is ticked, without asking the AI again", async () => {
    ask.mockResolvedValueOnce(question("Do you get tired climbing stairs?"));
    render(<SymptomChecker />);
    fireEvent.click(screen.getByRole("button", { name: "Start from my reports" }));
    await screen.findByRole("heading", { name: "Do you get tired climbing stairs?" });
    fireEvent.click(screen.getByRole("button", { name: "Feeling very unwell right now?" }));
    fireEvent.click(screen.getByLabelText("Chest pain, pressure or tightness"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please get medical help now");
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("plays the questions full-screen like About you, and can be closed and reopened", async () => {
    ask.mockResolvedValueOnce(question("Do you get tired climbing stairs?"));
    render(<SymptomChecker />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start from my reports" }));
    const dialog = await screen.findByRole("dialog", { name: "Symptom check" });
    expect(await within(dialog).findByRole("heading", { name: "Do you get tired climbing stairs?" })).toBeInTheDocument();
    expect(within(dialog).getByText("It helps tell causes apart.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close (your answers are kept)" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Back to full screen" }));
    expect(await screen.findByRole("dialog", { name: "Symptom check" })).toBeInTheDocument();
  });

  it("shows crisis helplines when self-harm is ticked", async () => {
    ask.mockResolvedValueOnce(question("Do you get tired climbing stairs?"));
    render(<SymptomChecker />);
    fireEvent.click(screen.getByRole("button", { name: "Start from my reports" }));
    await screen.findByRole("heading", { name: "Do you get tired climbing stairs?" });
    fireEvent.click(screen.getByRole("button", { name: "Feeling very unwell right now?" }));
    fireEvent.click(screen.getByLabelText("Thoughts of harming yourself"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { name: "You don't have to face this alone" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Tele-MANAS 14416/ })).toHaveAttribute("href", "tel:14416");
  });

  it("stops when a 'yes' answer is a red flag", async () => {
    ask.mockResolvedValueOnce(question("Have you fainted or nearly fainted recently?"));
    render(<SymptomChecker />);
    fireEvent.click(screen.getByRole("button", { name: "Start from my reports" }));
    await screen.findByRole("heading", { name: "Have you fainted or nearly fainted recently?" });
    ask.mockResolvedValueOnce({ ok: true, step: { kind: "urgent", signs: ["faint"] } });
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Please get medical help now");
  });

  it("stops before the screen when the complaint itself is an emergency", () => {
    render(<SymptomChecker />);
    fireEvent.change(screen.getByLabelText("What's bothering you most?"), { target: { value: "I vomited blood this morning" } });
    fireEvent.click(screen.getByRole("button", { name: "Start with this" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Vomiting blood");
  });

  it("adds anything typed on the warning-sign screen to the next question's request", async () => {
    ask.mockResolvedValueOnce(question("Do you get tired climbing stairs?")).mockResolvedValueOnce(question("Next?"));
    render(<SymptomChecker />);
    fireEvent.click(screen.getByRole("button", { name: "Start from my reports" }));
    await screen.findByRole("heading", { name: "Do you get tired climbing stairs?" });
    fireEvent.click(screen.getByRole("button", { name: "Feeling very unwell right now?" }));
    fireEvent.change(screen.getByLabelText(/Anything else bothering you/), { target: { value: "Hair fall for 3 months" } });
    expect(screen.getByRole("button", { name: "None of these" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(ask).toHaveBeenLastCalledWith({ data: expect.objectContaining({ complaint: "Hair fall for 3 months" }) }));
  });

  it("asks one question at a time, sends earlier answers, and goes back without a new request", async () => {
    ask.mockResolvedValueOnce(question("Do you get tired climbing stairs?")).mockResolvedValueOnce(question("Have your periods been heavier than usual?"));
    render(<SymptomChecker fromReports />);
    fireEvent.click(screen.getByRole("button", { name: "Start from my reports" }));
    expect(await screen.findByRole("heading", { name: "Do you get tired climbing stairs?" })).toBeInTheDocument();
    expect(ask).toHaveBeenLastCalledWith({ data: { complaint: null, emergency: [], answers: [], focus_report_id: null } });

    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(await screen.findByRole("heading", { name: "Have your periods been heavier than usual?" })).toBeInTheDocument();
    expect(ask).toHaveBeenLastCalledWith({ data: { complaint: null, emergency: [], answers: [{ question: "Do you get tired climbing stairs?", answer: "Yes" }], focus_report_id: null } });
    expect(screen.getAllByText("Iron deficiency").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Do you get tired climbing stairs?" })).toBeInTheDocument());
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
