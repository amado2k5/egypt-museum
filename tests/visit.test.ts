// What to see in a governorate: which records are sights, and which governorate a record lies in.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { R, Store } from '../site/lib/store.ts';
import { governorateOf } from '../site/lib/where.ts';
import { firstSights, isSight, sightsByGovernorate, type ToSee } from '../site/templates/visit.ts';

const rec = (id: string, kind: string, extra: Partial<R> = {}): R =>
  ({ id, cls: id.slice(0, id.indexOf('/')), slug: id.slice(id.indexOf('/') + 1), url: `/${id}/`, kind, label: id, src: [], inb: [], sort: id, ...extra }) as unknown as R;

function store(list: R[]): Store {
  const byClass = new Map<string, R[]>();
  for (const r of list) byClass.set(r.cls, [...(byClass.get(r.cls) ?? []), r]);
  return { byId: new Map(list.map((r) => [r.id, r])), byClass } as unknown as Store;
}

test('a temple, an ancient place and a museum are sights; an airport, a village and a lost building are not', () => {
  assert.equal(isSight(rec('monument/a', 'temple')), true);
  // An ancient place is a sight only when it is well known: most are names in old texts.
  assert.equal(isSight(rec('place/a', 'ancient-place', { imp: 2 })), true);
  assert.equal(isSight(rec('place/a', 'ancient-place', { imp: 3 })), false);
  assert.equal(isSight(rec('holder/a', 'museum')), true);
  assert.equal(isSight(rec('monument/b', 'airport')), false);
  assert.equal(isSight(rec('monument/c', 'lost-building')), false);
  assert.equal(isSight(rec('place/b', 'village')), false);
  assert.equal(isSight(rec('holder/b', 'library')), false);
  // A street, a square and a station are not sights, also when they are well known.
  for (const kind of ['street', 'square', 'railway-station', 'stadium', 'port']) assert.equal(isSight(rec('monument/d', kind, { imp: 1 })), false, kind);
});

test('a gate or an old house is a sight; an office, a hotel or a shopping centre is not', () => {
  assert.equal(isSight(rec('monument/g', 'building', { label: 'Bab Zuwayla, Cairo', desc: 'Southern gate of Fatimid Cairo', start: { y: 1091 } })), true);
  assert.equal(isSight(rec('monument/h', 'building', { label: 'Carter House', desc: 'Building in Egypt' })), true);
  assert.equal(isSight(rec('monument/i', 'building', { label: 'Radio Tower', start: { y: 1954 } })), false);
  assert.equal(isSight(rec('monument/j', 'building', { label: 'A Park', desc: 'Shopping center in Sheikh Zayed City, Egypt' })), false);
  assert.equal(isSight(rec('monument/k', 'building', { label: 'Consulate-General of Italy, Alexandria' })), false);
  // The rule is for the kind "building" only: a mosque of today is a sight.
  assert.equal(isSight(rec('monument/l', 'mosque', { label: 'Al-Fattah al-Alim Mosque', start: { y: 2019 } })), true);
});

test('what stands abroad is in no list, also when its record names a place in Egypt', () => {
  const gov = rec('place/x-governorate', 'governorate', { x: { gov: 'EG29' } });
  const obelisk = rec('monument/o', 'obelisk', { within: [gov.id], geo: [48.865, 2.321] });
  const keeper = rec('holder/k', 'museum', { geo: [40.78, -73.96] });
  const moved = rec('monument/m', 'temple', { within: [gov.id], rel: [['held_by', keeper.id, { s: 0 }]] as R['rel'] });
  const dome = rec('monument/d', 'shrine', { geo: [31.778, 35.235] });
  // A monument that names no unit is placed by its point.
  const temple = rec('monument/t', 'temple', { geo: [25.7188, 32.6573] });
  const s = store([gov, obelisk, keeper, moved, dome, temple]);
  assert.deepEqual([obelisk, moved, dome, keeper].map((r) => governorateOf(s, r)), [undefined, undefined, undefined, undefined]);
  assert.equal(governorateOf(s, temple), gov);
  assert.deepEqual([...sightsByGovernorate(s)].map(([g, l]) => [g.id, l.map((r) => r.id)]), [[gov.id, ['monument/t']]]);
});

test('a record is listed under the governorate that holds it, also when the way goes through a city', () => {
  const gov = rec('place/x-governorate', 'governorate');
  const city = rec('place/x', 'city', { within: [gov.id] });
  const temple = rec('monument/t', 'temple', { within: [gov.id, city.id] });
  const museum = rec('holder/m', 'museum', { rel: [['located_in', city.id, { s: 0 }]] as R['rel'] });
  const nowhere = rec('monument/n', 'temple');
  const s = store([gov, city, temple, museum, nowhere]);
  assert.equal(governorateOf(s, temple), gov);
  assert.equal(governorateOf(s, museum), gov);
  assert.equal(governorateOf(s, nowhere), undefined);
  assert.deepEqual([...sightsByGovernorate(s)].map(([g, l]) => [g.id, l.map((r) => r.id)]), [[gov.id, ['monument/t', 'holder/m']]]);
});

test('the first sights are chosen by hand: a valley can be one, a wrong governorate stops the build', () => {
  const gov = rec('place/x-governorate', 'governorate');
  const other = rec('place/y-governorate', 'governorate');
  const valley = rec('place/v', 'valley', { within: [gov.id] });
  const temple = rec('monument/t', 'temple', { within: [gov.id] });
  const s = store([gov, other, valley, temple]);
  assert.deepEqual(firstSights(s, gov, ['place/v', 'monument/t']).map((r) => r.id), ['place/v', 'monument/t']);
  assert.throws(() => firstSights(s, other, ['place/v']), /lies in place\/x-governorate/);
  assert.throws(() => firstSights(s, gov, ['monument/none']), /not in the museum/);
});

test('every governorate has its list, no sight stands twice in one, and none is a sight that is gone', () => {
  const d = JSON.parse(readFileSync(new URL('../schema/to-see.json', import.meta.url), 'utf8')) as ToSee;
  assert.equal(Object.keys(d.first).length, 27);
  for (const [g, l] of Object.entries(d.first)) {
    assert.ok(l.length >= 2 && l.length <= 16, `${g}: ${l.length}`);
    assert.equal(new Set(l).size, l.length, g);
    for (const id of l) assert.ok(!d.gone[id], `${g}: ${id}`);
  }
  // A traveller in Luxor is told of the Valley of the Kings: its kind is "valley", so the rule alone would miss it.
  assert.ok(d.first['luxor-governorate'].includes('place/valley-of-the-kings'));
});
