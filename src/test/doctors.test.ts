import { afterEach, describe, expect, it, vi } from "vitest";
import { arrange, distanceKm, findDoctorsSchema, score, specialtiesIn, type Doctor } from "@/lib/doctors";
import { searchDoctors, toDoctor } from "@/lib/doctors.server";

const doc = (over: Partial<Doctor>): Doctor => ({ id: "x", name: "Dr X", address: null, type: null, rating: null, reviews: 0, distance_km: null, open_now: null, phone: null, maps_url: null, website: null, ...over });

describe("specialtiesIn", () => {
  it("finds the specialists named in the advice and always offers a general physician", () => {
    expect(specialtiesIn("A haematologist, or your GP first")).toEqual(["Haematologist", "General physician"]);
    expect(specialtiesIn("An endocrinologist for thyroid; a gastroenterologist if pain continues")).toEqual(["Endocrinologist", "Gastroenterologist", "General physician"]);
    expect(specialtiesIn(null)).toEqual(["General physician"]);
  });
});

describe("arrange", () => {
  const list = [
    doc({ id: "a", rating: 5, reviews: 1, distance_km: 2, open_now: false }),
    doc({ id: "b", rating: 4.7, reviews: 800, distance_km: 6, open_now: true }),
    doc({ id: "c", rating: 3.9, reviews: 50, distance_km: 1, open_now: true }),
  ];
  it("top rated weighs the number of ratings", () => {
    expect(score(list[1]!)).toBeGreaterThan(score(list[0]!));
    expect(arrange(list, { sort: "top_rated", openNow: false, minRating: 0 }).map(d => d.id)).toEqual(["b", "a", "c"]);
  });
  it("sorts by reviews or distance and filters", () => {
    expect(arrange(list, { sort: "most_reviewed", openNow: false, minRating: 0 }).map(d => d.id)).toEqual(["b", "c", "a"]);
    expect(arrange(list, { sort: "nearest", openNow: false, minRating: 0 }).map(d => d.id)).toEqual(["c", "a", "b"]);
    expect(arrange(list, { sort: "nearest", openNow: true, minRating: 4 }).map(d => d.id)).toEqual(["b"]);
  });
});

describe("input and distance", () => {
  it("needs coordinates or a place", () => {
    expect(findDoctorsSchema.safeParse({ specialty: "Cardiologist" }).success).toBe(false);
    expect(findDoctorsSchema.safeParse({ specialty: "Cardiologist", place: "Pune" }).success).toBe(true);
    expect(findDoctorsSchema.safeParse({ specialty: "Cardiologist", lat: 12.9, lng: 77.6, radius_km: 7 }).success).toBe(false);
  });
  it("measures distance in km", () => {
    expect(distanceKm({ lat: 12.9716, lng: 77.5946 }, { lat: 12.9352, lng: 77.6245 })).toBeCloseTo(5.2, 0);
  });
});

describe("searchDoctors", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("says when no Google key is set, without calling Google", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "");
    const f = vi.fn();
    expect(await searchDoctors({ specialty: "Cardiologist", place: "Pune", radius_km: 10 }, f)).toMatchObject({ ok: false, not_configured: true });
    expect(f).not.toHaveBeenCalled();
  });
  it("calls Places with the key in a header and maps the results", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "test-key");
    const f = vi.fn(async () => new Response(JSON.stringify({ places: [
      { id: "p1", displayName: { text: "Heart Care Clinic" }, location: { latitude: 12.935, longitude: 77.62 }, rating: 4.6, userRatingCount: 210, currentOpeningHours: { openNow: true }, googleMapsUri: "https://maps.google.com/?cid=1", websiteUri: "javascript:alert(1)" },
      { id: "far", displayName: { text: "Far away" }, location: { latitude: 19.07, longitude: 72.87 } },
    ] })));
    const r = await searchDoctors({ specialty: "Cardiologist", lat: 12.9716, lng: 77.5946, radius_km: 10 }, f as unknown as typeof fetch);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("places:searchText");
    expect((init.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe("test-key");
    expect(String(init.body)).not.toContain("test-key");
    expect(r).toMatchObject({ ok: true, doctors: [{ id: "p1", name: "Heart Care Clinic", rating: 4.6, reviews: 210, open_now: true, website: null }] });
    if (r.ok) expect(r.doctors).toHaveLength(1);
  });
  it("drops places without a name", () => {
    expect(toDoctor({ id: "a" }, null)).toBeNull();
  });
});
