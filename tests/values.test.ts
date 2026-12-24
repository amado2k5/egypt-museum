// The lists of occupations, offices and titles that were read, and the checks of the words of a record (decision D260).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { longestLife, notAtOneTime } from '../tools/check/lives.ts';
import { rawProblems } from '../tools/check/words.ts';
import { VALUE_KINDS, valueProblems, valueReader, valuesFile, type Values } from '../tools/ingest/lib/values.ts';

const empty = { known: [], out: {}, as: {} };
const lists: Values = { occupation: { known: ['physician', 'sheikh'], out: { 'holocaust denier': 'a judgement' }, as: { Shaykh: 'sheikh' } }, office: { known: ['vizier'], out: { onychomycosis: 'a disease of the nails' }, as: {} }, title: empty };

test('only a value that was read is printed, and a value that nobody has read stops the run', () => {
  const r = valueReader(lists);
  assert.equal(r.read('office', 'vizier', 'person/a'), 'vizier');
  assert.equal(r.read('occupation', 'Shaykh', 'person/a'), 'sheikh');
  assert.equal(r.read('office', 'onychomycosis', 'person/menkaure'), undefined);
  assert.equal(r.read('occupation', 'holocaust denier', 'person/b'), undefined);
  // Two spaces, and a mark that nobody sees.
  assert.equal(r.read('occupation', 'physician\u200e ', 'person/a'), 'physician');
  assert.doesNotThrow(() => r.done());
  assert.equal(r.read('office', 'Pseudaleurolobus', 'person/abd-rab-el-nabi'), undefined);
  assert.throws(() => r.done(), /does not know 1 value[\s\S]*office "Pseudaleurolobus" on person\/abd-rab-el-nabi/);
});

test('schema/values.json: no value is known and left out, every new word is known, and every row has a reason', () => {
  const file = valuesFile();
  for (const k of VALUE_KINDS) {
    const known = new Set(file[k].known);
    assert.equal(known.size, file[k].known.length, `${k}: a value stands twice`);
    for (const [v, why] of Object.entries(file[k].out)) { assert.ok(!known.has(v), `${k}: "${v}" is known and left out`); assert.ok(why.trim().length > 3, v); }
    for (const [v, to] of Object.entries(file[k].as)) { assert.ok(!known.has(v), `${k}: "${v}" is known and has another word`); assert.ok(known.has(to), `${k}: "${to}" is not known`); }
  }
  for (const v of ['onychomycosis', 'Pseudaleurolobus']) assert.ok(file.office.out[v], v);
  for (const v of ['prophet of Islam', 'holocaust denier']) assert.ok(file.occupation.out[v], v);
});

test('the check names a value that is not on the list, and leaves other facts alone', () => {
  const known = new Map(VALUE_KINDS.map((k) => [k, new Set(lists[k].known)]));
  assert.deepEqual(valueProblems([{ k: 'office', v: 'vizier' }, { k: 'medium', v: 'granite' }], known), []);
  assert.equal(valueProblems([{ k: 'office', v: 'a nail' }], known).length, 1);
});

test('raw marks, empty words and "BC" are found in a record; the title of a printed book is not read', () => {
  const rec = (label: string, desc?: string, facts: { k: string; v: string; s: number }[] = []) => ({ id: 'object/x', label, desc, facts });
  assert.deepEqual(rawProblems(rec('Scarab', 'A scarab of faience', [{ k: 'date', v: 'ca. 1400 BCE', s: 0 }])), []);
  assert.equal(rawProblems(rec('Scarab', 'From [[Karnak]]')).length, 1);
  assert.equal(rawProblems(rec('Scarab', undefined, [{ k: 'credit line', v: 'nan', s: 0 }])).length, 1);
  assert.equal(rawProblems(rec('Scarab', undefined, [{ k: 'date', v: 'ca. 1400 B.C.', s: 0 }])).length, 1);
  assert.deepEqual(rawProblems({ id: 'source/x', label: 'A book , printed so', desc: undefined, facts: [] }), []);
});

test('ties between people who did not live at one time', () => {
  const p = (id: string, a?: number, b?: number, prec: 'year' | 'century' = 'year') => ({ id, ...(a !== undefined ? { start: { y: a, p: prec } } : {}), ...(b !== undefined ? { end: { y: b, p: prec } } : {}) });
  // A father can die before the birth of his child, by less than a year.
  assert.equal(notAtOneTime('child_of', p('person/a', 1901), p('person/b', 1850, 1900)), undefined);
  assert.match(notAtOneTime('child_of', p('person/a', 1910), p('person/b', 1850, 1900))!, /the parent died in 1900/);
  assert.match(notAtOneTime('spouse_of', p('person/a', 1915, 1959), p('person/b', 1834, 1911))!, /the other died in 1911/);
  assert.match(notAtOneTime('student_of', p('person/a', 900, 950), p('person/b', 960, 1000))!, /the other was born in 960/);
  assert.match(notAtOneTime('participated_in', p('person/a', 1753, 1798), p('event/wars', 1803, 1815))!, /before the event/);
  // A date to the century is not compared to the year, and a sibling can be born after a death.
  assert.equal(notAtOneTime('child_of', p('person/a', 1910), p('person/b', 1801, 1900, 'century')), undefined);
  assert.equal(notAtOneTime('sibling_of', p('person/a', 1910), p('person/b', 1850, 1900)), undefined);
  // Rough dates that lie widely apart are found too: Sitamun, daughter of Amenhotep III, was no sister of Amenhotep I.
  assert.match(notAtOneTime('sibling_of', { id: 'person/sitamun', start: { y: -1370, p: 'circa' }, end: { y: -1300, p: 'decade' } }, { id: 'person/amenhotep-i', start: { y: -1600, p: 'century' }, end: { y: -1506, p: 'circa' } })!, /at least 106 years apart/);
  assert.equal(notAtOneTime('child_of', p('person/a', -2600, -2550, 'century'), p('person/b', -2550, -2500, 'century')), undefined);
  assert.deepEqual(longestLife({ start: { y: -1370, p: 'circa' } }), [-1385, -1275]);
  assert.equal(longestLife({}), undefined);
});
