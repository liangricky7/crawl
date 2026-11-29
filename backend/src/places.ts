import { Mode, Point, TRAVELTIME_TYPE, fetchIsochrone, travelTime } from './isochrone';

type Area = { coordinates: Point[]; holes: Point[][] }[];
type Rect = { low: Point; high: Point };

export const CATEGORIES = { restaurants: 'restaurant', bars: 'bar', cafes: 'cafe', dessert: 'dessert_shop' } as const;
export type Category = keyof typeof CATEGORIES;
const PRICE_LEVELS: Record<number, string[]> = {
  1: ['PRICE_LEVEL_INEXPENSIVE'],
  2: ['PRICE_LEVEL_MODERATE'],
  3: ['PRICE_LEVEL_EXPENSIVE', 'PRICE_LEVEL_VERY_EXPENSIVE'],
};
const PRICE_NUM: Record<string, number> = {
  PRICE_LEVEL_FREE: 0, PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2, PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 3, // app's scale tops out at $$$
};

// The field mask picks the billing SKU, so it lives here and nowhere else.
// priceLevel + currentOpeningHours make this Text Search Enterprise ($35/1000, 1000 free/month);
// address and photos ride along at no extra cost, which is why the place page needs no Details call.
const FIELD_MASK = [
  'places.id', 'places.displayName', 'places.location', 'places.primaryTypeDisplayName',
  'places.priceLevel', 'places.currentOpeningHours', 'places.formattedAddress', 'places.photos',
].join(',');

const TARGET = 20;
// At most 4 Text Search calls per search (≈ 4 × $0.035 = $0.14): 2×2 tiles for one category, or one call per category.
// v3: revisit cost once usage passes the 1000 free Enterprise calls/month (fewer tiles, cache results, or drop fields)

// ray casting; fine for city-sized rings that don't cross the antimeridian
function inside(p: Point, ring: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.latitude > p.latitude) !== (b.latitude > p.latitude) &&
        p.longitude < ((b.longitude - a.longitude) * (p.latitude - a.latitude)) / (b.latitude - a.latitude) + a.longitude) hit = !hit;
  }
  return hit;
}

export const inArea = (p: Point, area: Area) =>
  area.some(s => inside(p, s.coordinates) && !s.holes.some(h => inside(p, h)));

// grid×grid tiles over the area's bounding box, only those touching the area, nearest to origin first.
// Few big tiles so the whole area gets searched, not just the blocks by the origin
// (small tiles spent every call on empty blocks near home while the restaurants were farther out).
// ponytail: "touching" = a corner/center inside the area or an area vertex inside the tile; a thin
// sliver crossing a tile edge-to-edge can be missed, which only loses a few edge places.
export function tiles(origin: Point, area: Area, grid: number): Rect[] {
  const pts = area.flatMap(s => s.coordinates);
  const lats = pts.map(p => p.latitude), lngs = pts.map(p => p.longitude);
  const s = Math.min(...lats), n = Math.max(...lats), w = Math.min(...lngs), e = Math.max(...lngs);
  const dLat = (n - s) / grid, dLng = (e - w) / grid;
  const cos = Math.cos((origin.latitude * Math.PI) / 180); // only for sorting by distance

  const out: { rect: Rect; d: number }[] = [];
  for (let i = 0; i < grid; i++) {
    for (let j = 0; j < grid; j++) {
      const low = { latitude: s + i * dLat, longitude: w + j * dLng };
      const high = { latitude: s + (i + 1) * dLat, longitude: w + (j + 1) * dLng };
      const c = { latitude: (low.latitude + high.latitude) / 2, longitude: (low.longitude + high.longitude) / 2 };
      const samples = [c, low, high, { latitude: low.latitude, longitude: high.longitude }, { latitude: high.latitude, longitude: low.longitude }];
      const touches = samples.some(p => inArea(p, area)) || pts.some(p =>
        p.latitude >= low.latitude && p.latitude <= high.latitude && p.longitude >= low.longitude && p.longitude <= high.longitude);
      if (touches) out.push({ rect: { low, high }, d: Math.hypot(c.latitude - origin.latitude, (c.longitude - origin.longitude) * cos) });
    }
  }
  return out.sort((a, b) => a.d - b.d).map(t => t.rect);
}

export type SearchOpts = { query?: string; categories?: Category[]; prices?: number[] };

export function textSearchBody(rect: Rect, { query, category, prices }: { query?: string; category?: Category; prices?: number[] }) {
  return {
    // textQuery is required; with nothing typed, fall back to the category or a broad "what's next" query
    textQuery: query?.trim() || category || 'food and drink',
    pageSize: 20,
    openNow: true,
    locationRestriction: { rectangle: rect },
    ...(category && { includedType: CATEGORIES[category], strictTypeFiltering: true }),
    ...(prices?.length && { priceLevels: prices.flatMap(p => PRICE_LEVELS[p]) }),
  };
}

async function google(path: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`https://places.googleapis.com/v1/${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': process.env.GOOGLE_PLACES_API_KEY!, ...init.headers },
  });
  if (!res.ok) throw new Error(`Places ${path.split('?')[0]} ${res.status}: ${await res.text()}`);
  return res.json();
}

const textSearch = async (body: unknown): Promise<any[]> =>
  (await google('places:searchText', { method: 'POST', headers: { 'X-Goog-FieldMask': FIELD_MASK }, body: JSON.stringify(body) })).places ?? [];

// Photo bytes come from Google's CDN; we only resolve the keyless URL so the API key never reaches the app.
export const photoUrl = async (name: string, width: number): Promise<string> =>
  (await google(`${name}/media?maxWidthPx=${width}&skipHttpRedirect=true`)).photoUri;

export function toPlace(p: any) {
  return {
    id: p.id as string,
    name: p.displayName?.text as string,
    category: (p.primaryTypeDisplayName?.text ?? null) as string | null,
    price: (PRICE_NUM[p.priceLevel] ?? null) as number | null,
    location: p.location as Point,
    closesAt: (p.currentOpeningHours?.nextCloseTime ?? null) as string | null, // null = open 24h / unknown
    hours: (p.currentOpeningHours?.weekdayDescriptions ?? []) as string[],
    address: (p.formattedAddress ?? null) as string | null,
    // Google requires showing photo author attributions wherever the photo shows
    photos: ((p.photos ?? []) as any[]).slice(0, 3).map(ph => ({
      name: ph.name as string,
      author: (ph.authorAttributions?.[0]?.displayName ?? null) as string | null,
    })),
    minutes: {} as Partial<Record<Mode, number>>,
  };
}
export type Place = ReturnType<typeof toPlace>;

// Exact minutes per selected mode. Limit is 2× the search time so places right on the polygon edge
// (where the time-map shape is approximate) still get a number instead of vanishing.
export function timeFilterBody(origin: Point, places: Place[], minutes: number, modes: Mode[], now = new Date()) {
  return {
    locations: [
      { id: 'origin', coords: { lat: origin.latitude, lng: origin.longitude } },
      ...places.map(p => ({ id: p.id, coords: { lat: p.location.latitude, lng: p.location.longitude } })),
    ],
    departure_searches: [...new Set(modes)].map(m => ({
      id: m,
      departure_location_id: 'origin',
      arrival_location_ids: places.map(p => p.id),
      departure_time: now.toISOString(),
      travel_time: Math.min(minutes * 120, 14400),
      properties: ['travel_time'],
      transportation: { type: TRAVELTIME_TYPE[m] },
    })),
  };
}

export async function searchPlaces(origin: Point, minutes: number, modes: Mode[], opts: SearchOpts) {
  const area = await fetchIsochrone({ lat: origin.latitude, lng: origin.longitude }, minutes, modes);
  const found = new Map<string, Place>();
  const keep = (raws: any[]) => {
    for (const p of raws.map(toPlace)) if (p.location && inArea(p.location, area)) found.set(p.id, p);
  };
  // Text Search takes one includedType, so each category is its own call.
  // ponytail: each call returns Google's top 20, so a dense area can have more spots than we see; paging is the upgrade.
  const cats = opts.categories?.length ? opts.categories : [undefined];
  if (cats.length > 1) {
    // one whole-area call per category, all needed anyway, so run them together
    const bodies = tiles(origin, area, 1).flatMap(rect => cats.map(category => textSearchBody(rect, { ...opts, category })));
    (await Promise.all(bodies.map(textSearch))).forEach(keep);
  } else {
    // 2×2 tiles nearest first, one at a time so we stop (and stop paying) once there are enough
    for (const rect of tiles(origin, area, 2)) {
      keep(await textSearch(textSearchBody(rect, { ...opts, category: cats[0] })));
      if (found.size >= TARGET) break;
    }
  }
  const places = [...found.values()];
  if (!places.length) return [];

  let results;
  try {
    ({ results } = await travelTime('time-filter', timeFilterBody(origin, places, minutes, modes)));
  } catch (err) {
    console.error(err);
    return places.slice(0, TARGET); // Google already billed these; show them without minutes rather than fail
  }
  for (const r of results as { search_id: Mode; locations: { id: string; properties: { travel_time: number }[] }[] }[]) {
    for (const l of r.locations) {
      const p = found.get(l.id);
      if (p) p.minutes[r.search_id] = Math.round(l.properties[0].travel_time / 60);
    }
  }
  const fastest = (p: Place) => Math.min(...Object.values(p.minutes));
  // unreachable by every mode = only "inside" because the polygon is approximate; drop it
  return places.filter(p => Object.keys(p.minutes).length).sort((a, b) => fastest(a) - fastest(b)).slice(0, TARGET);
}
