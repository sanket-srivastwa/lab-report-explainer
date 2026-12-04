# Restore the My records page for the account menu

## What changes
- "My reports" in the account menu opens a restored records page (as in your screenshot): title "My records", subtitle "Everything you've uploaded, in one place.", a "Search by title or lab" box, an "All types" dropdown, a "Newest first / Oldest first" dropdown, and one card per upload showing title, type, report date and status.
- Clicking a lab report opens its Report Details; other uploads open their existing private preview.
- The "Reports" tab in the top menu stays exactly as it is now (snapshot page).
- The footer disclaimer stays at the bottom; no yellow banner, no header email/Sign out (current header kept).
- No data, analysis or database changes.

## Technical details
- Bring back the page from commit 447fb8a (`src/routes/_authenticated/records.tsx`): query on `reports`, URL search state `q`, `type`, `sort`, client-side filtering. Replace the current redirect in that file.
- Account menu "My reports" link: `/my-reports` → `/records`.
- Card links: lab reports → `/reports/$reportId`, others → `/records/$recordId`; back links on those pages unchanged.
- Update AGENTS.md rule that says /records redirects; update routing test if it asserts the redirect.
- Verify in the browser that the menu item lands on the records page with search, type filter and sort working.
