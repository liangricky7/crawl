import Constants from 'expo-constants';
import type { LatLng } from 'react-native-maps';
import { Area, covers, inArea } from './geo';
import { token } from './auth';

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
      headers: { 'Content-Type': 'application/json', ...auth() },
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
// Session cache of past searches (gone on app reload). A search whose area fits inside an earlier one with the
// same filters reuses those places and only asks for fresh travel minutes, so no Google call.
const searches: { key: string; area: Shape[]; places: Place[] }[] = [];
const keyOf = (o: Opts) => JSON.stringify([o.query?.trim().toLowerCase() ?? '', [...(o.categories ?? [])].sort(), [...(o.prices ?? [])].sort()]);

async function cached(origin: LatLng, minutes: number, modes: Mode[], area: Shape[] | null, key: string) {
  const hit = area?.length && searches.find(e => e.key === key && covers(e.area, area));
  if (!hit) return null;
  const now = new Date().toISOString();
  const inside = hit.places.filter(p => inArea(p.location, area) && (!p.closesAt || p.closesAt > now));
  if (!inside.length) return [];
  const { minutes: times } = await post<{ minutes: Record<string, Place['minutes']> }>('/places/times', {
    ...trip(origin, minutes, modes),
    places: inside.map(p => ({ id: p.id, lat: p.location.latitude, lng: p.location.longitude })),
  });
  const best = (p: Place) => Math.min(...Object.values(p.minutes));
  return inside.filter(p => times[p.id]).map(p => ({ ...p, minutes: times[p.id] })).sort((a, b) => best(a) - best(b));
}

// area = the reachable area on screen for these inputs, or null if it isn't loaded yet (skips the cache)
export async function searchPlaces(origin: LatLng, minutes: number, modes: Mode[], area: Shape[] | null, opts: Opts) {
  const key = keyOf(opts);
  let places = await cached(origin, minutes, modes, area, key);
  if (!places) {
    places = (await post<{ places: Place[] }>('/places/search', { ...trip(origin, minutes, modes), ...opts })).places;
    if (area?.length) searches.push({ key, area, places });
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
  const run = fetching.get(id) ?? fetch(`${API_URL}/places/${encodeURIComponent(id)}`, { headers: auth() })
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
