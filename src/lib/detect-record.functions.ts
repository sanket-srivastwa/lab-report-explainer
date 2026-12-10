import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CONFIDENT, type Detection } from "@/lib/detect-record";
import { RECORD_TYPES } from "@/lib/records";

export type DetectResult = { ok: true; detection: Detection; confident: boolean } | { ok: false; error: string };

/** Reads the user's own just-uploaded file, decides its record type and saves it on the report row. */
export const detectRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ report_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<DetectResult> => {
    const { supabase, userId } = context;
    const { data: report } = await supabase.from("reports").select("id, user_id, file_path, status").eq("id", data.report_id).maybeSingle();
    if (!report || report.user_id !== userId || !report.file_path?.startsWith(`${userId}/`)) return { ok: false, error: "You do not have access to this report." };
    try {
      const { data: file, error } = await supabase.storage.from("reports").download(report.file_path);
      if (error || !file) throw new Error("download failed");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Error("not a PDF");
      const { detectRecordType } = await import("@/lib/detect-record.server");
      const { by, ...detection } = await detectRecordType(bytes);
      const confident = by === "ai" && detection.confidence >= CONFIDENT;
      if (confident) await supabase.from("reports").update({ record_type: detection.type }).eq("id", report.id).eq("status", "uploaded");
      return { ok: true, detection, confident };
    } catch (e) {
      console.error("[detect] failed", e instanceof Error ? e.message : String(e));
      return { ok: false, error: "We couldn't tell what kind of report this is." };
    }
  });

/** Saves a type the user picked themselves (when detection wasn't sure). */
export const setRecordType = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ report_id: z.string().uuid(), type: z.enum(RECORD_TYPES) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const { error } = await context.supabase.from("reports").update({ record_type: data.type }).eq("id", data.report_id).eq("user_id", context.userId).eq("status", "uploaded");
    return { ok: !error };
  });
