import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({ meta: [
    { title: "AI Lab Report Explainer · Your private reports" },
    { name: "description", content: "Read your lab results and compare them with reference ranges and earlier reports." },
    { property: "og:title", content: "AI Lab Report Explainer · Your private reports" },
    { property: "og:description", content: "Read your lab results and compare them with reference ranges and earlier reports." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  beforeLoad: () => {
    throw redirect({ to: "/my-reports" });
  },
});
