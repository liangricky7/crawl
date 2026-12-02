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
// address, photos and business status ride along at no extra cost, which is why the place page needs no Details call after a search.
const FIELD_MASK = [
  'places.id', 'places.displayName', 'places.location', 'places.primaryTypeDisplayName',
  'places.priceLevel', 'places.currentOpeningHours', 'places.formattedAddress', 'places.photos', 'places.businessStatus',
].join(',');

// Text Search calls per search = 4 tiles × categories (≈ $0.14 per category, so up to $0.56 with all 4).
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

// grid×grid tiles over the area's bounding box, only those touching the area.
// ponytail: "touching" = a corner/center inside the area or an area vertex inside the tile; a thin
// sliver crossing a tile edge-to-edge can be missed, which only loses a few edge places.
export function tiles(area: Area, grid: number): Rect[] {
  const pts = area.flatMap(s => s.coordinates);
  const lats = pts.map(p => p.latitude), lngs = pts.map(p => p.longitude);
  const s = Math.min(...lats), n = Math.max(...lats), w = Math.min(...lngs), e = Math.max(...lngs);
  const dLat = (n - s) / grid, dLng = (e - w) / grid;

  const out: Rect[] = [];
  for (let i = 0; i < grid; i++) {
    for (let j = 0; j < grid; j++) {
      const low = { latitude: s + i * dLat, longitude: w + j * dLng };
      const high = { latitude: s + (i + 1) * dLat, longitude: w + (j + 1) * dLng };
      const c = { latitude: (low.latitude + high.latitude) / 2, longitude: (low.longitude + high.longitude) / 2 };
      const samples = [c, low, high, { latitude: low.latitude, longitude: high.longitude }, { latitude: high.latitude, longitude: low.longitude }];
      const touches = samples.some(p => inArea(p, area)) || pts.some(p =>
        p.latitude >= low.latitude && p.latitude <= high.latitude && p.longitude >= low.longitude && p.longitude <= high.longitude);
      if (touches) out.push({ low, high });
    }
  }
  return out;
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

// Every call here is billed, so all users together get GOOGLE_DAILY_CAP a day (default 300): a bug or a leaked
// account can't run up the bill. ponytail: in-memory, resets on restart; set Cloud Console quotas as the hard stop.
const cap = Number(process.env.GOOGLE_DAILY_CAP ?? 300);
let today = '', calls = 0;

async function google(path: string, init: RequestInit = {}): Promise<any> {
  const day = new Date().toDateString();
  if (day !== today) [today, calls] = [day, 0];
  if (++calls > cap) throw Object.assign(new Error('Daily search limit reached. Try again tomorrow.'), { statusCode: 429 });
  const res = await fetch(`https://places.googleapis.com/v1/${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': process.env.GOOGLE_PLACES_API_KEY!, ...init.headers },
    signal: AbortSignal.timeout(10_000),
  });
  // a 404 (e.g. a saved place ID Google has retired) passes through to the app, without Google's text; anything else is a 502
  if (res.status === 404) throw Object.assign(new Error('Place not found'), { statusCode: 404 });
  if (!res.ok) throw new Error(`Places ${path.split('?')[0]} ${res.status}: ${await res.text()}`);
  return res.json();
}

const textSearch = async (body: unknown): Promise<any[]> =>
  (await google('places:searchText', { method: 'POST', headers: { 'X-Goog-FieldMask': FIELD_MASK }, body: JSON.stringify(body) })).places ?? [];

// Photo bytes come from Google's CDN; we only resolve the keyless URL so the API key never reaches the app.
export async function photoUrl(name: string, width: number): Promise<string> {
  const { photoUri } = await google(`${name}/media?maxWidthPx=${width}&skipHttpRedirect=true`);
  if (!photoUri) throw new Error(`Places photo ${name}: no photoUri`);
  return photoUri;
}

// One place by ID, for saved places that aren't in this session's search results.
// Same fields as search, so Place Details Enterprise (~$20/1000, 1000 free/month); the app calls it only on tap.
export const placeDetails = async (id: string) =>
  toPlace(await google(`places/${id}`, { headers: { 'X-Goog-FieldMask': FIELD_MASK.replaceAll('places.', '') } }));

export function toPlace(p: any) {
  return {
    id: p.id as string,
    name: p.displayName?.text as string,
    category: (p.primaryTypeDisplayName?.text ?? null) as string | null,
    price: (PRICE_NUM[p.priceLevel] ?? null) as number | null,
    location: p.location as Point,
    closesAt: (p.currentOpeningHours?.nextCloseTime ?? null) as string | null, // null = open 24h / unknown
    // search only returns open places; a saved place may be closed now, or for good
    closed: p.currentOpeningHours?.openNow === false || (p.businessStatus ?? 'OPERATIONAL') !== 'OPERATIONAL',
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
type Located = Pick<Place, 'id' | 'location' | 'minutes'>;
export function timeFilterBody(origin: Point, places: Located[], minutes: number, modes: Mode[], now = new Date()) {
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
  // Every quarter of the area × every category (Text Search takes one includedType per call), all at once,
  // and every result kept: stopping early or cutting to the nearest 20 left far parts of big areas empty.
  // ponytail: each call returns Google's top 20, so dense quarters show only part of what's there;
  // v3 investigates a better scan (split dense tiles, paging).
  const cats = opts.categories?.length ? opts.categories : [undefined];
  const bodies = tiles(area, 2).flatMap(rect => cats.map(category => textSearchBody(rect, { ...opts, category })));
  // one failed tile keeps the others' results (already billed); all failing is an error
  const settled = await Promise.allSettled(bodies.map(textSearch));
  if (settled.length && settled.every(r => r.status === 'rejected')) throw settled[0].reason;
  settled.forEach(r => r.status === 'fulfilled' && keep(r.value));
  try {
    return await withMinutes(origin, [...found.values()], minutes, modes);
  } catch (err) {
    console.error(err);
    return [...found.values()]; // Google already billed these; show them without minutes rather than fail
  }
}

// Fills in exact minutes per mode, fastest first. Also serves the app's session cache (/places/times).
export async function withMinutes<T extends Located>(origin: Point, places: T[], minutes: number, modes: Mode[]): Promise<T[]> {
  if (!places.length) return [];
  const { results } = await travelTime('time-filter', timeFilterBody(origin, places, minutes, modes));
  const found = new Map(places.map(p => [p.id, p]));
  for (const r of results as { search_id: Mode; locations: { id: string; properties: { travel_time: number }[] }[] }[]) {
    for (const l of r.locations) {
      const p = found.get(l.id);
      if (p) p.minutes[r.search_id] = Math.round(l.properties[0].travel_time / 60);
    }
  }
  const fastest = (p: T) => Math.min(...Object.values(p.minutes));
  // unreachable by every mode = only "inside" because the polygon is approximate; drop it
  return places.filter(p => Object.keys(p.minutes).length).sort((a, b) => fastest(a) - fastest(b));
}
