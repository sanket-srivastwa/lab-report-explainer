import { describe, expect, it } from "vitest";
import { countByStatus, normalizeStatus } from "@/lib/result-status";

describe("result status", () => {
  it("counts each status", () => {
    expect(countByStatus([{ status: "green" }, { status: "red" }, { status: "red" }, { status: null }])).toEqual({
      green: 1, yellow: 0, red: 2, needs_review: 1,
    });
  });
  it("treats unknown status as needs_review", () => {
    expect(normalizeStatus("weird")).toBe("needs_review");
  });
});
