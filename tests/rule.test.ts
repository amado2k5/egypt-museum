// Tests of the reading of a statement of rule from the stored Wikidata (tools/ingest/lib/rule.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describedAsNoKing, officeDates, officeStatements, ruleFile, ruleReader, samePerson, withoutBareRepeats, type RuleFile }
  from '../tools/ingest/lib/rule.ts';
import type { WdEntity } from '../tools/ingest/lib/wd.ts';

// The ids of these tests are invented: they have the shape of an id and name nothing.
const ABOUT = new Set(['Q90000001']);
const time = (t: string, p: number) => ({ t, p, j: 1 });
const entity = (c: WdEntity['c']): WdEntity => ({ q: 'Q1', en: 'X', sl: {}, nsl: 0, c });

test('the dates of an office are never sharper than the source', () => {
  // To the year, the month or the day: the year.
  assert.deepEqual(officeDates({ v: 'Q9', q: { P580: time('-1479-00-00', 9), P582: time('-1457-00-00', 9) } }, ABOUT), { from: -1479, to: -1457 });
  assert.deepEqual(officeDates({ v: 'Q9', q: { P580: time('+1936-04-28', 11), P582: time('+1952-07-26', 11) } }, ABOUT), { from: 1936, to: 1952 });
  assert.deepEqual(officeDates({ v: 'Q9', q: { P580: time('+0661-07-00', 10) } }, ABOUT), { from: 661 });
  // To the decade, the century or the millennium: the date is kept whole, and no year is written.
  assert.deepEqual(officeDates({ v: 'Q9', q: { P580: time('-2960-00-00', 8) } }, ABOUT), { fromd: { y: -2960, p: 'decade' } });
  assert.deepEqual(officeDates({ v: 'Q9', q: { P580: time('-3200-00-00', 7), P582: time('-3100-00-00', 7) } }, ABOUT),
    { fromd: { y: -3200, p: 'century' }, tod: { y: -3100, p: 'century' } });
  assert.deepEqual(officeDates({ v: 'Q9', q: { P580: time('+1080-00-00', 9), P582: time('+1080-00-00', 8) } }, ABOUT), { from: 1080, tod: { y: 1080, p: 'decade' } });
  // One moment, where the statement gives no first and no last date.
  assert.deepEqual(officeDates({ v: 'Q9', q: { P585: time('-3500-00-00', 6) } }, ABOUT), { atd: { y: -3500, p: 'millennium' } });
  assert.deepEqual(officeDates({ v: 'Q9', q: { P585: time('+1967-06-09', 11) } }, ABOUT), { at: 1967 });
  assert.deepEqual(officeDates({ v: 'Q9', q: { P580: time('+1966-00-00', 9), P585: time('+1967-06-09', 11) } }, ABOUT), { from: 1966 });
  // A statement with no date, a bare value, and a date that is no date.
  assert.deepEqual(officeDates({ v: 'Q9', q: { P1365: 'Q5' } }, ABOUT), {});
  assert.deepEqual(officeDates('Q9', ABOUT), {});
  assert.deepEqual(officeDates({ v: 'Q9', q: { P580: { t: 'somevalue', p: 9 }, P582: time('-1545-00-00', 9) } }, ABOUT), { to: -1545 });
});

test('the mark of an approximate date is carried over, from one value or from a list', () => {
  const dates = { P580: time('-1333-00-00', 9), P582: time('-1324-00-00', 9) };
  assert.deepEqual(officeDates({ v: 'Q9', q: { ...dates, P1480: 'Q90000001' } }, ABOUT), { from: -1333, to: -1324, circa: true });
  assert.deepEqual(officeDates({ v: 'Q9', q: { ...dates, P1480: ['Q90000002', 'Q90000001'] } }, ABOUT), { from: -1333, to: -1324, circa: true });
  // Another mark is not "about", and a mark on a statement with no date says nothing.
  assert.deepEqual(officeDates({ v: 'Q9', q: { ...dates, P1480: 'Q90000002' } }, ABOUT), { from: -1333, to: -1324 });
  assert.deepEqual(officeDates({ v: 'Q9', q: { P1480: 'Q90000001' } }, ABOUT), {});
});

test('the statements of an office of one person: position held and noble title, the jurisdiction, before and after', () => {
  const e = entity({
    P39: [
      { v: 'Q90000003', q: { P1001: 'Q90000004', P580: time('+0868-00-00', 9), P582: time('+0884-00-00', 9), P1365: 'Q90000005', P1366: 'Q90000006' } },
      { v: { t: '+0868-00-00', p: 9 } },
    ],
    P97: ['Q90000007'],
  });
  assert.deepEqual(officeStatements(e, ABOUT), [
    { office: 'Q90000003', from: 868, to: 884, of: 'Q90000004', replaces: 'Q90000005', replacedBy: 'Q90000006' },
    { office: 'Q90000007' },
  ]);
  // A statement that is "normal beside a preferred one" is left out, as everywhere in the ingest.
  const ranked = entity({ P39: [{ v: 'Q90000007', q: { P580: time('-1550-00-00', 9) }, n: 1 }, { v: 'Q90000007', q: { P580: time('-1545-00-00', 9) } }] });
  assert.deepEqual(officeStatements(ranked, ABOUT), [{ office: 'Q90000007', from: -1545 }]);
});

const FILE: RuleFile = {
  offices: [
    { id: 'topic/pharaoh', wikidata: 'Q90000007', label: 'pharaoh' },
    { id: 'topic/amir', wikidata: 'Q90000003', label: 'Amir', of: ['state/tulunids'] },
  ],
  jurisdictions: [{ id: 'state/tulunids', wikidata: 'Q90000004', label: 'Tulunids' }, { id: 'state/other', wikidata: 'Q90000008', label: 'Other' }],
  about_dates: { qualifier: 'P1480', values: [{ wikidata: 'Q90000001', label: 'circa' }] },
};

test('a statement of rule: the office is on the list, and an office that names no country names a listed state', () => {
  const rule = ruleReader(FILE);
  assert.equal(rule.isRule({ office: 'Q90000007' }), true);
  assert.equal(rule.isRule({ office: 'Q90000009' }), false);
  assert.equal(rule.isRule({ office: 'Q90000003', of: 'Q90000004' }), true);
  // "Amir" of another place, of a listed state that is not a state of this office, and with no jurisdiction.
  assert.equal(rule.isRule({ office: 'Q90000003', of: 'Q90000010' }), false);
  assert.equal(rule.isRule({ office: 'Q90000003', of: 'Q90000008' }), false);
  assert.equal(rule.isRule({ office: 'Q90000003' }), false);
  assert.deepEqual([...rule.about], ['Q90000001']);
  assert.equal(rule.offices.has('topic/amir'), true);
});

test('a statement with no date is left out where the same office has one with a date', () => {
  const list = [{ office: 'a' }, { office: 'a', from: 1 }, { office: 'b' }, { office: 'b' }, { office: 'c', of: 'x' }, { office: 'c', of: 'y', fromd: { y: -3200, p: 'century' as const } }];
  assert.deepEqual(withoutBareRepeats(list), [{ office: 'a', from: 1 }, { office: 'b' }, { office: 'c', of: 'x' }, { office: 'c', of: 'y', fromd: { y: -3200, p: 'century' } }]);
});

test('the years of life of a record and of an entity: a few years apart is one person, a century apart is not', () => {
  const y = (n: number) => ({ y: n, p: 'year' as const });
  assert.equal(samePerson({ start: y(573), end: y(663) }, { born: y(570), died: y(664) }), true);
  assert.equal(samePerson({ end: y(1009) }, { born: y(740), died: y(789) }), false);
  assert.equal(samePerson({ start: y(1383), end: y(1446) }, { born: y(1879), died: y(1927) }), false);
  // One pair agrees: the other date is a difference between two sources.
  assert.equal(samePerson({ start: y(950), end: y(1009) }, { born: y(950), died: y(958) }), true);
  // Nothing to compare: nothing contradicts. A date to the century is not compared.
  assert.equal(samePerson({ start: y(1954) }, { died: y(2020) }), true);
  assert.equal(samePerson(undefined, { born: y(1) }), true);
  assert.equal(samePerson({ end: y(705) }, { born: { y: 700, p: 'century' } }), true);
  assert.equal(samePerson({ end: { y: 1009, p: 'circa' } }, { died: y(789) }), false);
});

test('schema/rulers.json: every office has a Wikidata id of its own, and an office "of" a state names a listed jurisdiction', () => {
  const file = ruleFile();
  const qs = file.offices.map((o) => o.wikidata);
  for (const q of qs) assert.match(q, /^Q\d+$/);
  assert.equal(new Set(qs).size, qs.length);
  assert.equal(new Set(file.offices.map((o) => o.id)).size, file.offices.length);
  const states = new Set(file.jurisdictions.map((j) => j.id));
  for (const o of file.offices) for (const s of o.of ?? []) assert.ok(states.has(s), `${o.id}: ${s} is not a listed jurisdiction`);
  assert.equal(file.about_dates.qualifier, 'P1480');
  assert.ok(file.about_dates.values.length > 0);
});

test('the office of a pharaoh with no year is not told of a person whom the source describes as somebody else', () => {
  for (const d of ['Egyptian architect', 'Queen consort of Egypt, c. 1560–1530 BCE', 'Great Royal Wife of the Egyptian pharaoh Amenhotep III', 'ancient Egyptian prince and vizier', 'ancient Egyptian treasurer', 'eldest son of Ramesses II'])
    assert.equal(describedAsNoKing(d), true, d);
  for (const d of [undefined, 'Egyptian pharaoh', 'ancient Egyptian prince or king', 'Egyptian Ptolemaic prince, ruler of Cyprus', 'Egyptian high priest of Amun', 'Queen regnant of Cyrenaica and queen of Ptolemaic Egypt', 'ancient Egyptian queen'])
    assert.equal(describedAsNoKing(d), false, d);
});
