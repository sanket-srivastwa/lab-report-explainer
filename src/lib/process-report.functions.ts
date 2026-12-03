import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ProcessReportResult = { ok: true; message: string } | { ok: false; status: number; error: string };

/** Hands a report to the n8n workflow. The webhook URL never leaves the server. */
export const processReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ report_id: z.string().uuid(), file_path: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }): Promise<ProcessReportResult> => {
    const { supabase, userId } = context;
    const { data: report } = await supabase
      .from("reports")
      .select("id, user_id, file_path")
      .eq("id", data.report_id)
      .maybeSingle();
    if (!report || report.user_id !== userId || report.file_path !== data.file_path) {
      return { ok: false, status: 403, error: "You do not have access to this report." };
    }

    const setStatus = (status: string) => supabase.from("reports").update({ status }).eq("id", report.id);

    const webhook = process.env["N8N_WEBHOOK_URL"];
    if (!webhook) {
      await setStatus("failed");
      return { ok: false, status: 500, error: "Report processing isn't set up yet. Please try again later." };
    }

    await setStatus("processing");
    try {
      const res = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report_id: report.id, file_path: data.file_path }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        console.error(`n8n webhook failed [${res.status}]: ${await res.text()}`);
        await setStatus("failed");
        return { ok: false, status: 502, error: "The processing service returned an error." };
      }
    } catch (e) {
      console.error("n8n webhook request failed", e);
      await setStatus("failed");
      return { ok: false, status: 502, error: "Could not reach the processing service." };
    }
    return { ok: true, message: "Report sent for processing." };
  });
