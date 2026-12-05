# Delete reports

## What the user gets
- A trash icon on every row of the "Your reports" list on the Reports page (/my-reports), and on every card of the My records page (/records).
- Clicking it opens a confirmation: "Delete this report? This removes the file and its results. This can't be undone." with Cancel / Delete.
- After deleting, the report disappears and the Reports snapshot, Trends charts, table and parameter cards refresh automatically.
- If a deleted report was open inline on Reports, the page returns to the reports list.
- A short error message appears if deleting fails; nothing is removed partially from view.

## What exists today (checked)
- reports and results already allow users to delete their own rows; deleting a report removes its results automatically.
- The private file storage has no delete permission for users, so files would be left behind.

## Technical details
1. Migration: add a storage DELETE policy on storage.objects for bucket `reports`, limited to the user's own folder (`(storage.foldername(name))[1] = auth.uid()::text`).
2. New `src/lib/delete-report.ts`: `deleteReport({ id, file_path })` — delete the report row (RLS-scoped), then remove the file from storage (file removal failure is logged, not shown, since the record is already gone).
3. New `src/components/delete-report-button.tsx`: icon button (Trash2, aria-label "Delete {title}") + existing AlertDialog confirmation; uses a mutation that on success invalidates query keys `reports`, `records`, `trend-points`, `report-display-history`, and removes `report`/`results`/`record` for that id.
4. reports-overview.tsx: add the button beside "Open" in each row; if the deleted id is selected, call onSelect(undefined).
5. records.tsx: add the button on each card, outside the Link (card layout changed so the click doesn't navigate).
6. Report queries need `file_path` in the list selects (reports-query, records query).
7. AGENTS.md rule: deletion goes through delete-report.ts and invalidates all report/trend queries.
