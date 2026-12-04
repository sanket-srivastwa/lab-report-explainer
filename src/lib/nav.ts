// The tabs shown in the signed-in header. Reports is the report snapshot page;
// Trends is the analysis home.
export const MAIN_NAV = [
  { to: "/my-reports", label: "Reports" },
  { to: "/trends", label: "Trends" },
] as const;
