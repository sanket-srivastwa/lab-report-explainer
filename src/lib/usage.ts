/**
 * Daily per-user limits on the work that costs AI (or Maps) calls, so one account can't use up
 * the shared keys for everyone. Counts live in the user's auth app_metadata, which only the
 * server (service role) can write: users can't reset them. No schema change.
 */
export const DAILY_LIMITS = {
  detect: 40,      // sorting uploads by type (one per upload)
  read: 25,        // reading a report or record (one per upload, plus retries)
  explain: 600,    // per-result explanations (a report has many results)
  question: 150,   // symptom-check questions (about 10 to 15 checks)
  insights: 30,    // insights and health-picture refreshes
  doctors: 60,     // doctor searches
  chat: 200,       // "Ask" chat messages
} as const;
export type UsageBucket = keyof typeof DAILY_LIMITS;
export type Usage = { day: string; counts: Partial<Record<UsageBucket, number>> };

export const LIMIT_MESSAGE: Record<UsageBucket, string> = {
  detect: "You've uploaded a lot of reports today.",
  read: "You've had a lot of reports read today.",
  explain: "You've used today's explanations.",
  question: "You've answered a lot of symptom-check questions today.",
  insights: "You've refreshed insights a lot today.",
  doctors: "You've searched for doctors a lot today.",
  chat: "You've sent a lot of chat messages today.",
};

export const usageDay = (now = new Date()) => now.toISOString().slice(0, 10);

export function readUsage(appMetadata: Record<string, unknown> | null | undefined, today: string): Usage {
  const u = appMetadata?.["usage"];
  if (!u || typeof u !== "object" || (u as Usage).day !== today) return { day: today, counts: {} };
  const counts = (u as Usage).counts;
  return { day: today, counts: counts && typeof counts === "object" ? { ...counts } : {} };
}

/** The usage after one more use, or null when today's limit is reached. */
export function takeOne(usage: Usage, bucket: UsageBucket, limits: Record<UsageBucket, number> = DAILY_LIMITS): Usage | null {
  const used = usage.counts[bucket] ?? 0;
  if (used >= limits[bucket]) return null;
  return { day: usage.day, counts: { ...usage.counts, [bucket]: used + 1 } };
}
