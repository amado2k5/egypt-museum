import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordLine, tidy, tidyText, oneRowPerSource } from '../tools/ingest/lib/jsonl.ts';
import { isSlug, slugify } from '../tools/ingest/lib/slug.ts';

test('tidy removes direction controls and stray spaces and keeps line ends', () => {
  assert.equal(tidy('  Pope  Athanasios\u00a0III '), 'Pope Athanasios III');
  assert.equal(tidy('\u202bمسجد\u202c'), 'مسجد');
  assert.equal(tidy('a \n b'), 'a\nb');
  assert.equal(tidy('Underwood &amp; Underwood; Ka&#39;ba'), "Underwood & Underwood; Ka'ba");
  assert.equal(tidy('e\u0301'), '\u00e9');
});

test('a record line has a fixed key order and no empty values', () => {
  const line = recordLine({
    prov: { by: 'test', v: 1 }, src: [{ id: 'source/x' }], label: ' A  label ', kind: 'person', id: 'person/a',
    names: [], desc: '',
  });
  assert.equal(line, '{"id":"person/a","kind":"person","label":"A label","src":[{"id":"source/x"}],"prov":{"by":"test","v":1}}');
});

test('slugs are ASCII, lower case and never a reserved name', () => {
  assert.equal(slugify('Ḥatshepsut'), 'hatshepsut');
  assert.equal(slugify('Abū Ṣīr al-Malaq'), 'abu-sir-al-malaq');
  assert.equal(slugify('NUL'), 'nul-0');
  assert.equal(slugify('مصر'), '');
  assert.equal(isSlug('con'), false);
  assert.equal(isSlug('kom-ombo'), true);
  assert.equal(isSlug('Kom-Ombo'), false);
});

test('tidyText removes two slips of typing from labels, and nothing else', () => {
  assert.equal(tidyText('\u25cc\u0650Abdul Megid'), 'Abdul Megid');
  assert.equal(tidyText('Hussein \u0650Abdo Khalil'), 'Hussein Abdo Khalil');
  assert.equal(tidyText('Culture Palaces. \u064e'), 'Culture Palaces.');
  assert.equal(tidyText('Greek Army \u039ffficer'), 'Greek Army Officer');
  // Arabic keeps its vowel marks, Greek stays Greek, and a mark that is shown on purpose stays.
  assert.equal(tidyText('\u0645\u064f\u062d\u064e\u0645\u0651\u062f'), '\u0645\u064f\u062d\u064e\u0645\u0651\u062f');
  assert.equal(tidyText('\u039f\u03be\u03cd\u03c1\u03c5\u03b3\u03c7\u03bf\u03c2'), '\u039f\u03be\u03cd\u03c1\u03c5\u03b3\u03c7\u03bf\u03c2');
  assert.equal(tidyText('the kasra (\u25cc\u0650) is a vowel mark'), 'the kasra (\u25cc\u0650) is a vowel mark');
});

test('a record keeps a file name exactly, and tidies its label', () => {
  const line = recordLine({ id: 'person/x', cls: 'person', label: '\u25cc\u0650Abdul', x: { p18: '\u25cc\u0650Abdul.jpg' } } as never);
  const rec = JSON.parse(line);
  assert.equal(rec.label, 'Abdul');
  assert.equal(rec.x.p18, '\u25cc\u0650Abdul.jpg');
});

test('two equal rows of a source become one, and every number still points to its source', () => {
  const a = { id: 'source/wikidata', loc: 'Q1' }, b = { id: 'source/breasted', loc: 'p. 5' }, c = { id: 'source/ebers', loc: 'p. 7' };
  const rec = { id: 'monument/x', names: [{ t: 'X', lang: 'en', s: 2 }], start: { y: 5, s: 3 }, rel: [['part_of', 'place/y', { s: 1 }], ['part_of', 'place/z', { s: 3 }]], src: [a, b, a, c] };
  oneRowPerSource(rec);
  assert.deepEqual(rec.src, [a, b, c]);
  assert.equal(rec.names[0]!.s, 0);
  assert.equal(rec.start.s, 2);
  assert.deepEqual(rec.rel.map((e) => (e[2] as { s: number }).s), [1, 2]);
});

test('the note of a source with an address has no full stop at its end: the page writes one', () => {
  const src = [{ id: 'source/wikidata', url: 'https://www.wikidata.org/wiki/Q1', note: 'The first. The second.' }, { id: 'source/wikidata', note: 'No address.' }];
  const rec = JSON.parse(recordLine({ id: 'place/x', kind: 'village', label: 'X', src, prov: { by: 'test', v: 1 } } as never));
  assert.deepEqual(rec.src.map((s: { note: string }) => s.note), ['The first. The second', 'No address.']);
});
