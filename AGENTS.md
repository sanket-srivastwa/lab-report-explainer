<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Data access uses the browser Supabase client directly; RLS on reports/results/storage enforces per-user access. Why: no server-side privileges needed yet.
- Signed-in pages live under src/routes/_authenticated/ (ssr: false gate); / and sign-in go to /my-reports; the header shows My reports, Trends, Insights and Symptom check tabs (src/lib/nav.ts), with the reports snapshot at /my-reports and /reports redirecting there; the account menu's My reports item opens the same page. Why: session is in browser storage.
- The disclaimer footer renders once in __root.tsx so every page shows it (no top banner).
- Report processing (processReport + report-pipeline[.server].ts): unpdf text first (pdf-lib single-page PDFs only for pages without text), drop pages without unit/range patterns, >3 pages → per-page parallel requests (max 4, one retry, failed page → needs-review placeholder row), compact fast-model extraction, results saved before explanations. Explanations come in batches of 6 plus explainResult on expand; what_it_measures is reused from server-only test_knowledge. Progress, file_hash and timings live in reports.summary. Why: results show sooner; the schema stays the same.
- src/start.ts registers attachSupabaseAuth so requireSupabaseAuth server functions receive the user's bearer token.
- Trend and summary JSON are read only through src/lib/records.ts (parseTrend, summaryToText), which tolerates several shapes. Why: persisted records may have different JSON shapes.
- Result status visuals come from src/components/status-badge.tsx (colour + icon + text label together). Why: colour must never be the only signal.
- Results show as cards below md and as a table from md up in Report Details. Why: tables are unreadable on phones.
- Report Details display grouping, shortlist, and history formatting live in report-presentation.ts; they never change persisted statuses or comparisons. Why: presentation can evolve independently of extraction.
- Trends uses trends-presentation.ts for display grouping and chart domains; persisted statuses/trends remain authoritative and mixed units are never connected. Why: chart presentation must not alter analysis or imply invalid comparisons.
- Reports and Trends share TrendsStatusGrid and trends-query; standalone and inline details share ReportDetails and report-queries. Why: both views must preserve identical data reads, filtering, explanations and retry behavior.
- The Reports tab is a snapshot (headline, status bar, since-last-time chips, top-3 closer look, report list); the full status grid lives only on Trends. Why: keep Reports concise.
- Trends has exclusive chart, status-grid and parameter-card views; trends-line-presentation.ts computes display-only baseline changes and unit-aware domains for trends-line-chart.tsx. Why: chart transformations never alter persisted analysis, and shared filters apply to every view.
- test_aliases is server-only reference data: read via supabaseAdmin inside processReport; no user RLS policy. Why: avoids exposing the table to any signed-up account.
- AccountMenu uses the existing Radix dropdown for keyboard/click access and delayed mouse dismissal; Profile saves display_name and the health profile through Supabase Auth metadata. Why: reuse accessible controls and avoid new account tables.
- Reports lists all upload types, opening non-lab records in their existing private preview; the account menu "My reports" opens the /records list (search, type, sort). Why: users want a searchable list of every upload.
- Report deletion goes through src/lib/delete-report.ts (row then storage file) and DeleteReportButton invalidates every report/trend query key. Why: charts and lists must refresh together.
- Report insights: generateInsights server function (src/lib/insights.functions.ts; edge functions are unavailable here) sends only structured results to the AI and saves reports.insights; all AI text passes sanitizeInsights (src/lib/insights.ts), which drops sentences with banned wording. A finished report marks other reports' insights stale. Why: wording rules must hold even if the model slips.

- Insights pages share InsightsPage and ReportInsights; latest-report and report-specific routes use existing report queries, and only the dedicated page generates insights. Why: report previews must reuse saved content without starting generation.

- AI calls: every model request goes through src/lib/ai.server.ts (generateJson) to Groq or Gemini; report-pipeline.server.ts and insights.server.ts do not call providers directly, and the Lovable AI gateway is no longer used (this overrides the "AI gateway" line in the Lovable-managed block above). Several keys are supported with automatic failover (bad key, quota, outage): keys are read from the server-only ai_api_keys table (via supabaseAdmin, no user RLS policy) and then from GROQ_API_KEYS / GEMINI_API_KEYS env lists. Never commit keys, never log them, never expose them to browser code. Groq cannot read PDF pages without a text layer, so those pages become needs-review rows unless a Gemini key exists. Why: the owner wants free providers they control, keys changeable without redeploying, and every AI response validated with zod before use.

- Health picture (/insights default view, "Across all reports"): longitudinal.ts builds per-test series across every report and finds results outside range in ≥2 reports; clinical-clusters.ts is a curated, code-only map that links related tests (e.g. low Hb → MCV, ferritin, iron, B12, folate) and lists missing or outdated workup tests. generateHealthPicture (health-picture.functions.ts) sends only that structured data to the AI to rank likely causes; sanitizeHealthPicture allows ranking language but drops "you have", "definitely", medicines and doses, and always keeps code-found missing tests. Single-report insights stay at /insights?view=report and /insights/$reportId. Why: the owner wants dots connected across reports, decided in code so the same data gives the same links. Not persisted yet: a health_pictures table must be added through Lovable.
- Non-lab records (prescription, imaging, other): processRecord (process-record.functions.ts → record-pipeline.server.ts) transcribes the PDF into reports.summary.record (kind: prescription/imaging/endoscopy/pathology/discharge_summary/consultation/other, findings, impression, conditions noted, medicines, tests advised), parsed only through parseRecord in src/lib/clinical-records.ts. record_type keeps its four DB-trigger values; the finer kind lives in the JSON. recordEvents turns records into dated events; clinical-clusters.ts links abnormal findings/conditions (by keyword) and medicines (by name) to clusters, and an abnormal finding alone can open a cluster, a medicine alone cannot. Why: connect all record types without a schema change; the AI transcribes and never interprets at this stage.
- Symptom check (/symptoms, "Symptom check" tab; also from the Health picture): stateless interview. The browser sends complaint, emergency-screen picks and answers to nextQuestion (symptom-checker.functions.ts), which reloads the user's reports via loadHealthData (health-data.server.ts, shared with the Health picture). Code owns safety in src/lib/symptom-checker.ts: the emergency screen, redFlagsInText/redFlagsInAnswer checked before every AI call (urgent screen, no AI), fixed answer options, a 12-question cap and the cleanHealthText wording filter. In-progress state lives in sessionStorage only. Why: the AI picks questions and re-ranks causes, but emergencies must never depend on it. Not persisted yet: symptom_sessions/symptom_answers tables must be added through Lovable.
- Guided flow: with no reports at all, ReportsOverview renders GetStarted (upload a report or check symptoms). After every upload, the upload page shows NextStep: "Analyse my report" (report/record page) or "Add my symptoms too" (/symptoms?report=<id>). With a report id, SymptomChecker skips the intro, sends focus_report_id, waits (server returns waiting) while the report is read, and the server's loadFocusReport lists that report's out-of-range values in code; the prompt works through each one, and maxQuestions raises the cap from 12 to 15 when more than 4 are abnormal. The result shows those code-derived values with the AI's value_insights matched by name (insightFor). Without reports, the intro offers only the complaint path and the result leads with tests to get done. Why: the owner wants report → symptoms → combined analysis as the main journey.
- Health profile ("About you"): sex at birth, date of birth, height and weight are required once (the _authenticated beforeLoad redirects to /about-you until profileComplete); pregnancy (women 12–55), conditions, allergies, medicines, smoking, alcohol and family history are optional. Stored in auth user_metadata.health_profile and read only through readProfile (src/lib/patient-profile.ts); the server reads it fresh with loadProfile and the AI gets profilePayload (age, never the birth date). Why: questions and causes depend on sex, age and health. Long-term home: a patient_profiles table through Lovable.
- Symptom questions follow a code-built agenda (buildAgenda in symptom-checker.ts): the focus report's abnormal values, or the results that opened connected clusters. currentTarget picks the value each question must be about (two questions per value); sanitizeStep replaces any unknown AI `about` with that target, so the "About your …" chip always shows code values, and drops period or pregnancy questions for men and young children (one retry first). Why: questions must be tied to the patient's own results.
- Tests to get are grouped into the panels a doctor orders (src/lib/test-panels.ts: CBC, Iron studies, LFT, KFT, Thyroid profile…) by groupIntoPanels, listing the missing parameters as "includes"; scans and procedures from the AI stay separate items. TestPanelList renders them on the Health picture and the symptom result. Finding cards no longer show "Not on file yet". Why: a panel reads like a prescription.
- Health picture layout: summary with jump links, finding cards and likely causes fold (first open), and only the doctor-question list folds in next steps; warning signs stay visible. Folded bodies use "hidden print:block" so printing shows everything.
- AI key health (ai.server.ts) is tracked per key + model: a 404 (model_unavailable) or 401/403 sits the key out for an hour, outages back off 30 s → 5 min, rate limits 1 → 15 min. generateJson re-plans before each attempt so parallel page requests skip a key another request just found broken; the warning log names the key label, model, code and a short reason, never the key. Models per job come from the key row's optional model_extract / model_explain / model_insights columns (added through Lovable; missing columns are tolerated via select("*")), then GEMINI_MODEL_* / GROQ_MODEL_* env, then DEFAULT_MODELS. Why: a broken key must not lead every request, and models must change without a redeploy.
