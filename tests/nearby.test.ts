// What lies near a place, and the mosques of a place (site/lib/nearby.ts, site/templates/nearby.ts, tools/ingest/lib/mosques.ts).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { cleanMosqueName, kmBetween } from '../tools/ingest/lib/mosques.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';
import { directionTo, nearbyOf } from '../site/lib/nearby.ts';
import type { R, Store } from '../site/lib/store.ts';
import { distance } from '../site/templates/nearby.ts';
import { placeOfHit } from '../site/templates/library.ts';

test('the name of a mosque loses the number of the import and nothing else', () => {
  assert.equal(cleanMosqueName('مسجد الرحمة 604'), 'مسجد الرحمة');
  assert.equal(cleanMosqueName('مسجد النور ٤٤٧'), 'مسجد النور');
  assert.equal(cleanMosqueName('مـسـجـد النور'), 'مسجد النور');
  assert.equal(cleanMosqueName('المسجد الكبير'), 'المسجد الكبير');
  assert.equal(cleanMosqueName('زاويه أبو خليل'), 'زاويه أبو خليل');
  assert.equal(cleanMosqueName('مسجد 6 أكتوبر'), 'مسجد 6 أكتوبر');
  // A typed honorific goes, with or without brackets; the builder of the site is the only one that adds them.
  assert.equal(cleanMosqueName('مسجد الشيخ ابراهيم ( رحمه الله )'), 'مسجد الشيخ ابراهيم');
  assert.equal(cleanMosqueName('مسجد مجمع بنها الصناعي ( العربي رحمه الله)'), 'مسجد مجمع بنها الصناعي ( العربي)');
  assert.equal(cleanMosqueName('مسجد الصالحين \ufd3fمسجد الموقف\ufd3e'), 'مسجد الصالحين (مسجد الموقف)');
  // A name that does not say "mosque", a kind with no name, and a name in Latin letters only give nothing.
  for (const x of ['مقابر العائلة', 'عزبة الداريسه', 'مسجد', 'مسجد 12', 'المسجدي', undefined]) assert.equal(cleanMosqueName(x), undefined);
});

test('distances and directions', () => {
  // From the Great Pyramid to the Citadel of Cairo: about 14 km to the north-east.
  const km = kmBetween(29.9792, 31.1342, 30.0287, 31.2599);
  assert.ok(km > 13 && km < 14, String(km));
  assert.equal(directionTo(29.9792, 31.1342, 30.0287, 31.2599), 'ne');
  assert.equal(directionTo(30, 31, 31, 31), 'n');
  assert.equal(directionTo(30, 31, 29, 31), 's');
  assert.equal(directionTo(30, 31, 30, 30), 'w');
  assert.equal(directionTo(30, 31, 30.5, 30.9), 'n');
  assert.deepEqual([0.02, 0.33, 0.97, 2.44, 12.3].map(distance), ['50 m', '350 m', '1 km', '2.4 km', '12 km']);
});

test('a place names the monuments and the villages near it, the nearest first, and not what it is connected to', () => {
  const rec = (id: string, kind: string, geo?: [number, number], more: Partial<R> = {}) => ({ id, cls: id.split('/')[0], kind, label: id, geo, rel: [], inb: [], ...more }) as unknown as R;
  const home = rec('place/a', 'village', [30, 31], { rel: [['near', 'place/linked']] as R['rel'] });
  const all = [home, rec('place/b', 'village', [30.02, 31]), rec('place/c', 'hamlet', [30.01, 31]), rec('place/far', 'village', [30.2, 31]),
    rec('place/linked', 'village', [30.001, 31]), rec('place/dist', 'district', [30, 31]), rec('place/old', 'ancient-place', [30.1, 31]),
    rec('monument/m', 'mosque', [30, 31.05]), rec('monument/port', 'port', [30, 31.01]), rec('monument/x', 'temple'),
    rec('monument/doubt', 'temple', [30, 31.001], { flags: ['doubtful-position'] })];
  const byClass = new Map([['place', all.filter((r) => r.cls === 'place')], ['monument', all.filter((r) => r.cls === 'monument')]]);
  const store = { byClass } as unknown as Store;
  const got = nearbyOf(store, home);
  assert.deepEqual(got.settled.map((x) => x.r.id), ['place/c', 'place/b']);
  assert.deepEqual(got.old.map((x) => [x.r.id, x.dir]), [['monument/m', 'e'], ['place/old', 'n']]);
  assert.deepEqual(nearbyOf(store, all[5]), { old: [], settled: [] });
  assert.deepEqual(nearbyOf(store, all[9]), { old: [], settled: [] });
});

test('every mosque of the derived file has an Arabic name, a point in Egypt and a Wikidata id, and stands once', () => {
  const f = join(ROOT, 'derived', 'local', 'mosques-00.jsonl');
  assert.ok(existsSync(f));
  const seen = new Set<string>();
  let last = '';
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!line) continue;
    const { id, m } = JSON.parse(line) as { id: string; m: [string, number, number, string][] };
    assert.ok(id > last, id);
    last = id;
    for (const [name, lat, lon, q] of m) {
      assert.ok(cleanMosqueName(name), name);
      assert.ok(lat > 21.9 && lat < 31.9 && lon > 24.6 && lon < 37.2, `${q} ${lat} ${lon}`);
      assert.match(q, /^Q\d+$/);
      assert.ok(!seen.has(q), q);
      seen.add(q);
    }
  }
  assert.ok(seen.size > 40000);
});

test('a page of the library opens at the leaf of the scan, or at the page of the book', () => {
  const book = { page: 'https://archive.org/details/x', x: { vols: [{ v: '1', ia: 'one' }, { v: '1920-23', ia: 'two' }] } } as unknown as R;
  assert.equal(placeOfHit(book, { s: 's', v: 1, p: 371, n: 1 }), 'https://archive.org/details/one/page/n370');
  assert.equal(placeOfHit(book, { s: 's', v: '1920-23', p: 1, n: 1 }), 'https://archive.org/details/two/page/n0');
  assert.equal(placeOfHit(book, { s: 's', n: 4 }), 'https://archive.org/details/x');
  const web = { page: 'https://www.gutenberg.org/ebooks/1', x: { vols: [{ v: '1', pg: '1' }] } } as unknown as R;
  assert.equal(placeOfHit(web, { s: 's', v: 1, p: 3, n: 1 }), 'https://www.gutenberg.org/ebooks/1');
});
