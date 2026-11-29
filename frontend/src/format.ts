import type { Mode, Place } from './api';

const priceLabel = (p: number | null) => (p == null ? null : p === 0 ? 'Free' : '$'.repeat(p));

// "Open until 10 PM"; no close time means open around the clock (search only returns open places)
export function openLabel(closesAt: string | null) {
  if (!closesAt) return 'Open now';
  const t = new Date(closesAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true }).replace(':00', '');
  return `Open until ${t}`;
}

export function fastest(p: Place): [Mode, number] | undefined {
  return (Object.entries(p.minutes) as [Mode, number][]).sort((a, b) => a[1] - b[1])[0];
}

// leading part of "Category, $$, Open until 10 PM"; the open label is styled bold separately
export const metaPrefix = (p: Place) => [p.category, priceLabel(p.price)].filter(Boolean).map(x => `${x}, `).join('');
