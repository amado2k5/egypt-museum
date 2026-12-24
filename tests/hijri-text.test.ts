// "AH" after a bare year of the Hijra in a text of islam.museum (tools/ingest/lib/hijri-text.ts, decision D262).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sayHijri } from '../tools/ingest/lib/hijri-text.ts';
import type { DateV } from '../tools/ingest/lib/types.ts';

const y = (n: number): DateV => ({ y: n, p: 'year' });

test('a year with a Hijri month before it, or one that fits the life only as a Hijri year', () => {
  const life = { start: y(1180), end: y(1261) };
  assert.equal(sayHijri('Ibn Darbas (b. 576) — qadi; d. Shawwal 659.', life), 'Ibn Darbas (b. 576 AH) — qadi; d. Shawwal 659 AH.');
  assert.equal(sayHijri('He was killed in 650, on 12 Rabi\' II 650.', { end: y(1252) }), 'He was killed in 650 AH, on 12 Rabi\' II 650 AH.');
  assert.equal(sayHijri('Born b. Ramla 807, arriving Cairo 830.', { start: y(1404), end: y(1480) }), 'Born b. Ramla 807 AH, arriving Cairo 830 AH.');
  assert.equal(sayHijri('In 521 Salah al-Din was not yet born; [521].', { start: y(1127) }), 'In 521 AH Salah al-Din was not yet born; [521 AH].');
});

test('a year of the common era, a count, a page and a year that is marked stay as they are', () => {
  const life = { start: y(1180), end: y(1261) };
  for (const s of ['He died in 1261.', 'd. 659 AH', 'He heard 700 shaykhs in 60 towns.', 'p. 576', 'vol. 3, 576', '659/1261', 'It has 659 pages.', 'a 500-page book', '(576–659 AH)', '{cite:suluk 576}'])
    assert.equal(sayHijri(s, life), s);
  // A year that fits as a year of the common era too: a life of the early centuries.
  assert.equal(sayHijri('He died in 661.', { start: y(600), end: y(661) }), 'He died in 661.');
  // A record with no date says nothing about its years.
  assert.equal(sayHijri('He died in 650.', {}), 'He died in 650.');
});
