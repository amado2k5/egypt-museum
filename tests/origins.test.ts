// "From here": births and finds added up by governorate (site/templates/origins.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, type R, type Store } from '../site/lib/store.ts';
import { governorateOf } from '../site/lib/where.ts';
import { acrossTime, originsByGovernorate } from '../site/templates/origins.ts';

const store: Store = load();
const all = originsByGovernorate(store);
const at = (id: string) => all.get(store.byId.get(id)!)!;

test('every governorate has a page, and the finds of its places are added up', () => {
  assert.equal(all.size, 27);
  // The object names Lisht; the page of the governorate counts it.
  const giza = at('place/giza-governorate');
  assert.ok(giza.finds.length > 10_000);
  assert.ok(giza.sites.some((s) => s.x.kind !== 'governorate' && s.n > 1000));
  for (const [g, o] of all) {
    assert.equal(new Set(o.finds).size, o.finds.length, g.label);
    assert.equal(new Set(o.people).size, o.people.length, g.label);
    assert.ok(o.sites.reduce((n, s) => n + s.n, 0) === o.finds.length, `${g.label}: each find has one site`);
    assert.ok(o.keepers.reduce((n, s) => n + s.n, 0) <= o.finds.length, g.label);
    assert.ok(o.inEgypt <= o.finds.length, g.label);
  }
});

test('a find counts in one governorate, and a record that names two counts in none', () => {
  const seen = new Set<string>();
  for (const o of all.values()) for (const x of o.finds) { assert.ok(!seen.has(x.id), x.id); seen.add(x.id); }
  for (const x of store.byClass.get('object') ?? []) {
    const govs = new Set((x.rel ?? []).filter((e) => e[0] === 'found_at').map((e) => governorateOf(store, store.byId.get(e[1])!)).filter(Boolean));
    assert.equal(seen.has(x.id), govs.size === 1, x.id);
  }
});

test('the pictures come from every chapter in turn, and stand in the order of time', () => {
  const r = (id: string, chapter: string | undefined, y: number, imp: number) => ({ id, label: id, sort: id, chapter, ty: y, imp, inb: [] }) as unknown as R;
  const chapters = [{ id: 'period/a' }, { id: 'period/b' }] as unknown as Store['chapters'];
  const list = [r('a1', 'period/a', -10, 1), r('a2', 'period/a', -9, 1), r('a3', 'period/a', -8, 1), r('b1', 'period/b', 5, 3), r('c1', undefined, 2, 3)];
  assert.deepEqual(acrossTime({ chapters }, list, 3).map((x) => x.id), ['a1', 'c1', 'b1']);
  assert.equal(acrossTime({ chapters }, list, 10).length, 5);
});
