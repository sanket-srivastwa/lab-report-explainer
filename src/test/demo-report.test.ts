import { describe, expect, it } from "vitest";
import { DEMO_RESULTS } from "@/lib/demo-report";
import { countByStatus } from "@/lib/result-status";

describe("demo report", () => {
  it("has 8 tests with greens, yellows, exactly one red and one needs_review", () => {
    expect(DEMO_RESULTS).toHaveLength(8);
    const c = countByStatus(DEMO_RESULTS);
    expect(c.red).toBe(1);
    expect(c.needs_review).toBe(1);
    expect(c.green).toBeGreaterThan(0);
    expect(c.yellow).toBeGreaterThan(0);
  });
  it("every row has all explanation fields", () => {
    for (const r of DEMO_RESULTS) {
      expect(Object.keys(r.explanation ?? {}).sort()).toEqual(["lifestyle_tips", "meaning", "possible_factors", "talk_to_doctor", "what_it_measures"]);
    }
  });
});
