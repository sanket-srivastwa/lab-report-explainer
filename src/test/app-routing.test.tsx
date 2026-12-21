import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";
import { MAIN_NAV } from "@/lib/nav";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("matches report-specific insights separately from the latest-report page", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/insights/report-123").at(-1)?.routeId).toBe("/_authenticated/insights_/$reportId");
    expect(router.matchRoutes("/insights").at(-1)?.routeId).toBe("/_authenticated/insights");
  });

  it("keeps a page for every main navigation tab", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    expect(MAIN_NAV.map((entry) => entry.label)).toEqual(["My reports", "Trends", "Insights", "Symptom check", "Share with doctor"]);
    for (const { to } of MAIN_NAV) {
      expect(router.matchRoutes(to).at(-1)?.routeId).not.toBe(rootRouteId);
    }
  });
});
