// The titles of the record pages: no two pages of the museum share one, and a citation leads to one object.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from '../site/lib/store.ts';
import { citedName, fullName, markOf } from '../site/lib/titles.ts';

const store = load();
const ready = store.byId.size > 0;

test('no two records have the same title', { skip: !ready }, () => {
  const seen = new Map<string, string>();
  const twins: string[] = [];
  for (const [cls, c] of Object.entries(store.schema.classes)) {
    if (!c.page) continue;
    for (const r of store.byClass.get(cls) ?? []) {
      const title = fullName(store, r).toLowerCase();
      const other = seen.get(title);
      if (other) twins.push(`${title}: ${other} and ${r.id}`); else seen.set(title, r.id);
    }
  }
  assert.deepEqual(twins.slice(0, 10), []);
});

test('a record with a name of its own keeps it bare, and the best known of a name too', { skip: !ready }, () => {
  const label = (id: string) => fullName(store, store.byId.get(id)!);
  assert.equal(label('place/cairo'), 'Cairo');
  assert.equal(label('person/hatshepsut'), 'Hatshepsut');
});

test('an object is cited with its museum and its number, also when its name is unique', { skip: !ready }, () => {
  const objects = store.byClass.get('object') ?? [];
  const amulet = objects.find((r) => r.label === 'Amulet' && markOf(store, r))!;
  assert.match(fullName(store, amulet), /^Amulet, \S.+/);
  const alone = objects.find((r) => !markOf(store, r) && r.rel?.some((e) => e[1] === 'holder/met') && r.facts?.some((f) => f.k === 'accession number'))!;
  assert.equal(citedName(store, alone), `${alone.label}, The Met ${alone.facts!.find((f) => f.k === 'accession number')!.v}`);
});
