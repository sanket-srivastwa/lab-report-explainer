import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { remove } = vi.hoisted(() => ({ remove: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => remove, createServerFn: () => ({ middleware: () => ({ inputValidator: () => ({ handler: () => vi.fn() }) }) }) }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
import { DeleteAccount } from "@/components/delete-account";
import { ThemeSwitch } from "@/components/theme-switch";
import { deleteAccountData } from "@/lib/account.server";

const memoryStorage = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 }; };
beforeEach(() => { remove.mockReset(); vi.stubGlobal("localStorage", memoryStorage()); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.documentElement.classList.remove("dark"); });

function fakeAdmin(opts: { failAt?: string } = {}) {
  const calls: string[] = [];
  const admin = {
    storage: { from: () => ({
      list: async (folder: string) => { calls.push(`list ${folder}`); return { data: [{ id: "1", name: "a.pdf" }, { id: null, name: "sub" }], error: null }; },
      remove: async (paths: string[]) => { calls.push(`remove ${paths.join(",")}`); return { error: opts.failAt === "remove" ? { message: "x" } : null }; },
    }) },
    from: () => ({
      select: () => ({ eq: async (_c: string, v: string) => { calls.push(`select ${v}`); return { data: [{ file_path: "u1/b.pdf" }, { file_path: "someone-else/c.pdf" }], error: null }; } }),
      delete: () => ({ eq: async (_c: string, v: string) => { calls.push(`delete reports ${v}`); return { error: null }; } }),
    }),
    auth: { admin: { deleteUser: async (id: string) => { calls.push(`delete user ${id}`); return { error: null }; } } },
  };
  return { admin: admin as never, calls };
}

describe("deleteAccountData", () => {
  it("removes the user's files, then reports, then the login", async () => {
    const { admin, calls } = fakeAdmin();
    expect(await deleteAccountData(admin, "u1")).toEqual({ ok: true });
    expect(calls).toEqual(["list u1", "select u1", "remove u1/a.pdf,u1/b.pdf", "delete reports u1", "delete user u1"]);
  });
  it("stops before deleting the login if files can't be removed", async () => {
    const { admin, calls } = fakeAdmin({ failAt: "remove" });
    expect(await deleteAccountData(admin, "u1")).toEqual({ ok: false, step: "delete files" });
    expect(calls.some(c => c.startsWith("delete user"))).toBe(false);
  });
});

describe("Delete account", () => {
  it("needs DELETE typed, then deletes and signs out", async () => {
    remove.mockResolvedValue({ ok: true });
    const onDeleted = vi.fn().mockResolvedValue(undefined);
    render(<DeleteAccount email="me@example.com" onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    const go = await screen.findByRole("button", { name: "Delete permanently" });
    expect(go).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "delete" } });
    expect(go).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
    fireEvent.click(go);
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(remove).toHaveBeenCalledWith({ data: { confirm: "DELETE" } });
  });
  it("shows the error and keeps the account when deleting fails", async () => {
    remove.mockResolvedValue({ ok: false, error: "We couldn't delete your account." });
    const onDeleted = vi.fn();
    render(<DeleteAccount email="me@example.com" onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    fireEvent.change(await screen.findByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete permanently" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't delete your account.");
    expect(onDeleted).not.toHaveBeenCalled();
  });
});

describe("Theme switch", () => {
  it("switches theme in one click", () => {
    render(<ThemeSwitch />);
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement).toHaveClass("dark");
    expect(screen.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(document.documentElement).not.toHaveClass("dark");
  });
});
