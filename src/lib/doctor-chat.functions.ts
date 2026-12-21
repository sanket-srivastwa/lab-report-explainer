import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { doctorChatInputSchema, MAX_CHAT_PATIENTS, MAX_FULL_PATIENTS, mentionedPatients, patientFull, patientIndexEntry, sanitizeDoctorReply, type DoctorChatResult } from "@/lib/doctor-chat";

/**
 * One doctor chat turn. Stateless: the browser sends the conversation. The server reloads the
 * patients shared with this doctor (RLS through the doctor's own client), sends the AI a short entry
 * for each and full records for the patient on screen and any named, then checks every button.
 * Each patient whose records were sent gets an entry in their access log.
 */
export const askDoctorChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => doctorChatInputSchema.parse(d))
  .handler(async ({ data, context }): Promise<DoctorChatResult> => {
    const { supabase, userId } = context;
    const { requireApprovedDoctor, logAccess, logSearchedOnce } = await import("@/lib/doctor.server");
    const gate = await requireApprovedDoctor(userId);
    if (!gate.ok) return gate;
    const { takeQuota } = await import("@/lib/usage.server");
    const q = await takeQuota(userId, "chat", { consent: false });
    if (!q.ok) return { ok: false, error: q.error };

    const { activeShares, loadPatientDetail } = await import("@/lib/doctor-portal.server");
    const shares = (await activeShares(supabase, userId)).slice(0, MAX_CHAT_PATIENTS);
    if (!shares.length) return { ok: true, turn: { reply: "No patients have shared their records with you yet. Once they do, you can ask about them here.", off_topic: false, actions: [] } };
    const loaded = await Promise.all(shares.map(s => loadPatientDetail(supabase, s)));
    const patients = loaded.flatMap(r => r.ok ? [r.patient] : []);

    const last = data.messages[data.messages.length - 1]!.text;
    const onScreen = data.share_id && patients.some(p => p.share_id === data.share_id) ? data.share_id : null;
    const named = mentionedPatients(last, patients.map(p => ({ share_id: p.share_id, name: p.name })));
    const fullIds = [...new Set([...(onScreen ? [onScreen] : []), ...named])].slice(0, MAX_FULL_PATIENTS);

    const payload = {
      today: new Date().toISOString().slice(0, 10),
      on_screen: onScreen,
      patients: patients.map(patientIndexEntry),
      details: patients.filter(p => fullIds.includes(p.share_id)).map(patientFull),
      messages: data.messages,
    };

    let turn;
    try {
      const { generateDoctorChatReply } = await import("@/lib/doctor-chat.server");
      const raw = await generateDoctorChatReply(payload);
      turn = sanitizeDoctorReply(raw, patients.map(p => ({ share_id: p.share_id, name: p.name, tests: p.trends.map(t => t.key) })));
    } catch (e) {
      console.error("Doctor chat failed", e instanceof Error ? e.message : String(e));
      return { ok: false, error: "I couldn't answer just now. Please try again in a moment." };
    }
    // Patients see every use of their records: full records or a mention in the answer is logged each time;
    // being part of a search across all patients (a summary only) is logged at most once a day.
    const used = new Set([...fullIds, ...turn.actions.map(a => a.share_id)]);
    await Promise.all([
      ...[...used].map(id => logAccess(id, userId, "Asked the AI assistant about these records")),
      logSearchedOnce(patients.map(p => p.share_id).filter(id => !used.has(id)), userId),
    ]);
    return { ok: true, turn };
  });
