// The point files of the atlas: which records are points, in which group, and in which file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from '../tools/ingest/lib/paths.ts';
import { CELL, cellOf, emitAtlas, FRAME, groupOf, pointOf, rankOf, SEAT_RANK, SEATS } from '../site/lib/atlas.ts';
import { atlasAt } from '../site/templates/atlas.ts';
import type { R, Store } from '../site/lib/store.ts';

const rec = (over: Partial<R>): R => ({ id: 'place/x', cls: 'place', kind: 'village', label: 'X', url: '/place/x/', geo: [30.1, 31.2], imp: 3, ...over } as R);

test('a record is a point of one of four groups, or no point', () => {
  assert.equal(groupOf(rec({ kind: 'village' })), 's');
  assert.equal(groupOf(rec({ kind: 'ancient-place' })), 'a');
  assert.equal(groupOf(rec({ kind: 'mountain' })), 'n');
  assert.equal(groupOf(rec({ cls: 'monument', kind: 'temple' })), 'm');
  // An area is reached through the lists, not through a point.
  assert.equal(groupOf(rec({ kind: 'governorate' })), null);
  assert.equal(groupOf(rec({ kind: 'district' })), null);
  assert.equal(groupOf(rec({ cls: 'person', kind: 'human' })), null);
});

test('a point holds position, address, label, group, importance, the rank of its name and the Arabic name', () => {
  const p = pointOf(rec({ names: [{ t: 'إكس', lang: 'ar', s: 0 }] } as Partial<R>));
  assert.deepEqual(p, [30.1, 31.2, 'place/x', 'X', 's', 3, 0, 'إكس']);
  assert.equal(pointOf(rec({ geo: undefined })), null);
  // A place outside the frame of the basemap is not on the map.
  assert.equal(pointOf(rec({ geo: [41.0, 29.0] })), null);
  assert.equal(pointOf(rec({ geo: [FRAME.south - 0.01, 30] })), null);
});

test('the names of the first view are the seats of the 27 governorates, then the best known', () => {
  assert.equal(SEATS.size, 27);
  for (const id of ['cairo', 'alexandria', 'luxor', 'aswan', 'port-said', 'suez', 'asyut', 'minya']) assert.ok(SEATS.has(`place/${id}`), id);
  const people = (v: number) => ({ facts: [{ k: 'population', v }] }) as Partial<R>;
  const led = (n: number) => ({ inb: Array.from({ length: n }, () => ['found_at', 'object/x']) }) as unknown as Partial<R>;
  const seat = rankOf(rec({ id: 'place/madinet-el-kharga', kind: 'city', imp: 3 }));
  const cairo = rankOf(rec({ id: 'place/cairo', kind: 'city', imp: 1, ...people(9_801_536) }));
  const town = rankOf(rec({ id: 'place/t', kind: 'city', imp: 1, ...people(200_000) }));
  const memphis = rankOf(rec({ id: 'place/m', kind: 'ancient-city', imp: 1, ...led(11_000) }));
  const village = rankOf(rec({ id: 'place/v', imp: 1, ...people(20_000) }));
  // A seat comes before every other place, also when its record is of little importance.
  assert.ok(seat >= SEAT_RANK && cairo > seat && cairo < 100);
  assert.ok(town < SEAT_RANK && memphis < SEAT_RANK && memphis > village && town > village);
  // The importance comes before the number of inhabitants.
  assert.ok(rankOf(rec({ id: 'place/w', imp: 2, ...people(1_000_000) })) < village);
  // The script of the page has the same number.
  const script = readFileSync(join(ROOT, 'site', 'scripts', 'atlas.js'), 'utf8');
  assert.match(script, new RegExp(`const SEAT = ${SEAT_RANK};`));
});

test('the page and the build name a cell in one way', () => {
  assert.equal(CELL, 0.25);
  assert.equal(cellOf(30.7865, 31.0004), '123_124');
  // The script of the page: Math.floor(lat / cell) and Math.floor(lon / cell).
  assert.equal(`${Math.floor(30.7865 / 0.25)}_${Math.floor(31.0004 / 0.25)}`, cellOf(30.7865, 31.0004));
});

test('the address of a point on the atlas', () => {
  assert.equal(atlasAt(30.78654, 31.00042), '/places/atlas/#12/30.7865/31.0004');
});

test('the files: the best-known first, importance 2 by reach, the others by cell; every point in one file only', () => {
  const places = [
    rec({ id: 'place/a', url: '/place/a/', label: 'A', imp: 1, reach: 'reach/delta' }),
    rec({ id: 'place/b', url: '/place/b/', label: 'B', imp: 2, reach: 'reach/delta' }),
    rec({ id: 'place/c', url: '/place/c/', label: 'C', imp: 3, reach: 'reach/delta' }),
    rec({ id: 'place/d', url: '/place/d/', label: 'D', imp: 3, geo: [25.7, 32.6] }),
    rec({ id: 'place/madinet-el-kharga', url: '/place/madinet-el-kharga/', label: 'Kharga', imp: 3, geo: [25.45, 30.55] }),
    rec({ id: 'place/gov', url: '/place/gov/', label: 'Gov', kind: 'governorate', imp: 1 }),
    rec({ id: 'place/far', url: '/place/far/', label: 'Far', geo: [48.8, 2.3], imp: 1 }),
  ];
  const store = { byClass: new Map([['place', places]]), reaches: [{ id: 'reach/delta', label: 'The Delta' }] } as unknown as Store;
  const files = new Map<string, string>();
  const out = { write: (path: string, body: string | Uint8Array) => { files.set(path, String(body)); } } as never;
  const info = emitAtlas(store, out);
  assert.equal(info.points, 5);
  assert.deepEqual(JSON.parse(files.get('atlas/top.json')!).map((p: unknown[]) => p[3]), ['A', 'Kharga']);
  assert.deepEqual(JSON.parse(files.get('atlas/delta.json')!).map((p: unknown[]) => p[3]), ['B']);
  assert.deepEqual(JSON.parse(files.get(`atlas/c/${cellOf(30.1, 31.2)}.json`)!).map((p: unknown[]) => p[3]), ['C']);
  assert.deepEqual(JSON.parse(files.get(`atlas/c/${cellOf(25.7, 32.6)}.json`)!).map((p: unknown[]) => p[3]), ['D']);
  const index = JSON.parse(files.get('atlas/index.json')!);
  assert.equal(index.points, 5);
  assert.deepEqual(index.cells.sort(), [cellOf(25.7, 32.6), cellOf(30.1, 31.2)].sort());
  assert.equal(index.files[0].file, '/atlas/delta.json');
});
