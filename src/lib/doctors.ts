import { z } from "zod";

/** Shared (browser + server) parts of "Find a doctor near me". Data comes from Google Places. */

export type Doctor = {
  id: string; name: string; address: string | null; type: string | null;
  rating: number | null; reviews: number; distance_km: number | null; open_now: boolean | null;
  phone: string | null; maps_url: string | null; website: string | null;
  /** How well the place fits the chosen doctor (free OpenStreetMap search only): listed for it, a hospital that may have one, or a general clinic. */
  match?: PlaceMatch;
};
export type PlaceMatch = "specialist" | "hospital" | "general";
export type DoctorSource = "google" | "geoapify";
/** broadened: no place nearby is listed for that specialist, so hospitals (and failing that, general clinics) are shown. */
export type FindDoctorsResult = { ok: true; doctors: Doctor[]; source: DoctorSource; broadened?: boolean } | { ok: false; error: string; not_configured?: boolean };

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
/** osm: the Geoapify category healthcare.clinic_or_praxis.<osm>; null where Geoapify has none (then all clinics and hospitals are shown). */
const SPECIALTIES: { term: string; match: RegExp; osm: string | null }[] = [
  { term: "Haematologist", match: /h(a)?ematolog/i, osm: null },
  { term: "Cardiologist", match: /cardiolog|heart specialist/i, osm: "cardiology" },
  { term: "Endocrinologist", match: /endocrinolog|diabetolog|thyroid specialist|hormone specialist/i, osm: "endocrinology" },
  { term: "Gastroenterologist", match: /gastroenterolog|gastro\b/i, osm: "gastroenterology" },
  { term: "Hepatologist", match: /hepatolog|liver specialist/i, osm: "gastroenterology" },
  { term: "Nephrologist", match: /nephrolog|kidney specialist/i, osm: null },
  { term: "Pulmonologist", match: /pulmonolog|chest physician|lung specialist|respiratory/i, osm: "pulmonology" },
  { term: "Neurologist", match: /neurolog/i, osm: null },
  { term: "Rheumatologist", match: /rheumatolog/i, osm: "rheumatology" },
  { term: "Dermatologist", match: /dermatolog|skin specialist/i, osm: "dermatology" },
  { term: "Gynaecologist", match: /gyn(a)?ecolog|obstetric/i, osm: "gynaecology" },
  { term: "Urologist", match: /urolog/i, osm: "urology" },
  { term: "Oncologist", match: /oncolog|cancer specialist/i, osm: null },
  { term: "Orthopaedic doctor", match: /orthop(a)?edic/i, osm: "orthopaedics" },
  { term: "Psychiatrist", match: /psychiatr/i, osm: "psychiatry" },
  { term: "ENT specialist", match: /\bENT\b|ear,? nose/i, osm: "otolaryngology" },
  { term: "Ophthalmologist", match: /ophthalmolog|eye specialist/i, osm: "ophthalmology" },
  { term: "Paediatrician", match: /p(a)?ediatric/i, osm: "paediatrics" },
  { term: "Infectious disease specialist", match: /infectious disease/i, osm: "general" },
  { term: "Internal medicine physician", match: /internal medicine|internist/i, osm: "general" },
];
export const GENERAL_TERM = "General physician";
/** Geoapify category slug for a search term: "general" for a general physician, null when Geoapify has no category for it. */
export const osmCategory = (term: string): string | null => term === GENERAL_TERM ? "general" : SPECIALTIES.find(s => s.term === term)?.osm ?? null;

/** Specialists named in the advice, most specific first, always ending with a general physician. */
export function specialtiesIn(advice: string | null | undefined): string[] {
  const found = advice ? SPECIALTIES.filter(s => s.match.test(advice)).map(s => s.term) : [];
  return [...new Set([...found, GENERAL_TERM])];
}

/**
 * Words in a place's name, listed speciality or category that tie it to one kind of doctor.
 * Used to keep, for example, eye hospitals out of a cardiologist search.
 */
const KEYWORDS: Record<string, RegExp> = {
  Haematologist: /h(a)?ematolog|blood disorder/i,
  Cardiologist: /cardi|heart/i,
  Endocrinologist: /endocrin|diabet|thyroid|hormone/i,
  Gastroenterologist: /gastro|digestive|\bgut\b|liver/i,
  Hepatologist: /hepat|liver|gastro/i,
  Nephrologist: /nephro|kidney|renal|dialysis/i,
  Pulmonologist: /pulmo|chest|lung|respirat|asthma/i,
  Neurologist: /neuro|brain|stroke/i,
  Rheumatologist: /rheumat|arthritis/i,
  Dermatologist: /derma|skin|hair|cosmetic|aesthetic/i,
  Gynaecologist: /gyn(a)?ec|obstet|matern|women|fertility|\bivf\b/i,
  Urologist: /urolog|prostate|kidney stone/i,
  Oncologist: /onco|cancer|tumou?r/i,
  "Orthopaedic doctor": /orthop|\bbone|joint|spine|fracture/i,
  Psychiatrist: /psychiat|mental|\bmind\b|addiction/i,
  "ENT specialist": /\bent\b|ear,? nose|otolaryng|otorhino/i,
  Ophthalmologist: /\beye|ophthalm|vision|netra|lasik|retina|cataract|optic|nethra/i,
  Paediatrician: /p(a)?ediatr|child|\bkids?\b|\bbaby|neonat/i,
  "Infectious disease specialist": /infectio/i,
  "Internal medicine physician": /internal medicine/i,
};
/** Places for something no listed doctor covers (teeth, physiotherapy, animals, scans): never a match for a doctor search. */
const NOT_A_DOCTOR_VISIT = /dent(al|ist)|tooth|teeth|orthodont|smile|physio|veterin|\bvet\b|\bpets?\b|animal|diagnostic|scan(s|ning)?\b|imaging|x-?ray|patholog|\blab(s|oratory)?\b|blood bank|pharmacy|chemist|medical store|optical|spectacle|ayur|homoeo|homeo|siddha|unani/i;
/** Geoapify clinic categories by kind of doctor. */
const CATEGORY_OF: Record<string, string> = Object.fromEntries(SPECIALTIES.filter(s => s.osm).map(s => [s.term, s.osm!]));

/**
 * Sorts a place for the chosen doctor: listed for it ("specialist"), a hospital that may have one,
 * a general clinic, or "other" (clearly for something else, e.g. an eye hospital in a heart search: left out).
 */
export function classify(term: string, place: { name: string; speciality?: string | null; categories?: string[] }): PlaceMatch | "other" {
  const cats = place.categories ?? [];
  const words = `${place.name} ${place.speciality ?? ""} ${cats.join(" ")}`;
  const general = term === GENERAL_TERM;
  const wanted = general ? null : KEYWORDS[term];
  const ownCategory = general ? "general" : CATEGORY_OF[term];
  if (!general && ((ownCategory && cats.includes(`healthcare.clinic_or_praxis.${ownCategory}`)) || wanted?.test(words))) return "specialist";
  if (cats.includes("healthcare.dentist") || NOT_A_DOCTOR_VISIT.test(`${place.name} ${place.speciality ?? ""}`)) return "other";
  const otherCategory = cats.some(c => c.startsWith("healthcare.clinic_or_praxis.") && c !== "healthcare.clinic_or_praxis.general" && c !== `healthcare.clinic_or_praxis.${ownCategory}`);
  const otherWords = Object.entries(KEYWORDS).some(([t, re]) => t !== term && re.test(`${place.name} ${place.speciality ?? ""}`));
  if (otherCategory || otherWords) return "other";
  if (cats.includes("healthcare.hospital")) return "hospital";
  return "general";
}
const MATCH_RANK: Record<PlaceMatch, number> = { specialist: 0, hospital: 1, general: 2 };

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
  // Places listed for the chosen doctor come first, then hospitals, then general clinics.
  const rank = (d: Doctor) => d.match ? MATCH_RANK[d.match] : 0;
  return [...kept].sort((a, b) => rank(a) - rank(b) || by[f.sort](a, b));
}

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (x: number) => x * Math.PI / 180, R = 6371;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}
