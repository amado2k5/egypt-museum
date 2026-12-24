// The well-known subjects (schema/gaps.json): a record or a written reason, and never a silent loss.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gapProblems, gapReader, gapsFile, isWellKnown, type Gaps, type RecordKeys } from '../tools/ingest/lib/gaps.ts';
import type { WdEntity } from '../tools/ingest/lib/wd.ts';

const keys = (): RecordKeys => ({
  ids: new Set(['topic/egyptian-pound', 'deity/seshat', 'object/stela']),
  byWikidata: new Map([['Q1', 'topic/egyptian-pound'], ['Q2', 'deity/seshat']]),
  joined: new Map([['Q3', 'object/stela']]),
});
const list = (subjects: string[][], left: string[][] = []): Gaps => ({ about: '', subjects, left });

test('a subject has its record, by its own Wikidata id or by a join', () => {
  assert.deepEqual(gapProblems(list([['Q1', 'Egyptian pound', 'topic/egyptian-pound'], ['Q3', 'Stela', 'object/stela']], [['Q9', 'Foie gras', 'A French dish by its description']]), keys()), []);
});

test('a subject that has lost its record is a problem', () => {
  const k = keys(); k.ids.delete('deity/seshat'); k.byWikidata.delete('Q2');
  assert.match(gapProblems(list([['Q2', 'Seshat', 'deity/seshat']]), k).join(), /there is no record deity\/seshat/);
  // The record is there, and it is the record of something else.
  assert.match(gapProblems(list([['Q7', 'Khopesh', 'deity/seshat']]), keys()).join(), /does not carry this Wikidata id/);
  assert.deepEqual(gapProblems(list([['Q7', 'Khopesh', 'deity/seshat', 'made from books']]), keys()), []);
});

test('a subject that is left out has a reason and no record, and no subject has two rows', () => {
  assert.match(gapProblems(list([], [['Q9', 'Foie gras', '']]), keys()).join(), /no reason/);
  assert.match(gapProblems(list([], [['Q1', 'Egyptian pound', 'A reason that is long enough']]), keys()).join(), /is its record/);
  assert.match(gapProblems(list([['Q1', 'Egyptian pound', 'topic/egyptian-pound'], ['Q1', 'Egyptian pound', 'topic/egyptian-pound']]), keys()).join(), /two rows/);
});

test('the ingest names a well-known subject of Egypt that has no class and no reason', () => {
  const e = (q: string, nsl: number, p17: string) => ({ q, en: q, nsl, sl: {}, c: { P17: [p17] } }) as unknown as WdEntity;
  assert.equal(isWellKnown(e('Q5', 60, 'Q79')), true);
  assert.equal(isWellKnown(e('Q5', 3, 'Q79')), false);
  assert.equal(isWellKnown(e('Q5', 60, 'Q142')), false);
  const r = gapReader({ left: [['Q9', 'Foie gras', 'why']] });
  for (const x of [e('Q5', 60, 'Q79'), e('Q9', 60, 'Q79'), e('Q6', 3, 'Q79')]) r.meet(x);
  assert.equal(r.unknown().length, 1);
  assert.match(r.unknown()[0]!, /^Q5 /);
});

test('the list of today holds subjects that the museum once lacked', () => {
  const names = new Set(gapsFile().subjects.map((r) => r[2]));
  for (const id of ['topic/egyptian-pound', 'topic/khopesh', 'deity/seshat', 'deity/ammit', 'place/cataracts-of-the-nile', 'group/egyptair', 'monument/cairo-international-stadium']) assert.ok(names.has(id), id);
});
