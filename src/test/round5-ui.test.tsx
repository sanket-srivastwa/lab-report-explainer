import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> }));
import { HealthProfileForm } from "@/components/about-you-form";
import { TestPanelList } from "@/components/test-panel-list";

afterEach(cleanup);

describe("About you form", () => {
  it("asks for the required basics before saving", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<HealthProfileForm initial={null} onSave={save} />);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Choose an option.")).toBeInTheDocument();
    expect(screen.getByText("Enter your height.")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });
  it("saves a complete profile and asks about pregnancy only for women of child-bearing age", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<HealthProfileForm initial={null} onSave={save} />);
    fireEvent.click(screen.getByLabelText("Female"));
    fireEvent.change(screen.getByLabelText("Date of birth"), { target: { value: "1990-06-15" } });
    expect(screen.getByText("Are you pregnant or breastfeeding?")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Height"), { target: { value: "160" } });
    fireEvent.change(screen.getByLabelText("Weight"), { target: { value: "64" } });
    expect(screen.getByText(/BMI 25/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByLabelText("Diabetes")[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ sex: "female", dob: "1990-06-15", height_cm: 160, weight_kg: 64, conditions: ["Diabetes"] })));
    fireEvent.click(screen.getByLabelText("Male"));
    expect(screen.queryByText("Are you pregnant or breastfeeding?")).toBeNull();
  });
});

describe("Tests to get", () => {
  it("shows the panel and expands to what it includes", () => {
    render(<TestPanelList tests={[{ name: "Complete Blood Count (CBC)", kind: "lab", reason: "Shows red cell size.", includes: ["MCV (red cell size)", "RDW"] }]} />);
    const toggle = screen.getByRole("button", { name: /Includes 2 tests/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("RDW").closest("ul")).toHaveClass("hidden");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("RDW").closest("ul")).not.toHaveClass("hidden");
  });
});
