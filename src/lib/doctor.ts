import { z } from "zod";

/** Account types. Everyone without a role row is a patient. */
export type Role = "patient" | "doctor" | "admin";

/** Hint set at sign-up (user metadata, editable by the user, so it only decides which form to show). */
export const SIGNUP_ROLE_KEY = "signup_role";
export const wantsDoctorAccount = (meta: Record<string, unknown> | null | undefined) => meta?.[SIGNUP_ROLE_KEY] === "doctor";

export const DOCTOR_SPECIALTIES = [
  "General physician", "Internal medicine physician", "Family physician", "Paediatrician", "Gynaecologist", "Cardiologist",
  "Endocrinologist", "Diabetologist", "Gastroenterologist", "Hepatologist", "Nephrologist", "Pulmonologist", "Neurologist",
  "Rheumatologist", "Haematologist", "Oncologist", "Dermatologist", "Urologist", "Orthopaedic doctor", "Psychiatrist",
  "ENT specialist", "Ophthalmologist", "Infectious disease specialist", "Other",
] as const;

export const COUNCILS = [
  "National Medical Commission (NMC)", "Andhra Pradesh Medical Council", "Assam Medical Council", "Bihar Medical Council",
  "Chhattisgarh Medical Council", "Delhi Medical Council", "Goa Medical Council", "Gujarat Medical Council",
  "Haryana Medical Council", "Himachal Pradesh Medical Council", "Jharkhand Medical Council", "Karnataka Medical Council",
  "Kerala (Travancore-Cochin) Medical Council", "Madhya Pradesh Medical Council", "Maharashtra Medical Council",
  "Odisha Council of Medical Registration", "Punjab Medical Council", "Rajasthan Medical Council", "Tamil Nadu Medical Council",
  "Telangana State Medical Council", "Uttar Pradesh Medical Council", "Uttarakhand Medical Council", "West Bengal Medical Council",
  "Other state medical council",
] as const;

const text = (max: number, msg: string) => z.string().trim().min(1, msg).max(max);
export const doctorProfileSchema = z.object({
  full_name: text(120, "Enter your full name as registered."),
  registration_number: z.string().trim().min(3, "Enter your registration number.").max(40).regex(/^[A-Za-z0-9/\-. ]+$/, "Use only letters, numbers, / - and ."),
  council: z.enum(COUNCILS),
  registration_year: z.number().int().min(1950).max(new Date().getFullYear()).nullable(),
  specialty: z.enum(DOCTOR_SPECIALTIES),
  clinic_name: text(160, "Enter your clinic or hospital."),
  city: text(80, "Enter the city."),
  phone: z.string().trim().max(20).regex(/^[0-9+\- ]*$/, "Use only numbers, + and -.").transform(v => v || null),
});
export type DoctorProfileInput = z.input<typeof doctorProfileSchema>;

/** Clinic codes: 6 characters with no easily confused letters (no 0/O, 1/I/L). */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const SHARE_CODE_LENGTH = 6;
export function generateShareCode(random: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < SHARE_CODE_LENGTH; i++) code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return code;
}
/** What a patient types: spaces and dashes ignored, case ignored; null when it can't be a code. */
export function normalizeShareCode(input: string): string | null {
  const c = input.toUpperCase().replace(/[\s-]/g, "");
  return c.length === SHARE_CODE_LENGTH && [...c].every(ch => CODE_ALPHABET.includes(ch)) ? c : null;
}

/** How long a patient shares for. "until stopped" has no end date. */
export const SHARE_DURATIONS = [
  { id: "30d", label: "30 days", days: 30 },
  { id: "6m", label: "6 months", days: 182 },
  { id: "1y", label: "1 year", days: 365 },
  { id: "open", label: "Until I stop it", days: null },
] as const;
export type ShareDuration = (typeof SHARE_DURATIONS)[number]["id"];
export function expiryFor(duration: ShareDuration, now = new Date()): string | null {
  const d = SHARE_DURATIONS.find(x => x.id === duration)?.days ?? null;
  return d == null ? null : new Date(now.getTime() + d * 86_400_000).toISOString();
}

export type ShareState = "active" | "expired" | "stopped";
export function shareState(s: { revoked_at: string | null; expires_at: string | null }, now = new Date()): ShareState {
  if (s.revoked_at) return "stopped";
  if (s.expires_at && Date.parse(s.expires_at) <= now.getTime()) return "expired";
  return "active";
}
export const expiresSoon = (s: { expires_at: string | null }, now = new Date(), days = 14) =>
  !!s.expires_at && Date.parse(s.expires_at) - now.getTime() < days * 86_400_000 && Date.parse(s.expires_at) > now.getTime();

/** What the patient sees before confirming: enough to recognise their doctor, nothing private. */
export type PublicDoctor = { user_id: string; full_name: string; specialty: string; clinic_name: string; city: string; registration_number: string; council: string };
