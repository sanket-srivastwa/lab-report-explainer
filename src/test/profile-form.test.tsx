import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi, describe, expect, it } from "vitest";
import type { ReactNode } from "react";
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
import { ProfileForm } from "@/components/profile-form";
describe("Profile save", () => {
  it("saves the trimmed display name without changing the email", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<ProfileForm name="" email="profile@example.test" onSave={save} />);
    fireEvent.change(screen.getByLabelText("Display name"), {
      target: { value: "  Sanket Srivastwa  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("Sanket Srivastwa"));
    expect(screen.getByLabelText("Email address")).toHaveValue("profile@example.test");
    expect(screen.getByLabelText("Email address")).toHaveAttribute("readonly");
  });
});
