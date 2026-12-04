import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/records")({
  head: () => ({
    meta: [
      { title: "Records moved · AI Lab Report Explainer" },
      { name: "description", content: "All uploaded records are now available on My reports." },
      { property: "og:title", content: "Records moved · AI Lab Report Explainer" },
      {
        property: "og:description",
        content: "All uploaded records are now available on My reports.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/my-reports", replace: true });
  },
});
