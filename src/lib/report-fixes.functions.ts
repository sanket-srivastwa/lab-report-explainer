import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { normalizeRecordType } from "@/lib/records";

/** A report still "processing" after this long was cut off (server restart, closed tab, AI outage). */
export const STALE_MS = 10 * 60_000;
const asObject = (j: Json | null | undefined): Record<string, Json | undefined> => (j && typeof j === "object" && !Array.isArray(j) ? j : {});

export type ResumeResult =
  | { ok: true; state: "busy" | "done" }
  | { ok: true; state: "ready"; kind: "lab" | "record"; file_path: string }
  | { ok: false; error: string };

/**
 * Gets a stuck report going again: a stale "processing" report is put back to "uploaded", its type
 * is worked out again (and the same-person check runs), and the browser is told which reader to
 * start, exactly as after an upload.
 */
export const resumeReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ report_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ResumeResult> => {
    const { supabase, userId } = context;
    const { data: r } = await supabase.from("reports").select("id, user_id, member_id, file_path, status, record_type, created_at, summary, title, lab_name").eq("id", data.report_id).maybeSingle();
    if (!r || r.user_id !== userId || !r.file_path?.startsWith(`${userId}/`)) return { ok: false, error: "You do not have access to this report." };
    if (r.status === "done") return { ok: true, state: "done" };
    if (r.status === "processing") {
      const started = asObject(r.summary)["started_at"];
      const since = Date.parse(typeof started === "string" ? started : r.created_at ?? "");
      if (Number.isFinite(since) && Date.now() - since < STALE_MS) return { ok: true, state: "busy" };
      await supabase.from("reports").update({ status: "uploaded", summary: {} }).eq("id", r.id).eq("status", "processing");
    }
    let type = normalizeRecordType(r.record_type);
    try {
      const { data: file } = await supabase.storage.from("reports").download(r.file_path);
      if (file) {
        const { detectRecordType } = await import("@/lib/detect-record.server");
        const { samePersonGuard } = await import("@/lib/detect-record.functions");
        const { by, patient, ...d } = await detectRecordType(new Uint8Array(await file.arrayBuffer()));
        const guard = await samePersonGuard(supabase, userId, { id: r.id, file_path: r.file_path, member_id: r.member_id }, patient, r.title || r.lab_name || "This report");
        if (guard && "blocked" in guard) return { ok: false, error: "error" in guard.blocked ? guard.blocked.error : "This report looks like someone else's, so it was removed." };
        // Nobody is there to confirm, so take the best guess unless nothing could read it.
        if (by !== "none" && d.type !== type) { type = d.type; await supabase.from("reports").update({ record_type: type }).eq("id", r.id); }
      }
    } catch (e) {
      console.error("[resume] type check skipped", e instanceof Error ? e.message : String(e));
    }
    return { ok: true, state: "ready", kind: type === "lab_report" ? "lab" : "record", file_path: r.file_path };
  });

export type DatesResult = { ok: true; fixed: number; missing: { id: string; label: string; is_lab: boolean }[] } | { ok: false; error: string };

/**
 * For reports read before dates were parsed properly: finds the date printed in each report's
 * text (no AI) and saves it. Scanned reports have no text, so they're listed for the user to fix.
 */
export const findMissingDates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DatesResult> => {
    const { supabase, userId } = context;
    const { data: reports, error } = await supabase.from("reports").select("id, member_id, file_path, title, lab_name, record_type")
      .eq("user_id", userId).eq("status", "done").is("report_date", null).order("created_at", { ascending: false }).limit(40);
    if (error) return { ok: false, error: "We couldn't load your reports." };
    const { readPdfPages } = await import("@/lib/report-pipeline.server");
    const { findPrintedDate } = await import("@/lib/report-date");
    const { birthDate } = await import("@/lib/health-data.server");
    const dobs = new Map<string, string | null>();
    const dobOf = async (member: string | null) => { const k = member ?? "me"; if (!dobs.has(k)) dobs.set(k, await birthDate(supabase, userId, member)); return dobs.get(k) ?? null; };
    let fixed = 0;
    const missing: { id: string; label: string; is_lab: boolean }[] = [];
    for (const r of reports ?? []) {
      const label = r.title || r.lab_name || "A report";
      const is_lab = normalizeRecordType(r.record_type) === "lab_report";
      try {
        if (!r.file_path?.startsWith(`${userId}/`)) throw new Error("no file");
        const { data: file } = await supabase.storage.from("reports").download(r.file_path);
        if (!file) throw new Error("download failed");
        const pages = await readPdfPages(new Uint8Array(await file.arrayBuffer()));
        const date = findPrintedDate(pages.slice(0, 3).map(p => p.text).join("\n"), { dob: await dobOf(r.member_id) });
        if (!date) { missing.push({ id: r.id, label, is_lab }); continue; }
        const { error: upErr } = await supabase.from("reports").update({ report_date: date }).eq("id", r.id).is("report_date", null);
        if (upErr) throw upErr;
        fixed++;
      } catch (e) {
        console.error("[dates] report skipped", e instanceof Error ? e.message : String(e));
        missing.push({ id: r.id, label, is_lab });
      }
    }
    return { ok: true, fixed, missing };
  });
