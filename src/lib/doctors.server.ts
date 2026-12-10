import { distanceKm, type Doctor, type FindDoctorsResult } from "@/lib/doctors";

/**
 * Google Places (New) Text Search. Key: GOOGLE_MAPS_API_KEY (server-only, never sent to the browser).
 * Results are cached for 10 minutes per search to keep the bill down; location is rounded to ~1 km for the cache key
 * and is not stored anywhere.
 */
const FIELDS = ["places.id", "places.displayName", "places.formattedAddress", "places.location", "places.rating", "places.userRatingCount",
  "places.currentOpeningHours.openNow", "places.nationalPhoneNumber", "places.googleMapsUri", "places.websiteUri", "places.primaryTypeDisplayName"].join(",");
const TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; doctors: Doctor[] }>();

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

export async function searchDoctors(q: { specialty: string; lat?: number | undefined; lng?: number | undefined; place?: string | undefined; radius_km: number }, fetcher: typeof fetch = fetch): Promise<FindDoctorsResult> {
  const key = process.env["GOOGLE_MAPS_API_KEY"]?.trim();
  if (!key) return { ok: false, not_configured: true, error: "Doctor search isn't set up yet." };
  const from = q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : null;
  const cacheKey = JSON.stringify([q.specialty.toLowerCase(), from ? [q.lat!.toFixed(2), q.lng!.toFixed(2)] : q.place?.toLowerCase(), q.radius_km]);
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return { ok: true, doctors: hit.doctors };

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
  cache.set(cacheKey, { at: Date.now(), doctors });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return { ok: true, doctors };
}
