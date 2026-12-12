import { describe, expect, it } from "vitest";
import { displayName, firstName } from "@/lib/profile";
describe("Profile metadata", () => {
  it("uses the saved display name ahead of older names", () => {
    expect(displayName({ display_name: "Vikram Choudhary", full_name: "Old Name" })).toBe(
      "Vikram Choudhary",
    );
  });
  it("uses only the first name for the greeting", () => {
    expect(firstName({ display_name: "Vikram Choudhary" })).toBe("Vikram");
  });
  it("falls back to there when no name is set", () => {
    expect(firstName({})).toBe("there");
    expect(firstName({ display_name: "" })).toBe("there");
  });
});
