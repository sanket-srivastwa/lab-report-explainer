import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chatInputSchema, chatUrgentSigns, sanitizeChat, type ChatContext, type ChatResult } from "@/lib/health-chat";

const MAX_TESTS = 150;
const POINTS_PER_TEST = 4;
const MAX_REPORTS = 100;

/**
 * One chat turn. Stateless: the browser sends the conversation; the server checks red flags in code
 * first, reloads the user's own reports, asks the AI, then keeps only the actions code allows.
 * Conversations are not saved (sessionStorage only) until a chat table is added through Lovable.
 */
export const askHealthChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => chatInputSchema.parse(d))
  .handler(async ({ data, context }): Promise<ChatResult> => {
    const last = data.messages[data.messages.length - 1]!.text;
    const signs = chatUrgentSigns(last);
    if (signs.length) return { ok: true, turn: { kind: "urgent", signs } };

    const { supabase, userId } = context;
    const { takeQuota } = await import("@/lib/usage.server");
    const q = await takeQuota(userId, "chat");
    if (!q.ok) return { ok: false, error: q.error };

    const { loadHealthData, loadProfile } = await import("@/lib/health-data.server");
    const { healthPicturePayload } = await import("@/lib/health-picture");
    const { RECORD_KIND_LABEL, parseRecord } = await import("@/lib/clinical-records");

    const member = data.member_id ?? null;
    if (member) { const { loadPerson } = await import("@/lib/family.server"); if (!await loadPerson(supabase, userId, member)) return { ok: false, error: "We couldn't find that family member." }; }
    let ctx: ChatContext;
    let payload: Record<string, unknown>;
    try {
      const { data: reportRows, error } = await supabase.from("reports")
        .select("id, title, lab_name, record_type, report_date, created_at, status, summary")
        .eq("user_id", userId).filter("member_id", member ? "eq" : "is", member).eq("status", "done").order("created_at", { ascending: false }).limit(MAX_REPORTS);
      if (error) throw new Error("Could not load your reports.");
      const reports = (reportRows ?? []).map(r => {
        const is_lab = (r.record_type ?? "lab_report") === "lab_report";
        const record = is_lab ? null : parseRecord(r.summary);
        const label = r.title || r.lab_name || (is_lab ? "Lab report" : record ? RECORD_KIND_LABEL[record.kind] : "Record");
        return { id: r.id, label, date: r.report_date ?? r.created_at?.slice(0, 10) ?? null, is_lab };
      });

      const { rows, events } = await loadHealthData(supabase, userId, member);
      const built = rows.length || events.length ? healthPicturePayload(rows, events) : null;
      const series = (built?.series ?? []).slice(0, MAX_TESTS);
      ctx = { reports, tests: series.map(s => ({ key: s.key, name: s.name })) };

      let this_report: unknown = null;
      const open = data.report_id ? reportRows?.find(r => r.id === data.report_id) : undefined;
      if (open) {
        const base = reports.find(r => r.id === open.id)!;
        if (base.is_lab) {
          const { data: results } = await supabase.from("results")
            .select("test_name, test_key, value_raw, value_numeric, unit, ref_low, ref_high, status").eq("report_id", open.id).limit(300);
          this_report = { ...base, results: (results ?? []).map(r => ({ test: r.test_name ?? r.test_key, value: r.value_raw ?? r.value_numeric, unit: r.unit, range: [r.ref_low, r.ref_high], status: r.status })) };
        } else {
          const record = parseRecord(open.summary);
          this_report = { ...base, record: record && { kind: RECORD_KIND_LABEL[record.kind], procedure: record.procedure, impression: record.impression, findings: record.findings } };
        }
      }

      payload = {
        patient: await loadProfile(supabase, userId, member).catch(() => null),
        reports,
        results: series.map(s => ({ key: s.key, test: s.name, points: s.points.slice(-POINTS_PER_TEST).map(p => ({ date: p.date, value: p.value ?? p.value_raw, unit: p.unit, range: [p.ref_low, p.ref_high], status: p.direction })) })),
        health_picture: built?.payload ?? null,
        this_report,
        messages: data.messages,
      };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Could not load your reports." };
    }

    try {
      const { generateChatReply } = await import("@/lib/health-chat.server");
      const raw = await generateChatReply(payload);
      return { ok: true, turn: sanitizeChat(raw, ctx, last) };
    } catch (e) {
      console.error("Health chat failed", e instanceof Error ? e.message : String(e));
      return { ok: false, error: "I couldn't answer just now. Please try again in a moment." };
    }
  });
