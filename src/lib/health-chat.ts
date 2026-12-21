import { z } from "zod";
import { redFlagsInText, MAX_COMPLAINT, type EmergencySign } from "@/lib/symptom-checker";
import { specialtiesIn, GENERAL_TERM } from "@/lib/doctors";

/**
 * "Ask" chat (shared by browser and server). The AI answers health questions from the user's own
 * reports and picks actions (open a report or trend, find a doctor, start a symptom check), but code
 * decides what is allowed: red flags stop the AI, actions must point at the user's own data,
 * off-topic questions get a fixed reply and the wording rules drop diagnoses, doses and prescribing.
 */

export const MAX_CHAT_TEXT = 1000;
export const MAX_CHAT_HISTORY = 12;
export const MAX_ACTIONS = 3;
export const MAX_CHAT_TESTS = 3;

export type ChatMessage = { role: "user" | "assistant"; text: string };

const uuid = z.string().regex(/^[0-9a-f-]{36}$/i);
export const chatInputSchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(4000) }))
    .min(1).transform(m => m.slice(-MAX_CHAT_HISTORY)),
  // The report open on screen, if any, so "this report" means something.
  report_id: uuid.nullable().optional(),
  /** Which person on the account (null or missing = the account holder). */
  member_id: uuid.nullable().optional(),
}).refine(d => d.messages[d.messages.length - 1]?.role === "user", { message: "The last message must be the user's." })
  .refine(d => d.messages[d.messages.length - 1]!.text.length <= MAX_CHAT_TEXT, { message: "Message too long." });
export type ChatInput = z.input<typeof chatInputSchema>;

// ---- what the AI returns ----

const ACTION_TYPES = ["open_report", "open_trend", "find_doctor", "start_symptom_check"] as const;
const aiAction = z.object({
  type: z.enum(ACTION_TYPES),
  report_id: z.string().nullable().optional(),
  test: z.string().nullable().optional(),
  specialist: z.string().nullable().optional(),
  complaint: z.string().nullable().optional(),
});
export const chatReplySchema = z.object({
  topic: z.enum(["report", "health", "off_topic"]),
  reply: z.string(),
  navigate: aiAction.nullable().optional(),
  suggestions: z.array(aiAction).default([]),
  tests_to_upload: z.array(z.object({ test: z.string(), reason: z.string() })).default([]),
});
export type ChatReplyAi = z.infer<typeof chatReplySchema>;

// ---- what the browser gets ----

export type ChatAction =
  | { kind: "open_report"; report_id: string; is_lab: boolean; label: string }
  | { kind: "open_trend"; test_key: string; label: string }
  | { kind: "find_doctor"; specialties: string[]; label: string }
  | { kind: "start_symptom_check"; complaint: string; label: string };

export type ChatTurn =
  | { kind: "urgent"; signs: EmergencySign[] }
  | { kind: "answer"; reply: string; off_topic: boolean; navigate: ChatAction | null; actions: ChatAction[]; tests_to_upload: { test: string; reason: string }[] };

export type ChatResult = { ok: true; turn: ChatTurn } | { ok: false; error: string };

/** The user's own reports and tests the AI may point at. */
export type ChatContext = {
  reports: { id: string; label: string; date: string | null; is_lab: boolean }[];
  tests: { key: string; name: string }[];
};

export const OFF_TOPIC_REPLY = "I can only help with health questions: your reports, medical words you don't understand, symptoms, tests and finding a doctor. Try asking about one of those.";
export const UNSAFE_REPLY = "I can't answer that safely here. Please ask your doctor, who can look at your full picture.";

/** Red flags in what the user just typed: checked in code before any AI call. */
export const chatUrgentSigns = (text: string): EmergencySign[] => redFlagsInText(text);

const DOCTOR_WORD = /\b(doctors?|specialists?|physicians?|clinics?|hospitals?|gp|[a-z]+olog(ist|y)s?|dermatologists?|gyn(a)?ecologists?|p(a)?ediatricians?|ent)\b/i;
const FIND_WORD = /\b(find|search|look(ing)? for|need|want|near( me)?|nearby|book|recommend|suggest|which|who|see|visit|show|consult|go to)\b/i;
/** "Find me a thyroid doctor", "which specialist should I see?". Not "my doctor said…". */
export function doctorRequest(text: string): boolean {
  if (!DOCTOR_WORD.test(text) || !FIND_WORD.test(text)) return false;
  return !/\bmy (doctor|physician|gp|specialist)\b/i.test(text) || /\b(new|another|different|second) (doctor|physician|gp|specialist)\b/i.test(text);
}

/** The user asked to go somewhere, so the agent may move them there (otherwise it only offers a button). */
const asksToGo = (text: string) => /\b(open|show|go to|take me|navigate|see|view|start|begin|find|search|look for)\b/i.test(text);

// The chat may name a medicine already in the user's records when explaining it, but never doses,
// prescribing, starting or stopping treatment, or a definite diagnosis.
const CHAT_BANNED = [
  /\b(definitely|certainly|for sure|without (a )?doubt|confirms? that you)\b/i,
  /\bdiagnosed with\b|\byou are diagnosed\b/i,
  /\byou (definitely |certainly |clearly )?(have|suffer from) (a |an )?([a-z-]+ ){0,3}(disease|disorder|syndrome|cancer|diabetes|an(a)?emia|infection|deficiency|failure|tumou?r|hypothyroidism|hyperthyroidism)\b/i,
  /\b\d+(\.\d+)?\s?(mg|mcg|µg|iu|units?|ml)\b(?!\s*\/)/i,
  /\b(prescribe|prescribing|dosage|doses?)\b/i,
  /\b(you should |you can |you could |try to |please )?(start|stop|increase|reduce|decrease|double|skip|switch)( taking)? (your |the |a |an )?([a-z-]+ ){0,2}(medicine|medication|tablet|pill|capsule|injection|insulin|drug|supplement)s?\b/i,
  /\btake (a |an |some )?([a-z-]+ ){0,2}(medicine|medication|tablet|pill|capsule|supplement|antibiotic|painkiller)s?\b/i,
];
export const breaksChatRules = (s: string) => CHAT_BANNED.some(r => r.test(s));

/** Drops sentences that break the rules; keeps line breaks so lists still read as lists. */
export function cleanChatText(s: string | null | undefined): string | null {
  if (!s) return null;
  const lines = s.split("\n").map(line => (line.match(/[^.!?]+[.!?]*/g) ?? [line]).filter(p => !breaksChatRules(p)).join("").trimEnd());
  const kept = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return kept || null;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const short = (s: string, n: number) => s.length > n ? `${s.slice(0, n - 1)}…` : s;
const monthYear = (d: string | null) => {
  if (!d) return "";
  const t = new Date(`${d.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(t.getTime()) ? "" : t.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
};

/** Turns one AI action into a safe action on the user's own data, or null. */
export function resolveAction(a: z.infer<typeof aiAction>, ctx: ChatContext, userText: string): ChatAction | null {
  switch (a.type) {
    case "open_report": {
      const r = a.report_id ? ctx.reports.find(x => x.id.toLowerCase() === a.report_id!.trim().toLowerCase()) : undefined;
      if (!r) return null;
      const when = monthYear(r.date);
      return { kind: "open_report", report_id: r.id, is_lab: r.is_lab, label: `Open ${short(r.label, 40)}${when ? `, ${when}` : ""}` };
    }
    case "open_trend": {
      const want = a.test ? norm(a.test) : "";
      if (!want) return null;
      const t = ctx.tests.find(x => norm(x.key) === want) ?? ctx.tests.find(x => norm(x.name) === want)
        ?? ctx.tests.find(x => norm(x.name).includes(want) || want.includes(norm(x.name)));
      return t ? { kind: "open_trend", test_key: t.key, label: `See ${short(t.name, 40)} over time` } : null;
    }
    case "find_doctor": {
      const specialties = specialtiesIn(`${a.specialist ?? ""}; ${userText}`);
      const first = specialties[0] ?? GENERAL_TERM;
      return { kind: "find_doctor", specialties, label: `Find a ${first.toLowerCase()} near you` };
    }
    case "start_symptom_check": {
      const complaint = (a.complaint?.trim() || userText.trim()).slice(0, MAX_COMPLAINT);
      return complaint ? { kind: "start_symptom_check", complaint, label: "Start a symptom check" } : null;
    }
  }
}

const sameAction = (x: ChatAction, y: ChatAction) => x.kind === y.kind && (
  x.kind === "open_report" ? x.report_id === (y as typeof x).report_id
    : x.kind === "open_trend" ? x.test_key === (y as typeof x).test_key : true);

/**
 * Keeps what code allows from the AI reply. `userText` is the message being answered.
 * - off-topic: a fixed reply and no actions;
 * - actions must point at the user's own reports and tests; at most MAX_ACTIONS buttons;
 * - the agent moves the user only when they asked to go somewhere; otherwise it offers a button;
 * - a doctor request always opens the doctor search, even if the AI missed it.
 */
export function sanitizeChat(raw: ChatReplyAi, ctx: ChatContext, userText: string): Extract<ChatTurn, { kind: "answer" }> {
  if (raw.topic === "off_topic") return { kind: "answer", reply: OFF_TOPIC_REPLY, off_topic: true, navigate: null, actions: [], tests_to_upload: [] };
  const reply = cleanChatText(raw.reply) ?? UNSAFE_REPLY;
  let navigate = raw.navigate ? resolveAction(raw.navigate, ctx, userText) : null;
  const actions: ChatAction[] = [];
  for (const s of raw.suggestions) {
    const a = resolveAction(s, ctx, userText);
    if (a && !actions.some(b => sameAction(a, b))) actions.push(a);
  }
  if (doctorRequest(userText) && navigate?.kind !== "find_doctor") {
    navigate = actions.find(a => a.kind === "find_doctor") ?? resolveAction({ type: "find_doctor", specialist: null }, ctx, userText);
  }
  if (navigate && navigate.kind !== "find_doctor" && !asksToGo(userText)) {
    if (!actions.some(b => sameAction(navigate!, b))) actions.unshift(navigate);
    navigate = null;
  }
  const buttons = (navigate ? actions.filter(a => !sameAction(a, navigate!)) : actions).slice(0, MAX_ACTIONS);
  const tests = raw.tests_to_upload
    .map(t => ({ test: cleanChatText(t.test.trim()) ?? "", reason: cleanChatText(t.reason.trim()) ?? "" }))
    .filter(t => t.test && t.test.length <= 80).slice(0, MAX_CHAT_TESTS);
  return { kind: "answer", reply, off_topic: false, navigate, actions: buttons, tests_to_upload: tests };
}

/** Report id from the page the user is on (lab report or other record), if any. */
export function reportIdFromPath(pathname: string): string | null {
  return /^\/(?:reports|records)\/([0-9a-f-]{36})(?:\/|$)/i.exec(pathname)?.[1] ?? null;
}
