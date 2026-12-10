import { classify, distanceKm, GENERAL_TERM, type Doctor, type FindDoctorsResult } from "@/lib/doctors";

/**
 * Doctor search. GOOGLE_MAPS_API_KEY (paid, has ratings) is used when set, otherwise GEOAPIFY_API_KEY
 * (free tier, OpenStreetMap data, no ratings). Keys are server-only and never logged.
 * Results are cached for 10 minutes per search; location is rounded to ~1 km for the cache key and is not stored.
 */
const FIELDS = ["places.id", "places.displayName", "places.formattedAddress", "places.location", "places.rating", "places.userRatingCount",
  "places.currentOpeningHours.openNow", "places.nationalPhoneNumber", "places.googleMapsUri", "places.websiteUri", "places.primaryTypeDisplayName"].join(",");
const TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; doctors: Doctor[]; broadened?: boolean }>();

type Place = {
  id?: string; displayName?: { text?: string }; formattedAddress?: string; location?: { latitude?: number; longitude?: number };
  rating?: number; userRatingCount?: number; currentOpeningHours?: { openNow?: boolean }; nationalPhoneNumber?: string;
  googleMapsUri?: string; websiteUri?: string; primaryTypeDisplayName?: { text?: string };
};

export function toDoctor(p: Place, from: { lat: number; lng: number } | null): Doctor | null {
  if (!p.id || !p.displayName?.text) return null;
  const at = p.location?.latitude != null && p.location.longitude != null ? { lat: p.location.latitude, lng: p.location.longitude } : null;
  return {
    id: p.id, name: p.displayName.text, address: p.formattedAddress ?? null, type: p.primaryTypeDisplayName?.text ?? null,
    rating: typeof p.rating === "number" ? p.rating : null, reviews: p.userRatingCount ?? 0,
    distance_km: from && at ? distanceKm(from, at) : null, open_now: p.currentOpeningHours?.openNow ?? null,
    phone: p.nationalPhoneNumber ?? null,
    maps_url: p.googleMapsUri?.startsWith("https://") ? p.googleMapsUri : null,
    website: p.websiteUri?.startsWith("https://") || p.websiteUri?.startsWith("http://") ? p.websiteUri : null,
  };
}

async function searchGoogle(q: { specialty: string; lat?: number | undefined; lng?: number | undefined; place?: string | undefined; radius_km: number }, fetcher: typeof fetch = fetch): Promise<FindDoctorsResult> {
  const key = process.env["GOOGLE_MAPS_API_KEY"]!.trim();
  const from = q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : null;
  const cacheKey = JSON.stringify(["google", q.specialty.toLowerCase(), from ? [q.lat!.toFixed(2), q.lng!.toFixed(2)] : q.place?.toLowerCase(), q.radius_km]);
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return { ok: true, source: "google", doctors: hit.doctors };

  const body = {
    textQuery: from ? q.specialty : `${q.specialty} in ${q.place}`,
    pageSize: 20,
    ...(from ? { locationBias: { circle: { center: { latitude: from.lat, longitude: from.lng }, radius: q.radius_km * 1000 } } } : {}),
  };
  let res: Response;
  try {
    res = await fetcher("https://places.googleapis.com/v1/places:searchText", {
      method: "POST", signal: AbortSignal.timeout(15_000),
      headers: { "content-type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": FIELDS },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: "Couldn't reach the doctor search. Please try again." };
  }
  if (!res.ok) {
    // Log the status and Google's reason, never the key.
    const reason = await res.text().catch(() => "");
    console.error("[doctors] places search failed", { status: res.status, reason: reason.slice(0, 300) });
    return { ok: false, error: res.status === 429 ? "Too many searches right now. Please try again in a minute." : "The doctor search didn't work. Please try again later." };
  }
  const json = await res.json() as { places?: Place[] };
  const doctors = (json.places ?? []).map(p => toDoctor(p, from)).filter((d): d is Doctor => !!d)
    // Location bias can still return far-away places; keep the ones inside the chosen radius.
    .filter(d => !from || d.distance_km == null || d.distance_km <= q.radius_km * 1.5);
  remember(cacheKey, doctors);
  return { ok: true, source: "google", doctors };
}

function remember(key: string, doctors: Doctor[], broadened = false) {
  cache.set(key, { at: Date.now(), doctors, broadened });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
}

type Query = { specialty: string; lat?: number | undefined; lng?: number | undefined; place?: string | undefined; radius_km: number };

export async function searchDoctors(q: Query, fetcher: typeof fetch = fetch): Promise<FindDoctorsResult> {
  if (process.env["GOOGLE_MAPS_API_KEY"]?.trim()) return searchGoogle(q, fetcher);
  if (process.env["GEOAPIFY_API_KEY"]?.trim()) return searchGeoapify(q, fetcher);
  return { ok: false, not_configured: true, error: "Doctor search isn't set up yet." };
}

// ---------- Geoapify (OpenStreetMap data) ----------

const GEOAPIFY = "https://api.geoapify.com";
type GeoFeature = { properties?: {
  place_id?: string; name?: string; formatted?: string; address_line2?: string; lat?: number; lon?: number; categories?: string[];
  website?: string; contact?: { phone?: string }; datasource?: { raw?: { phone?: string; "contact:phone"?: string; website?: string; "healthcare:speciality"?: string } };
} };

const SPECIALITY_LABEL: Record<string, string> = { otolaryngology: "ENT", general: "General practice", paediatrics: "Paediatrics", gynaecology: "Gynaecology", orthopaedics: "Orthopaedics" };
const title = (s: string) => s.replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
function geoType(categories: string[] = [], raw?: string): string | null {
  const special = categories.map(c => c.match(/^healthcare\.clinic_or_praxis\.(.+)$/)?.[1]).find(Boolean);
  if (special) return `${SPECIALITY_LABEL[special] ?? title(special)} clinic`;
  if (raw) return title(raw.split(";")[0]!.trim());
  if (categories.includes("healthcare.hospital")) return "Hospital";
  if (categories.some(c => c.startsWith("healthcare.clinic_or_praxis"))) return "Clinic";
  return null;
}
const web = (u?: string) => u ? (/^https?:\/\//i.test(u) ? u : /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u) ? `https://${u}` : null) : null;

/** OpenStreetMap values come in any shape (numbers, lists); turn them into trimmed text or null. */
const text = (v: unknown): string | null => {
  const t = typeof v === "string" ? v : typeof v === "number" ? String(v) : Array.isArray(v) ? v.filter(x => typeof x === "string" || typeof x === "number").join(";") : "";
  return t.trim() || null;
};
const num = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;

/** term: the doctor being searched for; places clearly meant for something else come back null. */
export function geoToDoctor(f: GeoFeature, from: { lat: number; lng: number }, term: string = GENERAL_TERM): Doctor | null {
  const p = f?.properties;
  const id = text(p?.place_id), name = text(p?.name), lat = num(p?.lat), lon = num(p?.lon);
  if (!p || !id || !name || lat == null || lon == null) return null;
  const raw = (p.datasource?.raw ?? {}) as Record<string, unknown>;
  const phone = text(p.contact?.phone) ?? text(raw["phone"]) ?? text(raw["contact:phone"]);
  const categories = Array.isArray(p.categories) ? p.categories.filter((c): c is string => typeof c === "string") : [];
  const speciality = text(raw["healthcare:speciality"]);
  const match = classify(term, { name, speciality, categories });
  if (match === "other") return null;
  return {
    match,
    id, name, address: text(p.formatted) ?? text(p.address_line2),
    type: geoType(categories, speciality ?? undefined),
    rating: null, reviews: 0, distance_km: distanceKm(from, { lat, lng: lon }), open_now: null,
    phone: phone ? phone.split(/[;,]/)[0]!.trim() : null,
    maps_url: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}`,
    website: web(text(p.website) ?? text(raw["website"]) ?? undefined),
  };
}

async function getJson(fetcher: typeof fetch, url: string): Promise<{ ok: true; json: unknown } | { ok: false; status: number | "network" }> {
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) {
      const reason = await res.text().catch(() => "");
      console.error("[doctors] geoapify request failed", { status: res.status, reason: reason.slice(0, 300) });
      return { ok: false, status: res.status };
    }
    return { ok: true, json: await res.json() };
  } catch { return { ok: false, status: "network" }; }
}

/** A typed place (pin code, area, city) to coordinates. Six digits are read as an Indian pin code. */
async function geocode(place: string, key: string, fetcher: typeof fetch): Promise<{ lat: number; lng: number } | null> {
  const pin = /^\d{6}$/.test(place);
  const params = new URLSearchParams({ text: pin ? `${place}, India` : place, format: "json", limit: "1", apiKey: key, ...(pin ? { type: "postcode", filter: "countrycode:in" } : {}) });
  const r = await getJson(fetcher, `${GEOAPIFY}/v1/geocode/search?${params}`);
  if (!r.ok) return null;
  const hit = (r.json as { results?: { lat?: number; lon?: number }[] }).results?.[0];
  return hit?.lat != null && hit.lon != null ? { lat: hit.lat, lng: hit.lon } : null;
}

async function searchGeoapify(q: Query, fetcher: typeof fetch): Promise<FindDoctorsResult> {
  const key = process.env["GEOAPIFY_API_KEY"]!.trim();
  const cacheKey = JSON.stringify(["geoapify", q.specialty.toLowerCase(), q.lat != null && q.lng != null ? [q.lat.toFixed(2), q.lng.toFixed(2)] : q.place?.toLowerCase(), q.radius_km]);
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return { ok: true, source: "geoapify", doctors: hit.doctors, ...(hit.broadened ? { broadened: true } : {}) };

  const from = q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : await geocode(q.place ?? "", key, fetcher);
  if (!from) return { ok: false, error: "We couldn't find that place. Check the pin code or try your area and city." };

  // One search for every clinic and hospital nearby; each place is then sorted for the chosen doctor in code,
  // because the free map data rarely tags a clinic's speciality.
  const params = new URLSearchParams({
    categories: "healthcare.clinic_or_praxis,healthcare.hospital", filter: `circle:${from.lng},${from.lat},${q.radius_km * 1000}`,
    bias: `proximity:${from.lng},${from.lat}`, limit: "150", apiKey: key,
  });
  const r = await getJson(fetcher, `${GEOAPIFY}/v2/places?${params}`);
  if (!r.ok) return { ok: false, error: r.status === 429 ? "Too many searches right now. Please try again in a minute." : r.status === 401 || r.status === 403 ? "Doctor search isn't set up correctly." : "The doctor search didn't work. Please try again later." };
  const places = ((r.json as { features?: GeoFeature[] }).features ?? []).map(f => geoToDoctor(f, from, q.specialty)).filter((d): d is Doctor => !!d);
  const general = q.specialty === GENERAL_TERM;
  const specialists = places.filter(d => d.match === "specialist");
  const hospitals = places.filter(d => d.match === "hospital");
  // A specialist search shows places listed for that doctor plus hospitals; general clinics only if there's nothing else.
  const doctors = general ? places : specialists.length || hospitals.length ? [...specialists, ...hospitals] : places;
  const broadened = !general && specialists.length === 0;
  remember(cacheKey, doctors, broadened);
  return { ok: true, source: "geoapify", doctors, ...(broadened ? { broadened: true } : {}) };
}
