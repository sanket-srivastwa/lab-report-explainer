import { describe, expect, it } from "vitest";
import { TREND_LABEL, parseTrend, summaryToText } from "@/lib/records";

describe("trend labels", () => {
  it("maps each trend value to the agreed label", () => {
    expect(TREND_LABEL[parseTrend({ direction: "closer_to_range" }).kind]).toBe("↓ Closer to range");
    expect(TREND_LABEL[parseTrend({ direction: "further_from_range" }).kind]).toBe("↑ Further from range");
    expect(TREND_LABEL[parseTrend("about_the_same").kind]).toBe("→ About the same");
    expect(TREND_LABEL[parseTrend({ direction: "in_range_both_times" }).kind]).toBe("→ About the same");
    expect(TREND_LABEL[parseTrend({ direction: "not_comparable" }).kind]).toBe("No earlier data");
    expect(TREND_LABEL[parseTrend(null).kind]).toBe("No earlier data");
  });
  it("never uses better or worse", () => {
    for (const l of Object.values(TREND_LABEL)) expect(l.toLowerCase()).not.toMatch(/better|worse/);
  });
  it("reads previous value and date", () => {
    expect(parseTrend({ direction: "closer_to_range", previous_value: 6.1, previous_date: "2026-01-02" }))
      .toEqual({ kind: "closer", previousValue: "6.1", previousDate: "2026-01-02" });
  });
});

describe("summary", () => {
  it("reads text and points", () => {
    expect(summaryToText({ text: "Mostly steady.", points: ["LDL closer to range"] }))
      .toEqual({ paragraphs: ["Mostly steady."], points: ["LDL closer to range"] });
  });
});
