import Constants from 'expo-constants';
import type { LatLng } from 'react-native-maps';

export type Mode = 'walk' | 'bike' | 'bus' | 'car';
export type Shape = { coordinates: LatLng[]; holes: LatLng[][] };
export type Category = 'restaurants' | 'bars' | 'cafes' | 'dessert';
export type Place = {
  id: string;
  name: string;
  category: string | null;
  price: number | null; // 0–3, Google priceLevel (very expensive folds into 3)
  location: LatLng;
  closesAt: string | null; // ISO; null = open 24h
  hours: string[];
  address: string | null;
  photos: { name: string; author: string | null }[];
  minutes: Partial<Record<Mode, number>>; // empty if the travel-time lookup failed
};

// In dev, reach the backend on the same machine that serves the JS bundle.
const devHost = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? `http://${devHost}:3000`;

// Results from the last search, so the place page can open without a billed Details call.
export const placeCache = new Map<string, Place>();

export const photoUri = (name: string, w: number) => `${API_URL}/places/photo?name=${encodeURIComponent(name)}&w=${w}`;

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  // own controller so a stalled request fails (shows an error) instead of spinning forever;
  // the caller's signal still cancels it when inputs change
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  signal?.addEventListener('abort', () => ctrl.abort());
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`${path} ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const trip = (o: LatLng, minutes: number, modes: Mode[]) => ({ lat: o.latitude, lng: o.longitude, minutes, modes });

export async function fetchIsochrone(origin: LatLng, minutes: number, modes: Mode[], signal?: AbortSignal) {
  return (await post<{ shapes: Shape[] }>('/isochrone', trip(origin, minutes, modes), signal)).shapes;
}

export async function searchPlaces(
  origin: LatLng, minutes: number, modes: Mode[],
  opts: { query?: string; categories?: Category[]; prices?: number[] },
) {
  const { places } = await post<{ places: Place[] }>('/places/search', { ...trip(origin, minutes, modes), ...opts });
  placeCache.clear();
  for (const p of places) placeCache.set(p.id, p);
  return places;
}
