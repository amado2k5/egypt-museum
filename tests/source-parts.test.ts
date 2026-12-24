// Parts of a scan that are a work of their own (schema/source-parts.json, site/lib/source-parts.ts).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { Notes, prose } from '../site/lib/prose.ts';
import { partAt, sourceParts } from '../site/lib/source-parts.ts';

const ROOT = resolve(import.meta.dirname, '..');

test('a page of the English translation names the translator and opens at the page', () => {
  assert.deepEqual(partAt('source/khitat-maqrizi', 5, 118), {
    id: 'source/maqrizi-khitat-stowasser-2022', loc: 'Part IIa, page 118 of the file',
    url: 'https://orbi.uliege.be/bitstream/2268/237608/2/MaqriziKhitatPart2a.pdf#page=118',
  });
  assert.equal(partAt('source/khitat-maqrizi', 1, 118), undefined);
  const notes = new Notes();
  prose('The mirror. {cite:khitat-maqrizi v.5 p.118 "mirror"} A town. {cite:khitat-maqrizi v.2 p.12}', notes);
  assert.deepEqual(notes.list.map((x) => x.id), ['source/maqrizi-khitat-stowasser-2022', 'source/khitat-maqrizi']);
  assert.match(notes.list[0].url!, /#page=118$/);
});

test('the modern studies before the chronicle of al-Jabarti are not cited as al-Jabarti', () => {
  assert.equal(partAt('source/ajaib-athar-jabarti', '1', 576)?.id, 'source/ayalon-historian-al-jabarti');
  assert.equal(partAt('source/ajaib-athar-jabarti', '1', 588)?.id, 'source/moreh-introduction-al-jabarti-2013');
  assert.equal(partAt('source/ajaib-athar-jabarti', '1', 40), undefined);
  assert.equal(partAt('source/ajaib-athar-jabarti', '2', 576), undefined);
});

test('every part names a source record that exists, and two parts of one volume do not overlap', () => {
  const ids = new Set(readdirSync(join(ROOT, 'data', 'source')).filter((f) => f.endsWith('.jsonl'))
    .flatMap((f) => [...readFileSync(join(ROOT, 'data', 'source', f), 'utf8').matchAll(/^\{"id":"([^"]+)"/gm)].map((m) => m[1])));
  const list = sourceParts();
  for (const p of list) assert.ok(ids.has(p.as) && ids.has(p.in), `${p.in} or ${p.as} is no record`);
  for (const a of list) for (const b of list) {
    if (a === b || a.in !== b.in || a.v !== b.v) continue;
    assert.ok(a.pages && b.pages && (a.pages[1] < b.pages[0] || b.pages[1] < a.pages[0]), `${a.as} and ${b.as} overlap`);
  }
});
