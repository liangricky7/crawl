import type { Mode, Place } from './api';

// "Open until 10 PM", in the place's own time zone (the phone may be elsewhere), with the day when it's over 24 h off.
// Places stay cached all session, so a close time that has passed means closed;
// no close time is open around the clock, unless Google has no hours at all (saved places only)
export function openLabel({ closesAt, closed, hours, utcOffset }: Pick<Place, 'closesAt' | 'closed' | 'hours' | 'utcOffset'>, now = new Date()) {
  const at = closesAt ? Date.parse(closesAt) : NaN;
  if (closed || at < now.getTime()) return 'Closed now';
  if (!closesAt) return hours.length ? 'Open now' : 'Hours unknown';
  // shifted so the UTC getters read the place's wall clock.
  // ponytail: Google's offset is today's, so a close past a DST change is an hour off; fine twice a year
  const local = new Date(at + (utcOffset ?? -new Date(at).getTimezoneOffset()) * 60_000);
  const h = local.getUTCHours(), m = local.getUTCMinutes();
  const t = `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
  const day = at - now.getTime() > 24 * 3600_000 ? `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][local.getUTCDay()]} ` : '';
  return `Open until ${day}${t}`;
}

export function fastest(p: Place): [Mode, number] | undefined {
  return (Object.entries(p.minutes) as [Mode, number][]).sort((a, b) => a[1] - b[1])[0];
}

// leading part of "Category, $$, Open until 10 PM"; the open label is styled bold separately
export const metaPrefix = (p: Place) => [p.category, p.price == null ? null : p.price === 0 ? 'Free' : '$'.repeat(p.price)].filter(Boolean).map(x => `${x}, `).join('');

export const places = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;
export const stops = (n: number) => `${n} ${n === 1 ? 'stop' : 'stops'}`;

// "Sam, Kim and Alex"
export const names = (n: string[]) => n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0] ?? '';
