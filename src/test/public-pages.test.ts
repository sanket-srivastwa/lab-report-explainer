import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { FOOTER_LINKS } from "@/components/public-page";
import { CONTACT_EMAIL, mailto } from "@/lib/site-info";

describe("Public pages", () => {
  it("every footer link is a real route", () => {
    // The generated route tree lists every page by its full path.
    const tree = readFileSync("src/routeTree.gen.ts", "utf8");
    for (const { to } of FOOTER_LINKS) expect(tree, to).toContain(`fullPath: '${to}'`);
  });
  it("builds email links with an encoded subject", () => {
    expect(mailto("AI Lab Report Explainer: question")).toBe(`mailto:${CONTACT_EMAIL}?subject=AI%20Lab%20Report%20Explainer%3A%20question`);
  });
});
