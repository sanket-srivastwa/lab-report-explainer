# CareThread

Your family's health records in one place. Upload a lab report PDF and get every test explained in plain language, colour-coded against the lab's own reference range, compared with your earlier reports, and summarised as possible explanations to discuss with your doctor. Keep reports for up to six family members and share them with your doctor. Doctors get their own portal to see shared records, trends and symptom answers.

**Live app:** https://lab-report-explainer.lovable.app

> **Educational support, not medical diagnosis or treatment.** The app does not diagnose diseases, confirm causes, or recommend medicines. Always discuss results with a doctor. Use synthetic or anonymised reports when testing.

## The problem

Lab reports are full of technical terms, numbers, and reference ranges that patients find hard to read. People also struggle to see how their results are changing over time and what to ask their doctor next.

## What it does

- **Upload and store records.** Lab reports are analysed. Prescriptions, imaging and other files are stored and can be opened later, but are not analysed.
- **Extract every result.** Test name, value, unit and the lab's printed reference range are read from the PDF.
- **Colour-coded status.** Each result is green, yellow, red or grey, always shown with an icon and a text label.
- **Plain-language explanations.** What the test measures, what the value means, common factors, general lifestyle ideas and when to talk to a doctor.
- **Comparison with earlier reports.** The same test is compared across reports and described as closer to range, further from range, about the same distance, or not comparable.
- **Trends.** An all-parameters line chart, a status table and per-parameter charts, with panel and status filters.
- **Insights.** A dedicated page with possible explanations to discuss with a doctor, tests to ask about, questions for the doctor and "see a doctor sooner if" guidance.
- **Accounts.** Email sign-in, an account menu, and an editable profile. Each user sees only their own data.

## How a report is processed

```mermaid
flowchart TD
  A[Upload PDF] --> B[Store file in Supabase Storage]
  B --> C[Read PDF text and extract rows with AI]
  C --> D[Classify each result in code]
  D --> E[Compare with earlier reports in code]
  E --> F[Save results]
  F --> G[My reports and Trends pages]
  F --> H[AI explanations, in batches and on demand]
  F --> I[Insights page, generated on demand and saved]
```

AI reads the report and writes the explanations. **Code decides the colours and the comparisons**, so the same input always gives the same status.

### How status is decided

| Status | Rule |
|---|---|
| Needs review (grey) | Confidence is below 0.85, there is no numeric value, the range is missing or the range is invalid |
| Red | The lab itself marked the result as critical |
| Green | The value is within the printed reference range |
| Yellow | The value is outside the printed reference range |

### How comparisons work

A result is compared with the most recent earlier-dated report that has the **same test and the same unit**, measured against the current report's range. If the unit differs, there is no earlier data, or the row needs review, it is marked "not comparable" rather than guessed.

## Safety and privacy

- AI output uses neutral wording and never states a diagnosis, medicine, or dose.
- Insights are built only from structured lab values, statuses and trends, not from free-text guesses.
- Data access is protected by Supabase Row Level Security, so users can only read their own reports, results and files.
- Files are stored in a private bucket. Uploads are limited to PDFs of up to 10 MB and 25 pages, and duplicate uploads are detected by file hash.
- Never commit secrets. Server-side AI keys are managed as secrets and are not part of this repository.

## Tech stack

- **App:** TanStack Start (React, TanStack Router and Query), TypeScript, Vite, Tailwind CSS, Recharts
- **Backend:** Supabase (Auth, Postgres, Storage, Row Level Security)
- **AI:** Groq or Google Gemini, called directly from the server through `src/lib/ai.server.ts` (no Lovable AI gateway). The provider and model names are chosen with environment variables, see "AI provider setup" below
- **PDF handling:** `unpdf` for text and `pdf-lib` for single pages
- **Testing:** Vitest and Testing Library
- **Built and hosted with:** [Lovable](https://lovable.dev)

## Project structure

```
src/
  routes/                 Pages (auth and signed-in pages under _authenticated/)
  components/             UI: reports overview, report details, trends, insights, account menu
  lib/                    Analysis, status rules, presentation helpers and server functions
  integrations/supabase/  Supabase clients and generated types
  test/                   Unit and routing tests
supabase/migrations/      Database migrations (managed by Lovable)
```

Main pages: `/my-reports`, `/trends`, `/insights`, `/profile`, `/upload`, and `/auth`.

## Database

Tables: `reports`, `results`, `test_aliases`, `test_knowledge`, `critical_thresholds`. Row-level security is enabled on user data, and files are stored per user. Schema changes should be made through Lovable, not by editing migrations by hand.

## Run it locally

You need Node.js and either [Bun](https://bun.sh) or npm.

```sh
git clone https://github.com/sanket-srivastwa/Lab-Report-Explainer.git
cd Lab-Report-Explainer
bun install            # or: npm install --legacy-peer-deps
bun run dev            # or: npm run dev
```

Other commands: `npm test` (run the tests), `npm run build` (production build), `npm run lint`.

The app reads its Supabase connection from `.env` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID`). These are public client values. To run the AI features, add AI keys as described under "AI provider setup" and never commit them.

## AI provider setup

All AI calls go through `src/lib/ai.server.ts`. You can configure **several keys** for Groq and Gemini. For each request the app tries them in order and, if a key is rejected, out of quota, rate limited, or the provider is down, it switches to the next key or provider automatically. A failing key is skipped for a while (an hour if rejected, 1 to 15 minutes if rate limited, 30 seconds for outages), and healthy keys are used in rotation to spread free-tier quota.

**Never commit API keys to this repository** (public or private). Git history keeps them forever, and providers' scanners revoke leaked keys. Keys come from these places, in this order:

1. **The `ai_api_keys` database table (recommended).** Add, disable or reorder keys any time in the database's table editor, with no redeploy and nothing in the code. The table is readable only by the server (service role); no user can read it.
2. **Server environment variables:** `GROQ_API_KEYS` / `GEMINI_API_KEYS` (comma or newline separated lists), or the single `GROQ_API_KEY` / `GEMINI_API_KEY`.

Columns of `ai_api_keys`: `provider` (`groq` or `gemini`), `label` (any name you like), `api_key`, `priority` (lower runs first), `enabled`. Keys are cached for 60 seconds.

Optional environment variables: `AI_PROVIDER` (`groq` or `gemini`, moves that provider's keys first) and `GROQ_MODEL_EXTRACT` / `GROQ_MODEL_EXPLAIN` / `GROQ_MODEL_INSIGHTS` and the `GEMINI_MODEL_*` equivalents. Defaults are in `ai.server.ts`; check the provider console, because model names and free limits change. See `.env.example`.

Choosing providers:

- **Groq** is text-only. Pages with no text layer (scans) are marked "needs review" unless at least one Gemini key is configured. Groq's terms say customer inputs and outputs are not used for training.
- **Gemini** reads scanned PDF pages. On the **free tier** Google may use submitted content to improve its products, and human reviewers may read it. Use only synthetic or anonymised reports with free-tier Gemini keys; real patient data needs the paid tier or another arrangement. Note that a request falls over to Gemini when Groq keys fail, so a mix of both means report text may reach Gemini.
- Free tiers are rate limited. When every key is out of quota the app shows "try again in a few minutes" and the PDF stays saved.

## Working with Lovable and GitHub

This repository is synced two-way with the Lovable project: changes made in Lovable are committed here, and commits pushed to `main` sync back into Lovable. Avoid force-pushing or rewriting published history. See `AGENTS.md` for the project rules.

## Current limitations

- Only lab reports are analysed. Prescriptions, imaging and other files are stored and viewable only.
- Red status appears only when the lab marks a result as critical.
- Extraction depends on the PDF's text, and uncertain rows are marked for review instead of guessed.
- Insights are possible explanations based on lab values alone. They do not use symptoms, history, or an examination.
- Clinician review of the explanations is still pending.

## Roadmap

- Family profiles with an admin and per-member privacy
- A doctor-ready summary that can be shared or printed
- Analysis of more record types and a guided symptom intake
- Reminders for follow-up tests and health goals
- A mobile app
