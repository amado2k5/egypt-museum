// What to see in a governorate: which records are sights, and which governorate a record lies in.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { R, Store } from '../site/lib/store.ts';
import { governorateOf, isSight, sightsByGovernorate } from '../site/templates/visit.ts';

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
  // A street is a sight only when it is one of the better known records.
  assert.equal(isSight(rec('monument/d', 'street', { imp: 3 })), false);
  assert.equal(isSight(rec('monument/d', 'street', { imp: 2 })), true);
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
