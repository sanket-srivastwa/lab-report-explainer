# Requested work
- [x] Keep only the top disclaimer and replace header account details with an accessible menu.
- [x] Add editable Profile, redirect Records and keep all uploads accessible from Reports.
- [x] Verify menu interactions, profile save behavior and navigation without changing report analysis.
- [x] Rework Trends into exclusive Charts, Table and Parameter Trends views with shared filters.
- [x] Verify line-chart unit modes, baseline exclusions, markers, legend and view switching.
- [x] Rebuild My reports as a shared trend overview with selectable inline report details.
- [x] Verify default overview, latest-report cards, panel collapse, report selection and single-report state.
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

Reports overview verification: 35 tests pass. Isolated desktop/phone walkthrough confirms newest-first dropdown, default overview, collapsed panels with latest out-of-range tests visible, opening real shared inline details and explanations, returning to overview, and single-report auto-selection. Trends regression walkthrough also passes; no page overflow or console errors. Signed-in report reads remain unverified because user-managed Supabase cannot supply a preview session. Data reads are reused; analysis, tables and policies are unchanged.

Three-view Trends verification: 31 targeted tests pass and preview build OK. Desktop/phone sample-report checks confirm exclusive views, shared filters, card selection, legend hide/show, tooltip status labels, outside-range rings, actual/percentage modes, labelled single-parameter reference band and no horizontal overflow or runtime errors. Real signed-in Trends remains unverified because user-managed Supabase cannot supply a preview session; data reads, extraction, comparisons and policies are unchanged.

Account/Profile verification: sample-account desktop/touch checks confirm hover bridge and delay, Enter/Space/Escape, outside dismissal, navigation closure, mobile menu bounds, profile save/read-back callback and all four upload types in Reports with non-lab preview links. Auth metadata saving and real sign-out remain unverified against a live account because user-managed Supabase cannot supply a session. No analysis, schema or policy changes.
- [x] Restore the Reports tab in the main navigation while keeping the disclaimer in the footer.

- [x] Move Insights to dedicated latest/report pages with exclusive sections and update navigation/report links.
- [x] Verify selection, saved-content reuse, and routes without changing generation.

Insights verification: 76 tests passed and preview build OK. Desktop/phone signed-out checks confirm both Insights URLs preserve sign-in protection with no runtime errors. Real signed-in Insights and mobile content layout remain unverified because the connected user-managed Supabase cannot provide a testing session. Generation, wording, database, and analysis files are unchanged.
