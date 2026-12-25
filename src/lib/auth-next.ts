/** Where signing in lands anyway (doctor accounts are sent on to /doctor), so these never need to be in the address. */
const DEFAULT_PAGES = ["/", "/my-reports", "/doctor"];

/** The ?next= for the sign-in page: only paths on this site, and only when it isn't the default page. */
export function nextSearch(next: unknown): { next?: string } {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !DEFAULT_PAGES.includes(next) ? { next } : {};
}
