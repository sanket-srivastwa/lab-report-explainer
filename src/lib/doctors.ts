import { z } from "zod";

/** Shared (browser + server) parts of "Find a doctor near me". Data comes from Google Places. */

export type Doctor = {
  id: string; name: string; address: string | null; type: string | null;
  rating: number | null; reviews: number; distance_km: number | null; open_now: boolean | null;
  phone: string | null; maps_url: string | null; website: string | null;
};
export type FindDoctorsResult = { ok: true; doctors: Doctor[] } | { ok: false; error: string; not_configured?: boolean };

export const RADIUS_KM = [5, 10, 25] as const;
export const findDoctorsSchema = z.object({
  specialty: z.string().trim().min(2).max(60),
  // Either coordinates (from the browser) or a typed place, never both required.
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  place: z.string().trim().max(80).optional(),
  radius_km: z.number().refine(r => (RADIUS_KM as readonly number[]).includes(r)).default(10),
}).refine(d => (d.lat != null && d.lng != null) || !!d.place, { message: "Location needed" });
export type FindDoctorsInput = z.input<typeof findDoctorsSchema>;

/** Search terms for specialists, matched against the AI's free-text "who to see" advice. Order: first match wins. */
const SPECIALTIES: { term: string; match: RegExp }[] = [
  { term: "Haematologist", match: /h(a)?ematolog/i },
  { term: "Cardiologist", match: /cardiolog|heart specialist/i },
  { term: "Endocrinologist", match: /endocrinolog|diabetolog|thyroid specialist|hormone specialist/i },
  { term: "Gastroenterologist", match: /gastroenterolog|gastro\b/i },
  { term: "Hepatologist", match: /hepatolog|liver specialist/i },
  { term: "Nephrologist", match: /nephrolog|kidney specialist/i },
  { term: "Pulmonologist", match: /pulmonolog|chest physician|lung specialist|respiratory/i },
  { term: "Neurologist", match: /neurolog/i },
  { term: "Rheumatologist", match: /rheumatolog/i },
  { term: "Dermatologist", match: /dermatolog|skin specialist/i },
  { term: "Gynaecologist", match: /gyn(a)?ecolog|obstetric/i },
  { term: "Urologist", match: /urolog/i },
  { term: "Oncologist", match: /oncolog|cancer specialist/i },
  { term: "Orthopaedic doctor", match: /orthop(a)?edic/i },
  { term: "Psychiatrist", match: /psychiatr/i },
  { term: "ENT specialist", match: /\bENT\b|ear,? nose/i },
  { term: "Ophthalmologist", match: /ophthalmolog|eye specialist/i },
  { term: "Paediatrician", match: /p(a)?ediatric/i },
  { term: "Infectious disease specialist", match: /infectious disease/i },
  { term: "Internal medicine physician", match: /internal medicine|internist/i },
];
export const GENERAL_TERM = "General physician";

/** Specialists named in the advice, most specific first, always ending with a general physician. */
export function specialtiesIn(advice: string | null | undefined): string[] {
  const found = advice ? SPECIALTIES.filter(s => s.match.test(advice)).map(s => s.term) : [];
  return [...new Set([...found, GENERAL_TERM])];
}

export type SortBy = "top_rated" | "most_reviewed" | "nearest";
export const SORT_LABEL: Record<SortBy, string> = { top_rated: "Top rated", most_reviewed: "Most reviewed", nearest: "Nearest" };
export type DoctorFilters = { sort: SortBy; openNow: boolean; minRating: number };

/**
 * "Top rated" weighs the star rating by how many people rated (a Bayesian average),
 * so a single 5-star review doesn't outrank 4.7 from 800 people.
 */
export function score(d: Doctor): number {
  if (d.rating == null) return 0;
  const prior = 4, weight = 20;
  return (d.rating * d.reviews + prior * weight) / (d.reviews + weight);
}

export function arrange(list: Doctor[], f: DoctorFilters): Doctor[] {
  const kept = list.filter(d => (!f.openNow || d.open_now === true) && (f.minRating <= 0 || (d.rating ?? 0) >= f.minRating));
  const by: Record<SortBy, (a: Doctor, b: Doctor) => number> = {
    top_rated: (a, b) => score(b) - score(a),
    most_reviewed: (a, b) => b.reviews - a.reviews,
    nearest: (a, b) => (a.distance_km ?? Infinity) - (b.distance_km ?? Infinity),
  };
  return [...kept].sort(by[f.sort]);
}

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (x: number) => x * Math.PI / 180, R = 6371;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}
