// The locator map of a record: the drawing and the code agree, and each kind of position gets the right mark and words.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { MAP_FILE, MAP_H, MAP_KX, MAP_KY, MAP_W, mapXY, placeMapOf } from '../site/lib/placemap.ts';
import type { R, Store } from '../site/lib/store.ts';
import { isAbroad, MAP_FRAME } from '../site/lib/where.ts';
import { mapWords, placeMap } from '../site/templates/placemap.ts';
import { loadDivisions } from '../tools/ingest/lib/geo.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';

const svg = readFileSync(join(ROOT, 'site', 'static', MAP_FILE), 'utf8');
const css = readFileSync(join(ROOT, 'site', 'styles', 'placemap.css'), 'utf8');

const rec = (id: string, kind: string, extra: Partial<R> = {}): R =>
  ({ id, cls: id.slice(0, id.indexOf('/')), slug: id.slice(id.indexOf('/') + 1), url: `/${id}/`, kind, label: id.slice(id.indexOf('/') + 1), src: [], inb: [], sort: id, ...extra }) as unknown as R;
const reach = rec('reach/middle-egypt', 'reach', { label: 'Middle Egypt' });
const minya = rec('place/minya-governorate', 'governorate', { label: 'Minya Governorate', geo: [28.1, 30.6], x: { gov: 'EG24' }, reach: reach.id });
const aswan = rec('place/aswan-governorate', 'governorate', { label: 'Aswan Governorate', x: { gov: 'EG28' } });
const amarna = rec('place/amarna', 'ancient-city', { label: 'Amarna', geo: [27.6618, 30.9056], within: [minya.id], reach: reach.id });
function store(list: R[]): Store {
  const all = [reach, minya, aswan, amarna, ...list];
  const byClass = new Map<string, R[]>();
  for (const r of all) byClass.set(r.cls, [...(byClass.get(r.cls) ?? []), r]);
  return { byId: new Map(all.map((r) => [r.id, r])), byClass } as unknown as Store;
}
const words = (r: R, ...more: R[]) => { const m = placeMapOf(store([r, ...more]), r); return m && mapWords(m); };

test('the drawing has the size of the code, Egypt, the 27 governorates, and nothing that a page must not load', () => {
  assert.ok(svg.includes(`viewBox="0 0 ${MAP_W} ${MAP_H}"`));
  assert.ok(svg.includes('id="egypt"'));
  const ids = [...svg.matchAll(/id="(EG\d\d)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(ids, [...loadDivisions().governorates].map((g) => g.id).sort());
  assert.doesNotMatch(svg, /<script|<style|style="|https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
  assert.match(svg, /© OpenStreetMap contributors, ODbL 1\.0/);
  assert.match(svg, /geoBoundaries \(OCHA ROMENA\/HDX, CAPMAS\), CC BY 3\.0 IGO/);
  assert.ok(Buffer.byteLength(svg) < 40_000);
});

test('a town falls into the drawn shape of its governorate', () => {
  /** The corners of the first ring of a path with relative steps. */
  const ring = (id: string): [number, number][] => {
    const d = new RegExp(`id="${id}" d="M([^z]+)z`).exec(svg)![1]!;
    const [head, steps] = d.split('l') as [string, string];
    const n = (s: string) => [...s.matchAll(/-?(?:\d+\.?\d*|\.\d+)/g)].map((m) => Number(m[0]));
    let [x, y] = n(head) as [number, number];
    const out: [number, number][] = [[x, y]];
    const list = n(steps);
    for (let i = 0; i < list.length; i += 2) out.push([x += list[i]!, y += list[i + 1]!]);
    return out;
  };
  const inside = ([x, y]: [number, number], r: [number, number][]) => {
    let odd = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i]!; const [xj, yj] = r[j]!;
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
    }
    return odd;
  };
  for (const [id, lat, lon] of [['EG24', 28.09, 30.76], ['EG27', 26.16, 32.72], ['EG32', 25.44, 30.55], ['EG33', 31.35, 27.24], ['EG35', 28.55, 33.98]] as const) {
    assert.ok(inside(mapXY(lat, lon), ring(id)), id);
  }
  assert.deepEqual(mapXY(MAP_FRAME.north, MAP_FRAME.west), [0, 0]);
  assert.deepEqual([MAP_KX, MAP_KY], [44.7, 50]);
});

test('the colours pass into the drawing as finished colours: every one is registered', () => {
  const used = new Set([...svg.matchAll(/var\((--pm-[a-z]+),/g)].map((m) => m[1]!));
  assert.equal(used.size, 5);
  for (const name of used) {
    assert.match(css, new RegExp(`@property ${name} \\{ syntax: "<color>"; inherits: true;`));
    assert.match(css, new RegExp(`\\.pm \\{[^}]*${name}: `));
  }
});

test('a place gets a dot and the names of its governorate and reach', () => {
  assert.equal(words(amarna), 'In Minya Governorate (Middle Egypt).');
  // A point without a stated unit is looked up in the division lines.
  assert.equal(words(rec('monument/m', 'temple', { geo: [28.09, 30.76] })), 'In Minya Governorate (Middle Egypt).');
  const map = placeMapOf(store([]), amarna)!;
  assert.equal(map.spots[0]!.spot.mark, 'dot');
  const html = placeMap(map, amarna).s;
  assert.match(html, /<use href="\/map-egypt\.svg#egypt"\/><use class="pm-gov" href="\/map-egypt\.svg#EG24"\/><circle class="pm-dot"/);
  assert.match(html, /role="img" aria-label="Map of Egypt\. In Minya Governorate \(Middle Egypt\)\."/);
  // The atlas of the museum comes before OpenStreetMap.
  assert.ok(html.indexOf('/places/atlas/#') > 0 && html.indexOf('/places/atlas/#') < html.indexOf('www.openstreetmap.org'));
});

test('a governorate is an area with no dot', () => {
  const map = placeMapOf(store([]), minya)!;
  assert.equal(map.spots[0]!.spot.mark, 'area');
  assert.equal(mapWords(map), 'Minya Governorate (Middle Egypt).');
  assert.doesNotMatch(placeMap(map, minya).s, /<circle/);
});

test('a doubted position has no dot, a rough or wide one has a ring', () => {
  const doubted = rec('place/d', 'village', { geo: [27.5, 30.8], within: [minya.id], flags: ['doubtful-position'] });
  assert.equal(placeMapOf(store([doubted]), doubted)!.spots[0]!.spot.at, undefined);
  assert.match(words(doubted)!, /^In Minya Governorate \(Middle Egypt\)\. The museum doubts the position/);
  const lost = rec('place/e', 'village', { geo: [27.5, 30.8], flags: ['doubtful-position'] });
  assert.equal(words(lost), null);
  assert.match(words(rec('place/r', 'ancient-place', { geo: [28.09, 30.76], flags: ['rough-position'] }))!, /^About here, in Minya .* rough position\.$/);
  // A desert is in no single governorate, so none is worked out from its one point.
  assert.equal(words(rec('place/w', 'desert', { geo: [28.09, 30.76] })), 'About here. The ring marks one point of a wider area.');
  assert.match(words(rec('state/s', 'state', { geo: [30, 30] }))!, /^About here\. The ring marks the one point/);
});

test('outside Egypt: the frame decides whether there is a map, and the words say where the point is', () => {
  assert.equal(words(rec('monument/buhen', 'fortress', { geo: [21.917, 31.283] })), 'Outside the borders of Egypt today.');
  assert.equal(words(rec('monument/dome', 'shrine', { geo: [31.778, 35.235] })), 'Outside the borders of Egypt today.');
  assert.equal(words(rec('monument/obelisk', 'obelisk', { geo: [48.865, 2.321], within: [minya.id] })), null);
  assert.equal(words(rec('monument/light', 'lighthouse', { geo: [26.3145, 34.8435] })), 'On the coast or in the sea.');
  assert.equal(isAbroad(28.5, 34), false);
  assert.equal(isAbroad(31.52, 34.47), true);
});

test('an object shows where it was found, with the doubt of the source, and not the museum that keeps it', () => {
  const berlin = rec('object/o', 'statue', { geo: [52.5, 13.4], rel: [['found_at', amarna.id, { s: 0 }]] as R['rel'] });
  assert.equal(words(berlin), 'Found at Amarna, in Minya Governorate (Middle Egypt).');
  const maybe = rec('object/p', 'statue', { rel: [['found_at', amarna.id, { s: 0, cert: 'possibly' }]] as R['rel'] });
  assert.equal(placeMapOf(store([maybe]), maybe)!.spots[0]!.spot.mark, 'about');
  assert.match(words(maybe)!, /^Found at Amarna \(in the source: possibly\), in .* The source is not sure of the findspot/);
  const near = rec('object/q', 'statue', { rel: [['found_at', amarna.id, { s: 0, cert: 'near' }]] as R['rel'] });
  assert.doesNotMatch(words(near)!, /not sure/);
  const two = rec('object/t', 'jar', { rel: [['found_at', amarna.id, { s: 0 }], ['found_at', 'monument/x', { s: 0 }]] as R['rel'] });
  const x = rec('monument/x', 'temple', { label: 'X', geo: [28.09, 30.76] });
  assert.match(words(two, x)!, /^The sources name 2 findspots\. Found at Amarna, .* Found at X, /);
  assert.equal(words(rec('object/n', 'jar', { rel: [['held_by', 'holder/h', { s: 0 }]] as R['rel'] })), null);
});
