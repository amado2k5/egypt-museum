// The repairs of single records (schema/record-fixes.json) and the rules of dates that go with them (decision D260).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { betterLine, fixesFile, formerTable, leftOutReader, textReader, withFormer } from '../tools/ingest/lib/fixes.ts';
import { activeText, chaptersOfSpan, signIsMissing, twoParents } from '../tools/ingest/lib/chronology.ts';
import type { Rel } from '../tools/ingest/lib/types.ts';

test('a statement that the table names is left out, and a row that finds nothing stops the run', () => {
  const rows = [['Q1', 'Fath al-Bari', 'P577', '+1372-00-00', 'why'], ['Q2', 'Tomb of Hetpet', 'P625', '28.76662,29.23208', 'why'], ['Q3', 'Qutuz', 'P27', 'Q12536', 'why']];
  const reader = leftOutReader(rows);
  const a = { q: 'Q1', en: 'Fath al-Bari', c: { P577: [{ t: '+1372-00-00', p: 9 }], P50: ['Q9'] } };
  const b = { q: 'Q2', en: 'Tomb of Hetpet', c: { P625: [[28.76662, 29.23208]] } };
  reader.apply(a); reader.apply(b);
  assert.deepEqual(a.c, { P50: ['Q9'] });
  assert.deepEqual(b.c, {});
  assert.throws(() => reader.done(), /Q3 "Qutuz" has no P27/);
  // One of two values goes, with its qualifiers; the other stays.
  const c = { q: 'Q3', en: 'Qutuz', c: { P27: [{ v: 'Q12536', q: {} }, 'Q79'] } };
  reader.apply(c);
  assert.deepEqual(c.c, { P27: ['Q79'] });
  assert.doesNotThrow(() => reader.done());
  assert.throws(() => leftOutReader(rows).apply({ q: 'Q1', en: 'Another label', c: {} }), /expects the label/);
});

test('words of islam.museum are changed, and words that no text has stop the run', () => {
  const texts = textReader([['*', 'Ubaydid', 'Fatimid', 'why'], ['person/x', 'routed and killed', 'defeated and killed', 'why']]);
  assert.equal(texts.apply('person/y', 'the sixth Ubaydid caliph, routed and killed'), 'the sixth Fatimid caliph, routed and killed');
  assert.throws(() => texts.done(), /person\/x/);
  assert.equal(texts.apply('person/x', 'routed and killed Faraj'), 'defeated and killed Faraj');
  assert.equal(texts.done().size, 2);
});

test('a former id leads to a record of today, once', () => {
  assert.throws(() => formerTable([['a/x', 'a/y'], ['a/x', 'a/z']]), /twice/);
  assert.throws(() => formerTable([['a/x', 'a/y'], ['a/y', 'a/z']]), /former id too/);
  assert.deepEqual(withFormer('a/y', ['a/w'], new Map([['a/x', 'a/y']])), ['a/w', 'a/x']);
  // A row that sends the address to another record takes it from the record that had it.
  assert.equal(withFormer('a/v', ['a/x'], new Map([['a/x', 'a/y']])), undefined);
  assert.deepEqual(withFormer('a/v', ['a/u', 'a/x'], new Map([['a/x', 'a/y']])), ['a/u']);
});

test('every row of the table has its evidence', () => {
  const f = fixesFile();
  for (const [name, at] of [['leftOut', 4], ['labels', 3], ['descs', 4], ['texts', 3], ['wikidataOf', 4], ['imSame', 3], ['onePerson', 3], ['pleiadesOf', 4]] as const) {
    for (const row of f[name] as string[][]) assert.ok((row[at] ?? '').length >= 10, `${name}: ${row[0]} has no evidence`);
  }
  for (const row of [...f.dates, ...f.rels]) assert.ok(row.src.loc && row.says.length > 10, `${row.wikidata}: no page or no words of the page`);
});

test('a state stands in the chapters that it lived in', () => {
  const y = (n: number) => ({ y: n, p: 'year' as const });
  // Hatti began ten years before the end of the Middle Kingdom: it is a state of the time after it.
  assert.deepEqual(chaptersOfSpan(y(-1650), y(-1178)), ['period/new-kingdom', 'period/second-intermediate']);
  assert.deepEqual(chaptersOfSpan(y(1250), y(1517)), ['period/burji-mamluk', 'period/bahri-mamluk']);
  assert.deepEqual(chaptersOfSpan(y(1899), y(1956)), ['period/kingdom', 'period/british-occupation']);
  assert.deepEqual(chaptersOfSpan(y(1899), undefined), []);
});

test('an ancient Egyptian who died in 1259 lost a minus', () => {
  const y = (n: number) => ({ y: n, p: 'year' as const });
  assert.equal(signIsMissing('Ancient Egyptian high priest', undefined, y(1259)), true);
  assert.equal(signIsMissing('18th Dynasty', undefined, y(1478)), true);
  assert.equal(signIsMissing('Ancient Egyptian astrologer', y(380), y(500)), false);
  assert.equal(signIsMissing('Poet of ancient Egypt studies', y(1935), undefined), false);
});

test('a century in which a person was active is said in words', () => {
  assert.equal(activeText({ y: 300, p: 'century' }, { y: 300, p: 'century' }), '3rd century');
  assert.equal(activeText({ y: 400, p: 'century' }, { y: 500, p: 'century' }), '4th century to 5th century');
  assert.equal(activeText({ y: 1978, p: 'year' }, { y: 2008, p: 'year' }), '1978/2008');
});

test('two fathers of an ancient Egyptian are uncertain; the second father of a Roman adopted him', () => {
  const two = (): Rel[] => [['child_of', 'person/seti-ii', { role: 'father' }], ['child_of', 'person/amenmesse', { role: 'father' }], ['child_of', 'person/x', { role: 'mother' }]];
  const old = two();
  assert.equal(twoParents(old, -1191), 2);
  assert.deepEqual(old.map((r) => r[2]!.cert), ['uncertain', 'uncertain', undefined]);
  assert.equal(twoParents(two(), 14), 0);
  assert.equal(twoParents(two(), undefined), 0);
});

test('a join keeps the line that says more', () => {
  const big = 'The larger of the two temples at Abu Simbel, dedicated to the triad of Amun, Ra-Horakhty, and Ptah. The temple was relocated between 1964 and 1968.';
  assert.equal(betterLine(undefined, big), 'The larger of the two temples at Abu Simbel, dedicated to the triad of Amun, Ra-Horakhty, and Ptah.');
  assert.equal(betterLine('temple', big), betterLine(undefined, big));
  assert.equal(betterLine('ancient Egyptian temple of the time of Ramesses II', big), undefined);
  assert.equal(betterLine(undefined, 'An ancient place, cited: BAtlas 75 E1 Serapeum'), undefined);
  assert.equal(betterLine('temple', 'A temple.'), undefined);
});

test('a name of somebody else goes from the names of the entity, and a row that finds none stops the run', () => {
  const reader = leftOutReader([['Q1', 'Mary', 'name', 'مارية القبطية', 'why']]);
  const e = { q: 'Q1', en: 'Mary', ar: 'مارية القبطية', aar: ['مارية', 'مارية القبطية'], c: {} };
  reader.apply(e);
  assert.deepEqual([e.ar, e.aar], [undefined, ['مارية']]);
  reader.done();
  const unused = leftOutReader([['Q1', 'Mary', 'name', 'another', 'why']]);
  unused.apply({ q: 'Q1', en: 'Mary', aar: ['مارية'], c: {} });
  assert.throws(() => unused.done(), /has no name with the value "another"/);
});
