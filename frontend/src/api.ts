import Constants from 'expo-constants';
import type { LatLng } from 'react-native-maps';
import type { Area } from './geo';
import { supabase, token } from './auth';

export type Mode = 'walk' | 'bike' | 'bus' | 'car';
export type Shape = Area[number];
export type Category = 'restaurants' | 'bars' | 'cafes' | 'dessert';
export type Place = {
  id: string;
  name: string;
  category: string | null;
  price: number | null; // 0–3, Google priceLevel (very expensive folds into 3)
  location: LatLng;
  closesAt: string | null; // ISO; null = open 24h
  utcOffset: number | null; // the place's, in minutes; null = unknown, so the phone's zone is used
  closed: boolean; // only saved places can be closed; search returns open ones
  hours: string[];
  address: string | null;
  photos: { name: string; author: string | null }[];
  minutes: Partial<Record<Mode, number>>; // empty if the travel-time lookup failed
};

// In dev, reach the backend on the same machine that serves the JS bundle.
const devHost = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? `http://${devHost}:3000`;

// Places seen this session (searches + saved places tapped open), so the place page and lists can show them
// without a billed Details call. Gone on app reload.
export const placeCache = new Map<string, Place>();

const auth = () => (token ? { Authorization: `Bearer ${token}` } : undefined);
// for calls: getSession refreshes an expired token first (after a long background, `token` can be stale until the
// auto-refresh catches up, and the first call would get a 401). <Image> headers can't wait, so photos keep auth().
const freshAuth = async () => {
  const t = (await supabase.auth.getSession()).data.session?.access_token;
  return t ? { Authorization: `Bearer ${t}` } : undefined;
};

// an <Image> source; photos need sign-in like search
export const photo = (name: string, w: number) =>
  ({ uri: `${API_URL}/places/photo?name=${encodeURIComponent(name)}&w=${w}`, headers: auth() });

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  // own controller so a stalled request fails (shows an error) instead of spinning forever;
  // the caller's signal still cancels it when inputs change
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  signal?.addEventListener('abort', () => ctrl.abort());
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await freshAuth()) },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    // a 429's message is for people ("Daily search limit reached. Try again tomorrow.", "retry in 1 hour")
    if (!res.ok) throw Object.assign(new Error(`${path} ${res.status}`), { limit: res.status === 429 && (await res.json()).message });
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const trip = (o: LatLng, minutes: number, modes: Mode[]) => ({ lat: o.latitude, lng: o.longitude, minutes, modes });

export async function fetchIsochrone(origin: LatLng, minutes: number, modes: Mode[], signal?: AbortSignal) {
  return (await post<{ shapes: Shape[] }>('/isochrone', trip(origin, minutes, modes), signal)).shapes;
}

type Opts = { query?: string; categories?: Category[]; prices?: number[] };
// Session cache of past searches. Only the exact same area (same start, time and modes) with the same filters
// reuses one, for 15 minutes: an area inside a bigger one looked "covered", but a search only gets Google's top
// 20 per tile, so a dense smaller area showed a handful of spots where dozens are open.
const searches: { key: string; area: Shape[]; places: Place[]; at: number }[] = [];
const keyOf = (o: Opts) => JSON.stringify([o.query?.trim().toLowerCase() ?? '', [...(o.categories ?? [])].sort(), [...(o.prices ?? [])].sort()]);
supabase.auth.onAuthStateChange(e => { if (e === 'SIGNED_OUT') { placeCache.clear(); searches.length = 0; } }); // next account starts fresh

// area = the reachable area on screen for these inputs, or null if it isn't loaded yet (skips the cache)
export async function searchPlaces(origin: LatLng, minutes: number, modes: Mode[], area: Shape[] | null, opts: Opts) {
  const key = keyOf(opts);
  const now = new Date().toISOString();
  const hit = area && searches.findLast(e => e.key === key && e.area === area && Date.now() - e.at < 15 * 60_000);
  let places = hit && hit.places.filter(p => !p.closesAt || p.closesAt > now); // minus any that closed since
  if (!places) {
    places = (await post<{ places: Place[] }>('/places/search', { ...trip(origin, minutes, modes), ...opts })).places;
    if (area?.length) searches.push({ key, area, places, at: Date.now() });
  }
  // older places stay for My Lists, minus travel minutes, which were from another origin
  for (const [id, p] of placeCache) placeCache.set(id, { ...p, minutes: {} });
  for (const p of places) placeCache.set(p.id, p);
  return places;
}

// one saved place that isn't in placeCache; a billed Details call, so only on tap.
// Calls already in flight are shared, so a double tap pays once. A failure carries the HTTP status (404 = Google dropped it).
const fetching = new Map<string, Promise<Place>>();
export function fetchPlace(id: string): Promise<Place> {
  const run = fetching.get(id) ?? freshAuth().then(headers => fetch(`${API_URL}/places/${encodeURIComponent(id)}`, { headers }))
    .then(async res => {
      if (!res.ok) throw Object.assign(new Error(`/places/${id} ${res.status}`), { status: res.status });
      const p: Place = await res.json();
      placeCache.set(id, p);
      return p;
    })
    .finally(() => fetching.delete(id));
  fetching.set(id, run);
  return run;
}
