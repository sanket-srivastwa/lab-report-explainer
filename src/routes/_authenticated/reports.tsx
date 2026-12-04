import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/reports")({
  validateSearch: (search: Record<string, unknown>): { report?: string; filter?: string } => ({
    ...(typeof search["report"] === "string" && search["report"] ? { report: search["report"] } : {}),
    ...(typeof search["filter"] === "string" && search["filter"] ? { filter: search["filter"] } : {}),
  }),
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/my-reports", search, replace: true });
  },
});
