import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({ meta: [
    { title: "CareThread · Your family's health records" },
    { name: "description", content: "Read your lab results and compare them with reference ranges and earlier reports." },
    { property: "og:title", content: "CareThread · Your family's health records" },
    { property: "og:description", content: "Read your lab results and compare them with reference ranges and earlier reports." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  beforeLoad: () => {
    throw redirect({ to: "/my-reports" });
  },
});
