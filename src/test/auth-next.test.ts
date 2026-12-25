import { describe, expect, it } from "vitest";
import { nextSearch } from "@/lib/auth-next";

describe("Sign-in return address", () => {
  it("is left out for the default pages", () => {
    for (const p of ["/", "/my-reports", "/doctor"]) expect(nextSearch(p)).toEqual({});
  });
  it("is kept for a specific page, such as a clinic QR code", () => {
    expect(nextSearch("/share?code=K7M2QX")).toEqual({ next: "/share?code=K7M2QX" });
    expect(nextSearch("/my-reports?report=1")).toEqual({ next: "/my-reports?report=1" });
  });
  it("never points off this site", () => {
    for (const p of ["//evil.example", "https://evil.example", undefined, 3]) expect(nextSearch(p)).toEqual({});
  });
});
