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
- Signed-in pages live under src/routes/_authenticated/ (ssr: false gate); / redirects to /reports. Why: session is in browser storage.
- The disclaimer banner renders once in __root.tsx so every page shows it.
- Report processing goes through the processReport server function (src/lib/process-report.functions.ts), not a Supabase Edge Function; it reads N8N_WEBHOOK_URL server-side and marks the report 'failed' on any webhook problem. Why: the platform blocks new edge functions on this stack and the URL must stay off the client.
- src/start.ts registers attachSupabaseAuth so requireSupabaseAuth server functions receive the user's bearer token.
- The demo report is inserted from the browser via RLS using src/lib/demo-report.ts. Why: no privileges beyond the user's own rows are needed.
- Trend and summary JSON are read only through src/lib/records.ts (parseTrend, summaryToText), which tolerates several shapes. Why: n8n's output format isn't fixed yet.
- Result status visuals come from src/components/status-badge.tsx (colour + icon + text label together). Why: colour must never be the only signal.
- Results show as cards below md and as a table from md up in Report Details. Why: tables are unreadable on phones.
