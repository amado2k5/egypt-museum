import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordLine, tidy } from '../tools/ingest/lib/jsonl.ts';
import { isSlug, slugify } from '../tools/ingest/lib/slug.ts';

test('tidy removes direction controls and stray spaces and keeps line ends', () => {
  assert.equal(tidy('  Pope  Athanasios\u00a0III '), 'Pope Athanasios III');
  assert.equal(tidy('\u202bمسجد\u202c'), 'مسجد');
  assert.equal(tidy('a \n b'), 'a\nb');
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
