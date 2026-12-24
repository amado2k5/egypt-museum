import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TILE_PIXELS, ancestor, zoomsToTry } from '../tools/maps/basemap-layer.js';

test('the wanted tile itself is drawn whole', () => {
  assert.deepEqual(ancestor(12, 2409, 1700, 0), { z: 12, x: 2409, y: 1700, left: 0, top: 0, size: TILE_PIXELS });
});

test('a tile one zoom lower gives the right quarter', () => {
  // Tile 12/2409/1700 is the east (odd x) and north (even y) child of 11/1204/850.
  assert.deepEqual(ancestor(12, 2409, 1700, 1), { z: 11, x: 1204, y: 850, left: 256, top: 0, size: 256 });
});

test('a tile two zooms lower gives the right sixteenth', () => {
  assert.deepEqual(ancestor(12, 2411, 1702, 2), { z: 10, x: 602, y: 425, left: 384, top: 256, size: 128 });
});

test('only zooms above the full zoom fall back to a lower tile', () => {
  assert.deepEqual(zoomsToTry(12, 10), [0, 1, 2]);
  assert.deepEqual(zoomsToTry(11, 10), [0, 1]);
  assert.deepEqual(zoomsToTry(10, 10), [0]);
  assert.deepEqual(zoomsToTry(7, 10), [0]);
});
