import { afterEach, describe, expect, it, vi } from "vitest";
import { arrange, classify, distanceKm, findDoctorsSchema, score, specialtiesIn, type Doctor } from "@/lib/doctors";
import { geoToDoctor, searchDoctors, toDoctor } from "@/lib/doctors.server";

const doc = (over: Partial<Doctor>): Doctor => ({ id: "x", name: "Dr X", address: null, type: null, rating: null, reviews: 0, distance_km: null, open_now: null, phone: null, maps_url: null, website: null, ...over });

describe("specialtiesIn", () => {
  it("finds the specialists named in the advice and always offers a general physician", () => {
    expect(specialtiesIn("A haematologist, or your GP first")).toEqual(["Haematologist", "General physician"]);
    expect(specialtiesIn("An endocrinologist for thyroid; a gastroenterologist if pain continues")).toEqual(["Endocrinologist", "Gastroenterologist", "General physician"]);
    expect(specialtiesIn(null)).toEqual(["General physician"]);
    // Insights lists several specialists; all of them become choices.
    expect(specialtiesIn("General physician or cardiologist; Endocrinologist or diabetologist; Endocrinologist; General physician or haematologist; Nephrologist"))
      .toEqual(["Haematologist", "Cardiologist", "Endocrinologist", "Nephrologist", "General physician"]);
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
  it("says when no key is set, without calling anyone", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "");
    vi.stubEnv("GEOAPIFY_API_KEY", "");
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
    expect(r).toMatchObject({ ok: true, source: "google", doctors: [{ id: "p1", name: "Heart Care Clinic", rating: 4.6, reviews: 210, open_now: true, website: null }] });
    if (r.ok) expect(r.doctors).toHaveLength(1);
  });
  it("drops places without a name", () => {
    expect(toDoctor({ id: "a" }, null)).toBeNull();
  });

  it("uses Geoapify when there is no Google key: pin code to coordinates, one search, then only places that fit the doctor", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "");
    vi.stubEnv("GEOAPIFY_API_KEY", "geo-key");
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const urls: string[] = [];
    const place = (id: string, name: string, km: number, categories: string[], extra = {}) => ({ properties: { place_id: id, name, lat: 12.9352 + km / 111, lon: 77.6245, categories, ...extra } });
    const f = vi.fn(async (url: string) => {
      urls.push(url);
      if (url.includes("/geocode/")) return new Response(JSON.stringify({ results: [{ lat: 12.9352, lon: 77.6245 }] }));
      return new Response(JSON.stringify({ features: [
        place("eye", "Vasan Eye Care", 0.5, ["healthcare", "healthcare.hospital"]),
        place("gp", "City Clinic", 0.8, ["healthcare.clinic_or_praxis"], { contact: { phone: "+91 80 1234 5678" }, website: "cityclinic.in" }),
        place("hosp", "Sakra Multispeciality Hospital", 2, ["healthcare.hospital"]),
        place("heart", "Heart Care Centre", 3, ["healthcare.clinic_or_praxis"]),
        place("dent", "Smile Dental", 0.3, ["healthcare.dentist"]),
        { properties: { place_id: "noname", lat: 12.94, lon: 77.62 } },
      ] }));
    });
    const r = await searchDoctors({ specialty: "Cardiologist", place: "560034", radius_km: 10 }, f as unknown as typeof fetch);
    expect(urls[0]).toContain("type=postcode");
    expect(urls[0]).toContain("countrycode%3Ain");
    expect(urls[1]).toContain("categories=healthcare.clinic_or_praxis%2Chealthcare.hospital");
    expect(urls).toHaveLength(2);
    expect(r.ok && r.doctors.map(d => [d.id, d.match])).toEqual([["heart", "specialist"], ["hosp", "hospital"]]);
    expect(r).toMatchObject({ ok: true, source: "geoapify" });
    expect(r.ok && r.broadened).toBeFalsy();

    const gp = await searchDoctors({ specialty: "General physician", place: "560034", radius_km: 10 }, f as unknown as typeof fetch);
    expect(gp.ok && gp.doctors.map(d => d.id).sort()).toEqual(["gp", "hosp"]);
    expect(gp.ok && gp.doctors.find(d => d.id === "gp")).toMatchObject({ phone: "+91 80 1234 5678", website: "https://cityclinic.in", rating: null });
    expect(JSON.stringify(err.mock.calls)).not.toContain("geo-key");
    err.mockRestore();
  });
  it("reports an unknown place", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "");
    vi.stubEnv("GEOAPIFY_API_KEY", "geo-key");
    const f = vi.fn(async () => new Response(JSON.stringify({ results: [] })));
    expect(await searchDoctors({ specialty: "Cardiologist", place: "nowhere-xyz", radius_km: 5 }, f as unknown as typeof fetch)).toMatchObject({ ok: false });
  });
  it("copes with numbers and lists where text is expected", () => {
    const d = geoToDoctor({ properties: { place_id: "n", name: "Care Clinic", lat: 12.9, lon: 77.6, contact: { phone: 918012345678 as unknown as string }, datasource: { raw: { website: ["care.in"] as unknown as string } } } }, { lat: 12.9, lng: 77.6 });
    expect(d).toMatchObject({ phone: "918012345678", website: "https://care.in" });
    expect(geoToDoctor({ properties: { place_id: "x", name: 42 as unknown as string, lat: 1, lon: 1 } }, { lat: 1, lng: 1 })?.name).toBe("42");
  });
  it("keeps other specialities out of a search", () => {
    expect(classify("Cardiologist", { name: "Narayana Nethralaya", categories: ["healthcare.hospital"] })).toBe("other");
    expect(classify("Cardiologist", { name: "Apollo Hospital", categories: ["healthcare.hospital"] })).toBe("hospital");
    expect(classify("Cardiologist", { name: "Dr Rao's Clinic", categories: ["healthcare.clinic_or_praxis.cardiology"] })).toBe("specialist");
    expect(classify("Cardiologist", { name: "Skin & Hair Clinic", categories: ["healthcare.clinic_or_praxis"] })).toBe("other");
    expect(classify("Ophthalmologist", { name: "Vasan Eye Care", categories: ["healthcare.hospital"] })).toBe("specialist");
    expect(classify("General physician", { name: "Family Clinic", categories: ["healthcare.clinic_or_praxis"] })).toBe("general");
    expect(classify("General physician", { name: "City Diagnostics", categories: ["healthcare.clinic_or_praxis"] })).toBe("other");
  });
  it("lists places for the chosen doctor first", () => {
    const list = [doc({ id: "h", match: "hospital", distance_km: 1 }), doc({ id: "s", match: "specialist", distance_km: 5 })];
    expect(arrange(list, { sort: "nearest", openNow: false, minRating: 0 }).map(d => d.id)).toEqual(["s", "h"]);
  });
  it("labels specialist clinics", () => {
    expect(geoToDoctor({ properties: { place_id: "a", name: "Heart Centre", lat: 1, lon: 1, categories: ["healthcare.clinic_or_praxis.cardiology"] } }, { lat: 1, lng: 1 }, "Cardiologist")?.type).toBe("Cardiology clinic");
  });
});
