# Requested work
- [x] Replace n8n with authenticated direct PDF extraction and reference-range comparison.
- [x] Compare matching tests with earlier dated uploaded reports, with neutral labels.
- [x] Remove demo creation option and code without deleting existing records.
- [x] Verify processing, privacy, and regression tests.

Verification: all 16 tests and direct sample-PDF AI extraction passed. App opens without runtime errors. Signed-in upload/read-back could not be exercised because user-managed Supabase does not support a tool-provided session.
