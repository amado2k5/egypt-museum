// The guard of names: insults from "also known as" lines never reach a record; stage names that a reader approved do.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { recordLine, unfitDescription } from '../tools/ingest/lib/jsonl.ts';
import { holdsInsult, related, wordHash } from '../tools/ingest/lib/names-guard.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';

const person = (names: string[], more: object = {}): string[] =>
  ((JSON.parse(recordLine({ id: 'person/test', kind: 'person', label: 'Test', names: names.map((t) => ({ t, lang: 'ar', s: 0 })), prov: { by: 'ingest/wikidata', v: 1 }, ...more } as unknown as Rec)) as Rec).names ?? []).map((n) => n.t);

test('an alias that has nothing in common with the name of a modern person is dropped', () => {
  assert.deepEqual(person(['سامي جوهر', 'سامي محمد جوهر', 'نزيف مخي']), ['سامي جوهر', 'سامي محمد جوهر']);
  // A person of the Middle Ages has other names by right (a throne name, a nickname).
  assert.deepEqual(person(['المظفر قطز', 'سيف الدين'], { start: { y: 1230, p: 'year' } }), ['المظفر قطز', 'سيف الدين']);
});

test('two spellings of one name stay, and an approved name stays', () => {
  assert.ok(related('علي جاجارين', 'علي قاقرين'));
  assert.ok(related('رودوكاناكس', 'رودو كناكس'));
  assert.ok(!related('محمود شلتوت', 'الإمام الأكبر'));
  const adel = JSON.parse(recordLine({ id: 'person/adel-emam', kind: 'person', label: 'Adel Emam', names: [{ t: 'عادل إمام', lang: 'ar', s: 0 }, { t: 'الزعيم', lang: 'ar', s: 0 }], prov: { by: 'ingest/wikidata', v: 1 } } as unknown as Rec)) as Rec;
  assert.equal(adel.names?.length, 2);
});

test('a note in brackets and a birthday are no names', () => {
  assert.deepEqual(person(['أحمد سمير', 'أحمد سمير (لاعب كرة قدم مواليد ١٩٨١)', 'أحمد سمير مواليد ١٩٨١']), ['أحمد سمير']);
  assert.deepEqual(person(['عملة جنيه (مغناطيسية) (2005)']), ['عملة جنيه']);
});

test('the words of the list are found in a name, also with vowel marks and beside a real name', () => {
  // The words themselves do not stand in the repository: the test takes a harmless word and its hash.
  assert.equal(wordHash('الكِتاب'), wordHash('الكتاب'));
  assert.ok(!holdsInsult('محمد عبد الوهاب', true));
});

test('a description in Arabic letters, or one that calls a home a slum, is not shown', () => {
  assert.ok(unfitDescription('place/x', 'منطقة في القاهرة'));
  assert.ok(unfitDescription('place/x', 'Slum area in Cairo'));
  assert.ok(!unfitDescription('place/x', 'Quarter of Cairo (القاهرة)'));
  assert.ok(!unfitDescription('source/x', 'كتاب في التاريخ'));
});

test('no record in the repository would change if it were written again', () => {
  const changed: string[] = [];
  for (const cls of readdirSync(join(ROOT, 'data'))) {
    for (const f of readdirSync(join(ROOT, 'data', cls)).filter((x) => x.endsWith('.jsonl'))) {
      for (const line of readFileSync(join(ROOT, 'data', cls, f), 'utf8').split('\n')) if (line && recordLine(JSON.parse(line) as Rec) !== line) changed.push(line.slice(0, 60));
    }
  }
  assert.deepEqual(changed.slice(0, 5), [], 'run: node tools/ingest/retidy.ts');
});
