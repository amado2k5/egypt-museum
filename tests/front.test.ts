// The first row of a long list of objects (site/lib/front.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frontRow, nameStem } from '../site/lib/front.ts';

test('a name loses its date, its number and its size', () => {
  assert.equal(nameStem('Bracelet, 6th–8th century'), 'bracelet');
  assert.equal(nameStem('0.50 Dirhem'), 'dirhem');
  assert.equal(nameStem('1 Pound (Corrective Revolution)'), 'pound');
  assert.equal(nameStem('Bowl with Eagle'), 'bowl with eagle');
});

test('the row takes the rank, then the pictures, then one of each name', () => {
  const o = (id: string, label: string, imp: 1 | 2 | 3, pic: boolean) => ({ id, label, imp, pic });
  const all = [
    o('a', 'Bracelet, 6th century', 2, true), o('b', 'Bracelet, 7th century', 2, true), o('c', '1 Dirhem', 3, false),
    o('d', '2 Dirhem', 3, false), o('e', 'Lamp', 2, false), o('f', 'Lute', 1, true), o('g', 'Sock', 3, true),
  ];
  const ids = (n: number) => frontRow(all, n, (r) => r.pic).map((r) => r.id).join('');
  assert.equal(ids(9), 'faegbcd');
  assert.equal(ids(3), 'fae');
});

test('no object is lost and none stands twice', () => {
  const all = Array.from({ length: 40 }, (_, i) => ({ id: String(i), label: `Coin ${i % 7}`, imp: 3 as const }));
  const row = frontRow(all, 100, (r) => Number(r.id) % 3 === 0);
  assert.equal(new Set(row.map((r) => r.id)).size, 40);
});
