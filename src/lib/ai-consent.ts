/**
 * One-time notice that reports are read by outside AI services. The user's agreement is stored in
 * auth user_metadata (no schema change) and checked on the server before any AI call.
 * Bump CONSENT_VERSION when the notice changes in a way people must see again.
 */
export const CONSENT_VERSION = 1;
export const CONSENT_KEY = "ai_consent";
export type AiConsent = { version: number; at: string };

export function hasAiConsent(metadata: Record<string, unknown> | null | undefined): boolean {
  const c = metadata?.[CONSENT_KEY];
  return !!c && typeof c === "object" && typeof (c as AiConsent).version === "number" && (c as AiConsent).version >= CONSENT_VERSION;
}

export const CONSENT_POINTS = [
  "Your files are stored privately in your account. Only you can see them.",
  "To read them, the text of your reports (or page images, for scans and photos) is sent to AI services: Google Gemini and Groq. Your About-you details and symptom-check answers are sent the same way to tailor the questions and explanations.",
  "These services handle the data under their own terms. Depending on the plan, a provider may keep it for a limited time or use it to improve its services.",
  "Finding a doctor sends the location or pin code you enter to Google Maps or Geoapify. It isn't stored.",
  "This app explains results to help you talk to a doctor. It does not diagnose or treat anything.",
  "You can delete any report, or your whole account and all its data, at any time from My profile.",
] as const;

export const CONSENT_REQUIRED_MESSAGE = "Please read and agree to how your reports are read (shown when you open the app) before using this.";
