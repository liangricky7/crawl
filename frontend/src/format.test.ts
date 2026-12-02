// run: node --test src/format.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openLabel } from './format.ts';

const now = new Date('2026-11-23T20:00:00Z');
const open = (closesAt: string, utcOffset: number | null) => openLabel({ closesAt, closed: false, hours: [], utcOffset }, now);

test("close time is shown in the place's time zone", () => {
  assert.equal(open('2026-11-24T06:00:00Z', -480), 'Open until 10 PM'); // LA bar, whatever the phone's zone
  assert.equal(open('2026-11-24T04:30:00Z', -360), 'Open until 10:30 PM');
  assert.equal(open('2026-11-24T00:00:00Z', 0), 'Open until 12 AM');
});
test('a close over 24 h away shows the day', () => {
  assert.equal(open('2026-11-26T04:00:00Z', -360), 'Open until Wed 10 PM');
});
test('passed close time, flagged closed, no hours', () => {
  assert.equal(open('2026-11-23T19:00:00Z', 0), 'Closed now');
  assert.equal(openLabel({ closesAt: null, closed: true, hours: ['x'], utcOffset: null }, now), 'Closed now');
  assert.equal(openLabel({ closesAt: null, closed: false, hours: [], utcOffset: null }, now), 'Hours unknown');
  assert.equal(openLabel({ closesAt: null, closed: false, hours: ['x'], utcOffset: null }, now), 'Open now');
});
