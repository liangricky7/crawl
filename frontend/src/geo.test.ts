// run: node --test src/geo.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { covers, inArea, inside } from './geo.ts';

const sq = [[0, 0], [0, 1], [1, 1], [1, 0]].map(([latitude, longitude]) => ({ latitude, longitude }));

test('point in polygon', () => {
  assert.equal(inside({ latitude: 0.5, longitude: 0.5 }, sq), true);
  assert.equal(inside({ latitude: 1.5, longitude: 0.5 }, sq), false);
  assert.equal(inside({ latitude: 0.5, longitude: -0.1 }, sq), false);
});

const ring = (lo: number, hi: number) => [[lo, lo], [lo, hi], [hi, hi], [hi, lo]].map(([latitude, longitude]) => ({ latitude, longitude }));

test('holes are outside the area; a smaller area fits inside a bigger one', () => {
  const big = [{ coordinates: ring(0, 10), holes: [ring(4, 6)] }];
  assert.equal(inArea({ latitude: 5, longitude: 5 }, big), false);
  assert.equal(inArea({ latitude: 2, longitude: 2 }, big), true);
  assert.equal(covers(big, [{ coordinates: ring(1, 3), holes: [] }]), true);
  assert.equal(covers([{ coordinates: ring(1, 3), holes: [] }], big), false);
});
