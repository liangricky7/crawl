import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inArea, textSearchBody, tiles, timeFilterBody, toPlace } from './places';

const pt = (latitude: number, longitude: number) => ({ latitude, longitude });
// ~4.4 km square around the origin, with a ~1 km hole in its NE corner
const origin = pt(30.41, -91.18);
const square = [pt(30.39, -91.2), pt(30.39, -91.16), pt(30.43, -91.16), pt(30.43, -91.2)];
const hole = [pt(30.42, -91.17), pt(30.42, -91.162), pt(30.428, -91.162), pt(30.428, -91.17)];
const area = [{ coordinates: square, holes: [hole] }];

test('inArea respects shells and holes', () => {
  assert.equal(inArea(origin, area), true);
  assert.equal(inArea(pt(30.424, -91.166), area), false); // in the hole
  assert.equal(inArea(pt(30.5, -91.18), area), false); // outside
});

test('tiles cover the area, nearest first', () => {
  const t = tiles(origin, area, 2);
  assert.equal(t.length, 4);
  const center = (r: (typeof t)[0]) => pt((r.low.latitude + r.high.latitude) / 2, (r.low.longitude + r.high.longitude) / 2);
  const d = t.map(r => Math.hypot(center(r).latitude - origin.latitude, (center(r).longitude - origin.longitude) * Math.cos((origin.latitude * Math.PI) / 180)));
  assert.deepEqual(d, [...d].sort((a, b) => a - b));
  // every corner of the area sits in some tile
  for (const c of square) assert.ok(t.some(r =>
    c.latitude >= r.low.latitude && c.latitude <= r.high.latitude && c.longitude >= r.low.longitude && c.longitude <= r.high.longitude));
});

test('grid 1 is the whole bounding box', () => {
  assert.deepEqual(tiles(origin, area, 1), [{ low: square[0], high: square[2] }]);
});

test('textSearchBody maps filters', () => {
  const rect = { low: pt(1, 2), high: pt(3, 4) };
  const b: any = textSearchBody(rect, { category: 'bars', prices: [1, 3] });
  assert.equal(b.textQuery, 'bars');
  assert.equal(b.openNow, true);
  assert.equal(b.includedType, 'bar');
  assert.equal(b.strictTypeFiltering, true);
  assert.deepEqual(b.priceLevels, ['PRICE_LEVEL_INEXPENSIVE', 'PRICE_LEVEL_EXPENSIVE', 'PRICE_LEVEL_VERY_EXPENSIVE']);
  assert.deepEqual(b.locationRestriction, { rectangle: rect });

  const plain: any = textSearchBody(rect, { query: '  tacos ' });
  assert.equal(plain.textQuery, 'tacos');
  assert.equal(plain.includedType, undefined);
  assert.equal(plain.priceLevels, undefined);
});

test('toPlace flattens a Google place', () => {
  const p = toPlace({
    id: 'x', displayName: { text: 'Taco Spot' }, location: origin, priceLevel: 'PRICE_LEVEL_MODERATE',
    primaryTypeDisplayName: { text: 'Mexican Restaurant' },
    currentOpeningHours: { nextCloseTime: '2026-11-24T04:00:00Z', weekdayDescriptions: ['Monday: 11 AM – 10 PM'] },
    photos: [{ name: 'places/x/photos/a', authorAttributions: [{ displayName: 'Sam' }] }],
  });
  assert.equal(p.price, 2);
  assert.equal(p.closesAt, '2026-11-24T04:00:00Z');
  assert.deepEqual(p.photos, [{ name: 'places/x/photos/a', author: 'Sam' }]);
  assert.equal(p.address, null);
  assert.equal(toPlace({ id: 'y', priceLevel: 'PRICE_LEVEL_VERY_EXPENSIVE' }).price, 3);
});

test('timeFilterBody: one search per mode, walk kept alongside bus', () => {
  const p = toPlace({ id: 'x', displayName: { text: 'A' }, location: origin });
  const b: any = timeFilterBody(origin, [p], 15, ['walk', 'bus']);
  assert.deepEqual(b.departure_searches.map((s: any) => s.id), ['walk', 'bus']);
  assert.equal(b.departure_searches[0].travel_time, 1800);
  assert.deepEqual(b.locations.map((l: any) => l.id), ['origin', 'x']);
});
