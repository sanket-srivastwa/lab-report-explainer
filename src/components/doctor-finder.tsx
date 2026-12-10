import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Clock, ExternalLink, Loader2, LocateFixed, MapPin, Phone, Search, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ImmersiveShell } from "@/components/immersive-shell";
import { findDoctors } from "@/lib/doctors.functions";
import { arrange, RADIUS_KM, SORT_LABEL, type Doctor, type DoctorFilters, type DoctorSource, type SortBy } from "@/lib/doctors";

type Where = { kind: "coords"; lat: number; lng: number } | { kind: "place"; place: string };
const chip = (on: boolean) => `rounded-full border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${on ? "border-primary bg-primary/20 text-foreground" : "border-white/15 bg-white/[0.04] text-muted-foreground hover:border-white/35"}`;

/** Full-screen list of real doctors near the user (Google Places), with sorting and filters. */
export function DoctorFinder({ specialties, onClose }: { specialties: string[]; onClose: () => void }) {
  const search = useServerFn(findDoctors);
  const [specialty, setSpecialty] = useState(specialties[0] ?? "General physician");
  const [where, setWhere] = useState<Where | null>(null);
  const [placeText, setPlaceText] = useState("");
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [radius, setRadius] = useState<number>(10);
  const [filters, setFilters] = useState<DoctorFilters>({ sort: "top_rated", openNow: false, minRating: 0 });
  const [doctors, setDoctors] = useState<Doctor[] | null>(null);
  const [source, setSource] = useState<DoctorSource | null>(null);
  const [broadened, setBroadened] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function locate() {
    if (!("geolocation" in navigator)) { setLocError("Your browser can't share your location. Type your area instead."); return; }
    setLocating(true); setLocError(null);
    navigator.geolocation.getCurrentPosition(
      p => { setLocating(false); setWhere({ kind: "coords", lat: p.coords.latitude, lng: p.coords.longitude }); },
      () => { setLocating(false); setLocError("We couldn't get your location. Type your area or city instead."); },
      { timeout: 10_000, maximumAge: 300_000 },
    );
  }

  useEffect(() => {
    if (!where) return;
    let live = true;
    setLoading(true); setError(null);
    search({ data: { specialty, radius_km: radius, ...(where.kind === "coords" ? { lat: where.lat, lng: where.lng } : { place: where.place }) } })
      .then(r => {
        if (!live) return;
        if (!r.ok) { setDoctors(null); setError(r.error); return; }
        setDoctors(r.doctors); setSource(r.source); setBroadened(!!r.broadened);
        // Without ratings (free OpenStreetMap data), nearest is the only useful order.
        if (r.source !== "google") setFilters(f => ({ ...f, sort: "nearest", minRating: 0 }));
      })
      .catch(() => { if (live) { setDoctors(null); setError("The doctor search didn't work. Please try again."); } })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [where, specialty, radius, search]);

  const shown = useMemo(() => doctors ? arrange(doctors, filters) : [], [doctors, filters]);
  const byCoords = where?.kind === "coords";
  const hasRatings = source === "google";
  const hasDistance = !!doctors?.some(d => d.distance_km != null);
  const hasHours = !!doctors?.some(d => d.open_now != null);
  const sorts = (Object.keys(SORT_LABEL) as SortBy[]).filter(k => k === "nearest" ? hasDistance || byCoords : hasRatings);

  const locationStep = <div className="space-y-6 text-center">
    <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/15 shadow-[0_0_50px_-10px] shadow-primary"><MapPin className="size-8 text-primary" aria-hidden /></div>
    <div className="space-y-2"><h2 className="text-3xl font-semibold tracking-tight">Find a {specialty.toLowerCase()} near you</h2>
      <p className="text-muted-foreground">Your location is used only for this search and isn't saved.</p></div>
    <Button size="lg" className="h-12 rounded-full px-8" onClick={locate} disabled={locating}>{locating ? <Loader2 className="animate-spin" aria-hidden /> : <LocateFixed aria-hidden />}Use my location</Button>
    <form className="mx-auto flex max-w-md gap-2" onSubmit={e => { e.preventDefault(); if (placeText.trim().length >= 2) setWhere({ kind: "place", place: placeText.trim() }); }}>
      <label htmlFor="doc-place" className="sr-only">Your pin code, area or city</label>
      <Input id="doc-place" placeholder="Or type your pin code, area or city" maxLength={80} value={placeText} onChange={e => setPlaceText(e.target.value)} className="h-12 rounded-full border-white/15 bg-white/[0.04] px-5" />
      <Button type="submit" variant="outline" size="lg" className="h-12 rounded-full" disabled={placeText.trim().length < 2}><Search aria-hidden />Search</Button>
    </form>
    {locError && <p role="alert" className="text-destructive">{locError}</p>}
  </div>;

  const results = <div className="space-y-5">
    <div className="space-y-1">
      <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{specialty}s {byCoords ? `within ${radius} km` : `near ${where?.kind === "place" ? where.place : ""}`}</h2>
      <button type="button" className="text-sm text-primary underline-offset-4 hover:underline" onClick={() => { setWhere(null); setDoctors(null); setError(null); }}>Change location</button>
    </div>

    {specialties.length > 1 && <div role="group" aria-label="Type of doctor" className="flex flex-wrap gap-2">{specialties.map(s => <button key={s} type="button" aria-pressed={s === specialty} className={chip(s === specialty)} onClick={() => setSpecialty(s)}>{s}</button>)}</div>}

    {sorts.length > 1 && <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">Sort:</span>
      <div role="radiogroup" aria-label="Sort by" className="flex flex-wrap gap-2">{sorts.map(k =>
        <button key={k} type="button" role="radio" aria-checked={filters.sort === k} className={chip(filters.sort === k)} onClick={() => setFilters(f => ({ ...f, sort: k }))}>{SORT_LABEL[k]}</button>)}</div>
    </div>}
    <div className="flex flex-wrap items-center gap-2">
      {hasRatings && <button type="button" aria-pressed={filters.minRating >= 4} className={chip(filters.minRating >= 4)} onClick={() => setFilters(f => ({ ...f, minRating: f.minRating >= 4 ? 0 : 4 }))}><Star className="mr-1 inline size-3.5" aria-hidden />4.0 and above</button>}
      {(hasHours || filters.openNow) && <button type="button" aria-pressed={filters.openNow} className={chip(filters.openNow)} onClick={() => setFilters(f => ({ ...f, openNow: !f.openNow }))}><Clock className="mr-1 inline size-3.5" aria-hidden />Open now</button>}
      {(byCoords || hasDistance) && <div role="radiogroup" aria-label="Distance" className="flex gap-2">{RADIUS_KM.map(r => <button key={r} type="button" role="radio" aria-checked={radius === r} className={chip(radius === r)} onClick={() => setRadius(r)}>{r} km</button>)}</div>}
    </div>

    {!loading && !error && broadened && <p className="rounded-xl border border-white/12 bg-white/[0.04] p-3 text-sm text-muted-foreground">No clinic nearby is listed for a {specialty.toLowerCase()}. These hospitals may have one; call ahead to check. Try a wider distance to find a specialist clinic.</p>}
    {loading ? <p role="status" className="flex items-center gap-2 py-10 text-muted-foreground"><Loader2 className="size-5 animate-spin text-primary" aria-hidden />Finding doctors near you…</p>
      : error ? <p role="alert" className="py-6 text-destructive">{error}</p>
      : doctors && shown.length === 0 ? <p className="py-6 text-muted-foreground">{doctors.length ? "No one matches these filters. Try turning one off." : "We didn't find any. Try a wider distance or a general physician."}</p>
      : <ol className="space-y-3">{shown.map((d, i) => <li key={d.id} className="animate-emerge rounded-2xl border border-white/12 bg-white/[0.04] p-5" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-lg font-semibold">{d.name}</p>
            {d.type && <p className="text-sm text-primary">{d.type}</p>}
            {d.match === "specialist" && specialty !== "General physician" && <p className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-medium text-primary"><Check className="size-3.5" aria-hidden />Listed for {specialty.toLowerCase()}s</p>}
            {d.match === "hospital" && specialty !== "General physician" && <p className="text-xs text-muted-foreground">Hospital: call to check for a {specialty.toLowerCase()}</p>}
            {d.address && <p className="text-sm text-muted-foreground">{d.address}</p>}
          </div>
          <div className="shrink-0 text-right">
            {!hasRatings ? null : d.rating != null ? <p className="flex items-center justify-end gap-1 font-semibold"><Star className="size-4 fill-amber-400 text-amber-400" aria-hidden />{d.rating.toFixed(1)}<span className="font-normal text-muted-foreground">({d.reviews.toLocaleString()})</span></p> : <p className="text-sm text-muted-foreground">No ratings yet</p>}
            {d.distance_km != null && <p className="text-sm text-muted-foreground">{d.distance_km} km away</p>}
            {d.open_now != null && <p className={`text-sm ${d.open_now ? "text-status-green-fg" : "text-muted-foreground"}`}>{d.open_now ? "Open now" : "Closed now"}</p>}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {d.phone && <Button asChild size="sm" variant="outline" className="rounded-full"><a href={`tel:${d.phone.replace(/[^\d+]/g, "")}`}><Phone aria-hidden />{d.phone}</a></Button>}
          {d.maps_url && <Button asChild size="sm" variant="outline" className="rounded-full"><a href={d.maps_url} target="_blank" rel="noopener noreferrer"><MapPin aria-hidden />{hasRatings ? "Directions and reviews" : "Show on map"}</a></Button>}
          {d.website && <Button asChild size="sm" variant="ghost" className="rounded-full"><a href={d.website} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden />Website</a></Button>}
        </div>
      </li>)}</ol>}
  </div>;

  return <ImmersiveShell title="Find a doctor" stepKey={where ? "results" : "where"} onClose={onClose} closeLabel="Close doctor search"
    footer={<p className="text-center text-xs text-muted-foreground">{source === "geoapify" ? <>Listings from <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>, powered by <a className="underline" href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">Geoapify</a>. They may be incomplete.</> : source === "google" ? "Listings, ratings and reviews come from Google Maps." : ""} We don't check doctors' qualifications or recommend anyone; confirm details with the clinic.</p>}>
    {where ? results : locationStep}
  </ImmersiveShell>;
}
