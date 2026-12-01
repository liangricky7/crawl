import type { Mode, Place } from './api';

// "Open until 10 PM". Places stay cached all session, so a close time that has passed means closed;
// no close time is open around the clock, unless Google has no hours at all (saved places only)
export function openLabel({ closesAt, closed, hours }: Pick<Place, 'closesAt' | 'closed' | 'hours'>) {
  if (closed || (closesAt && new Date(closesAt) < new Date())) return 'Closed now';
  if (!closesAt) return hours.length ? 'Open now' : 'Hours unknown';
  const t = new Date(closesAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true }).replace(':00', '');
  return `Open until ${t}`;
}

export function fastest(p: Place): [Mode, number] | undefined {
  return (Object.entries(p.minutes) as [Mode, number][]).sort((a, b) => a[1] - b[1])[0];
}

// leading part of "Category, $$, Open until 10 PM"; the open label is styled bold separately
export const metaPrefix = (p: Place) => [p.category, p.price == null ? null : p.price === 0 ? 'Free' : '$'.repeat(p.price)].filter(Boolean).map(x => `${x}, `).join('');

export const places = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;

// "Sam, Kim and Alex"
export const names = (n: string[]) => n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0] ?? '';
