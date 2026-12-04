# Requested work
- [x] Rebuild Trends with all-parameter status grid, panel toggle, compact charts and selectable detailed chart/table.
- [x] Verify range placement, date labels, different-unit handling and single-report states without changing analysis or data.
- [x] Redesign Report Details comparison cards and six-item closer-look list.
- [x] Add collapsible result panels, readable ranges, and per-test history sparklines.
- [x] Verify presentation rules and preserve extraction/comparison behavior.
- [x] Replace n8n with authenticated direct PDF extraction and reference-range comparison.
- [x] Compare matching tests with earlier dated uploaded reports, with neutral labels.
- [x] Remove demo creation option and code without deleting existing records.
- [x] Verify processing, privacy, and regression tests.

Verification: all 16 tests and direct sample-PDF AI extraction passed. App opens without runtime errors. Signed-in upload/read-back could not be exercised because user-managed Supabase does not support a tool-provided session.

Redesign verification: all 22 tests pass; isolated desktop/phone checks confirm six-item shortlist, collapsible panels, expanded explanations, and no phone overflow. Real signed-in Report Details remains unverified because the connected Supabase project cannot supply a preview session.

Trends verification: all 30 tests passed and build OK. Isolated desktop/phone checks confirm all-parameter default, grouping toggle, chart-to-dropdown selection, complete reference bands, disconnected mixed-unit points, one-report state, and no page overflow or console errors. Real signed-in Trends remains unverified because user-managed Supabase cannot supply a preview session; database and analysis files are unchanged.
