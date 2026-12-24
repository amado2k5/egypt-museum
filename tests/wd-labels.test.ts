// The name of an entity: Wikidata keeps a name that many languages write the same way once, under "mul" (tools/ingest/lib/wd.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelsOf } from '../tools/ingest/lib/wd.ts';

test('the English label, then the label of all languages, then the title of the English article', () => {
  assert.deepEqual(labelsOf({ en: { value: 'Cairo' }, mul: { value: 'Kairo' }, ar: { value: 'القاهرة' } }, 'Cairo (city)'), { en: 'Cairo', ar: 'القاهرة' });
  assert.deepEqual(labelsOf({ mul: { value: 'Mahmoud Reda' }, ar: { value: 'محمود رضا' } }, undefined), { en: 'Mahmoud Reda', ar: 'محمود رضا' });
  assert.deepEqual(labelsOf({ ar: { value: 'مقبرة واه' } }, 'Tomb of Wah (Thebes)'), { en: 'Tomb of Wah', ar: 'مقبرة واه' });
  assert.deepEqual(labelsOf(undefined, undefined), { en: undefined, ar: undefined });
});

test('an English label in Arabic letters is an Arabic one, and stays only where there is no other', () => {
  assert.deepEqual(labelsOf({ en: { value: 'الاهرام' } }, 'Al-Ahram'), { en: 'Al-Ahram', ar: 'الاهرام' });
  assert.deepEqual(labelsOf({ en: { value: 'البرلس' } }, undefined), { en: 'البرلس', ar: 'البرلس' });
});
