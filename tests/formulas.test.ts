// Typed honorifics in harvested text (tools/ingest/lib/formulas.ts): what the ingest takes away, what it leaves,
// and what the check reports.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { honorificProblems } from '../tools/check/honorifics.ts';
import { findHonorific, stripHonorifics } from '../tools/ingest/lib/formulas.ts';
import { recordLine } from '../tools/ingest/lib/jsonl.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';

test('the formulas are taken away and the words around them keep one space', () => {
  assert.equal(stripHonorifics('يعقوب عليه السلام'), 'يعقوب');
  assert.equal(stripHonorifics('مسجد السيدة زينب رضي الله عنها وارضاها'), 'مسجد السيدة زينب');
  assert.equal(stripHonorifics('the Prophet (peace be upon him) said'), 'the Prophet said');
  assert.equal(stripHonorifics('Muhammad \uFDFA was'), 'Muhammad was');
  assert.equal(stripHonorifics('Abu Bakr (may Allah be pleased with him), the first caliph'), 'Abu Bakr, the first caliph');
  assert.equal(stripHonorifics('النبي صَلَّى اللهُ عَلَيْهِ وَسَلَّمَ قال'), 'النبي قال', 'with vowel marks');
});

test('words that only look like a formula stay', () => {
  for (const t of ['the sun god (Ra) rose', 'Sallam street', 'عليه السلامة', 'كتاب التوحيد لله عز وجل', 'a saw (the tool)']) {
    assert.equal(stripHonorifics(t), t);
    assert.equal(findHonorific(t), undefined);
  }
});

test('a record line is written without the formula, and a name that becomes a double is written once', () => {
  const rec = {
    id: 'person/x', kind: 'person', label: 'Jacob in Islam',
    names: [{ t: 'يعقوب', lang: 'ar', s: 0 }, { t: 'يعقوب عليه السلام', lang: 'ar', type: 'variant', s: 0 }, { t: 'jwnw', lang: 'egy-Latn', type: 'variant', s: 0 }, { t: 'jwnw', lang: 'egy-Latn', type: 'ancient', s: 0 }],
    src: [{ id: 'source/wikidata' }], prov: { by: 'test', v: 1 },
  } as unknown as Rec;
  const out = JSON.parse(recordLine(rec)) as { names: { t: string; type?: string }[] };
  assert.deepEqual(out.names.map((n) => n.t), ['يعقوب', 'jwnw']);
  assert.equal(out.names[1].type, 'ancient', 'the type that says more is kept');
});

test('the check reports a formula in a text of a record and in prose, and not in a file name', () => {
  const line = (o: object) => JSON.stringify(o);
  assert.equal(honorificProblems('data/person/a.jsonl', line({ id: 'person/a', names: [{ t: 'يوسف عليه السلام' }] })).length, 1);
  assert.equal(honorificProblems('data/place/a.jsonl', line({ id: 'place/a', x: { p18: 'مسجد الحسين رضي الله عنه.jpg' }, src: [{ url: 'https://example.org/رضي الله عنه' }] })).length, 0);
  assert.equal(honorificProblems('content/en/period/a.md', 'Amr ibn al-As (may God be pleased with him) led the army.\n').length, 1);
  assert.equal(honorificProblems('content/en/period/a.md', 'Amr ibn al-As led the army.\n').length, 0);
});
