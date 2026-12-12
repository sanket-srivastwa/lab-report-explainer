import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => <a href={to} {...rest}>{children}</a>,
  useRouterState: () => "/my-reports",
}));
import { AccountMenu } from "@/components/account-menu";

describe("Account menu", () => {
  it("links to About us, Contact us and FAQ as well as the profile and reports", () => {
    const user = { email: "me@example.com", user_metadata: {} } as unknown as User;
    render(<AccountMenu user={user} onLogout={async () => {}} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Account menu" }), { key: "Enter" });
    for (const [name, href] of [["My profile", "/profile"], ["My reports", "/my-reports"], ["About us", "/about"], ["Contact us", "/contact"], ["FAQ", "/faq"]] as const)
      expect(screen.getByRole("menuitem", { name }).getAttribute("href"), name).toBe(href);
  });
});
