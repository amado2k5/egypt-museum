// Tests of the calendar: which record belongs to which century, year and day; the rulers in order; the gaps.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { DATA, ROOT } from '../tools/ingest/lib/paths.ts';
import { wdLabels } from '../tools/ingest/lib/wd.ts';
import {
  allDays, byReign, calendarOf, centuriesOf, centuryUrl, centuryYears, chaptersIn, dateWords, dayKey, dayName,
  dayNeighbours, daysOf, dayUrl, eraNumber, eraSlug, gapsIn, isExact, knowsCentury, officeWords, ownYears, reignsIn, reignsOf,
  reignWords, reignYears, ruleYears, rulersByChapter, surpriseList, whenWords, yearsBetween, yearsOf, yearsOfAt, yearsWords, yearUrl,
  type Item, type Reign, type RulerRules,
} from '../site/lib/calendar.ts';
import { spansChapters } from '../site/lib/store.ts';

const item = (cls: string, more: Partial<Item> = {}): Item => ({ id: `${cls}/x`, cls, label: 'X', ...more });

test('addresses: a year and a century before the common era end in -bce, and a slug reads back', () => {
  assert.equal(yearUrl(1952), '/year/1952/');
  assert.equal(yearUrl(-664), '/year/664-bce/');
  assert.equal(centuryUrl(15), '/century/15/');
  assert.equal(centuryUrl(-15), '/century/15-bce/');
  assert.equal(dayUrl(7, 23), '/day/07-23/');
  assert.equal(dayKey(2, 29), '02-29');
  assert.equal(dayName(7, 23), '23 July');
  for (const n of [1, 15, 1952, -1, -664, -3100]) assert.equal(eraNumber(eraSlug(n)), n);
  for (const bad of ['0', '-5', '05', '15-BCE', 'x', '']) assert.equal(eraNumber(bad), undefined);
});

test('the calendar has 366 days, in order', () => {
  const days = allDays();
  assert.equal(days.length, 366);
  assert.deepEqual(days[0], [1, 1]);
  assert.deepEqual(days[59], [2, 29]);
  assert.deepEqual(days[365], [12, 31]);
});

test('the years of a century, with no year 0', () => {
  assert.deepEqual(centuryYears(1), [1, 100]);
  assert.deepEqual(centuryYears(15), [1401, 1500]);
  assert.deepEqual(centuryYears(-1), [-100, -1]);
  assert.deepEqual(centuryYears(-15), [-1500, -1401]);
  assert.equal(yearsBetween(1401, 1500), 99);
  assert.equal(yearsBetween(-30, 14), 43);
  assert.equal(yearsBetween(-1, 1), 1);
});

test('precision: a year page takes the year or finer, a century page takes all but the millennium', () => {
  assert.equal(isExact({ y: 1952, p: 'year' }), true);
  assert.equal(isExact({ y: 1952, m: 7, p: 'month' }), true);
  assert.equal(isExact({ y: 1952, m: 7, d: 23, p: 'day' }), true);
  for (const p of ['circa', 'decade', 'century', 'millennium'] as const) assert.equal(isExact({ y: 1250, p }), false);
  // A date that does not say its precision is not taken as exact.
  assert.equal(isExact({ y: 1250 }), false);
  assert.equal(isExact(undefined), false);
  for (const p of ['year', 'circa', 'decade', 'century'] as const) assert.equal(knowsCentury({ y: 1250, p }), true);
  assert.equal(knowsCentury({ y: -3000, p: 'millennium' }), false);
  assert.equal(knowsCentury({ y: 0, p: 'year' }), false);
});

test('year pages: two moments for a life, one year for a thing, no year for a span of making', () => {
  assert.deepEqual(yearsOf(item('person', { start: { y: 1881, p: 'year' }, end: { y: 1938, m: 11, d: 10, p: 'day' } })), [1881, 1938]);
  // A birth "about 1250" is on no year page; the death in 1310 is.
  assert.deepEqual(yearsOf(item('person', { start: { y: 1250, p: 'circa' }, end: { y: 1310, p: 'year' } })), [1310]);
  assert.deepEqual(yearsOf(item('event', { start: { y: 1952, m: 7, d: 23, p: 'day' }, end: { y: 1952, m: 7, d: 26, p: 'day' } })), [1952]);
  assert.deepEqual(yearsOf(item('state', { start: { y: -305, p: 'year' }, end: { y: -30, p: 'year' } })), [-305, -30]);
  // An object "664–525 BCE" was made in some year of the span: it is on no year page.
  assert.deepEqual(yearsOf(item('object', { start: { y: -664, p: 'year' }, end: { y: -525, p: 'year' } })), []);
  assert.deepEqual(yearsOf(item('object', { start: { y: 1868, p: 'year' }, end: { y: 1868, p: 'year' } })), [1868]);
  assert.deepEqual(yearsOf(item('object', { start: { y: -1345, p: 'year' } })), [-1345]);
  assert.deepEqual(yearsOf(item('object', { end: { y: 1928, p: 'year' } })), []);
  assert.deepEqual(yearsOf(item('object', { start: { y: -1350, p: 'circa' }, end: { y: -1350, p: 'circa' } })), []);
  assert.deepEqual(yearsOf(item('work', { start: { y: 1250, p: 'century' } })), []);
});

test('century pages: the century of each moment, every century of a state, a short span of making', () => {
  assert.deepEqual(centuriesOf(item('person', { start: { y: 1250, p: 'circa' }, end: { y: 1310, p: 'year' } })), [13, 14]);
  assert.deepEqual(centuriesOf(item('person', { start: { y: 1890, p: 'year' }, end: { y: 1899, p: 'year' } })), [19]);
  // A person is not listed in the centuries between birth and death.
  assert.deepEqual(centuriesOf(item('person', { start: { y: 1199, p: 'year' }, end: { y: 1301, p: 'year' } })), [12, 14]);
  assert.deepEqual(centuriesOf(item('state', { start: { y: -305, p: 'year' }, end: { y: -30, p: 'year' } })), [-4, -3, -2, -1]);
  // Across the year 1 there is no century 0.
  assert.deepEqual(centuriesOf(item('state', { start: { y: -30, p: 'year' }, end: { y: 394, p: 'year' } })), [-1, 1, 2, 3, 4]);
  assert.deepEqual(centuriesOf(item('object', { start: { y: -1479, p: 'year' }, end: { y: -1425, p: 'year' } })), [-15]);
  assert.deepEqual(centuriesOf(item('object', { start: { y: -3199, p: 'year' }, end: { y: -3100, p: 'year' } })), [-32, -31]);
  // A span of more than 100 years names no century.
  assert.deepEqual(centuriesOf(item('object', { start: { y: -664, p: 'year' }, end: { y: -332, p: 'year' } })), []);
  assert.deepEqual(centuriesOf(item('object', { start: { y: -300, p: 'century' }, end: { y: -201, p: 'century' } })), [-3]);
  assert.deepEqual(centuriesOf(item('object', { start: { y: -3000, p: 'millennium' } })), []);
  assert.deepEqual(centuriesOf(item('object', { end: { y: 1928, p: 'year' } })), []);
  // A state with a first date to the millennium is listed in the century of its end only.
  assert.deepEqual(centuriesOf(item('state', { start: { y: -4000, p: 'millennium' }, end: { y: -30, p: 'year' } })), [-1]);
});

test('day pages: only a date to the day, and a Julian date keeps its own day', () => {
  const born = item('person', { start: { y: 1881, m: 5, d: 19, p: 'day' }, end: { y: 1938, m: 11, p: 'month' } });
  assert.deepEqual(daysOf(born), [{ key: '05-19', m: 5, d: 19, y: 1881, what: 'start', julian: false }]);
  const julian = item('person', { end: { y: 1193, m: 3, d: 4, p: 'day', cal: 'julian' } });
  assert.deepEqual(daysOf(julian), [{ key: '03-04', m: 3, d: 4, y: 1193, what: 'end', julian: true }]);
  // One day, said as start and as end, is one entry. A day that is not in the calendar is left out.
  assert.equal(daysOf(item('event', { start: { y: 1952, m: 7, d: 23, p: 'day' }, end: { y: 1952, m: 7, d: 23, p: 'day' } })).length, 1);
  assert.deepEqual(daysOf(item('event', { start: { y: 1952, m: 2, d: 30, p: 'day' } })), []);
  assert.deepEqual(daysOf(item('event', { start: { y: 1952, p: 'year' } })), []);
});

test('calendarOf groups the records and leaves out a date in the future and a class that is not listed', () => {
  const list = [
    item('event', { id: 'event/a', start: { y: 1952, m: 7, d: 23, p: 'day' } }),
    item('person', { id: 'person/b', start: { y: 1952, p: 'year' }, end: { y: 2020, p: 'circa' } }),
    item('object', { id: 'object/c', start: { y: 2300, p: 'year' } }),
    item('place', { id: 'place/d', start: { y: 1952, p: 'year' } }),
  ];
  const cal = calendarOf(list, 2026);
  assert.deepEqual(cal.years.get(1952)!.map((r) => r.id), ['event/a', 'person/b']);
  assert.deepEqual([...cal.years.keys()], [1952]);
  assert.deepEqual(cal.centuries.get(20)!.map((r) => r.id), ['event/a', 'person/b']);
  assert.deepEqual(cal.centuries.get(21)!.map((r) => r.id), ['person/b']);
  assert.equal(cal.centuries.has(23), false);
  assert.deepEqual(cal.days.get('07-23')!.map((e) => [e.r.id, e.y, e.what]), [['event/a', 1952, 'start']]);
  assert.deepEqual(cal.late.map((r) => r.id), ['object/c']);
});

test('the neighbours of a day are the nearest days that have a record, around the end of the year', () => {
  const has = (keys: string[]) => (k: string) => keys.includes(k);
  assert.deepEqual(dayNeighbours(has(['01-01', '07-23', '12-30']), 7, 23), { prev: [1, 1], next: [12, 30] });
  assert.deepEqual(dayNeighbours(has(['01-02', '12-30']), 1, 1), { prev: [12, 30], next: [1, 2] });
  assert.deepEqual(dayNeighbours(has(['07-23']), 7, 23), { prev: undefined, next: undefined });
  assert.deepEqual(dayNeighbours(() => true, 3, 1), { prev: [2, 29], next: [3, 2] });
});

test('the chapters of a span of years: a chapter holds its first year and not its last', () => {
  const chapters = [{ id: 'a', start: -30, end: 394 }, { id: 'b', start: 394, end: 641 }, { id: 'c', start: 2011, end: null }];
  assert.deepEqual(chaptersIn(chapters, 301, 400).map((c) => c.id), ['a', 'b']);
  assert.deepEqual(chaptersIn(chapters, 394, 394).map((c) => c.id), ['b']);
  assert.deepEqual(chaptersIn(chapters, 2001, 2100).map((c) => c.id), ['c']);
  assert.deepEqual(chaptersIn(chapters, 700, 800), []);
});

test('dates in words keep their precision and name a Julian day', () => {
  assert.equal(dateWords({ y: 1193, m: 3, d: 4, p: 'day', cal: 'julian' }), '4 March 1193 (Julian calendar)');
  assert.equal(dateWords({ y: 1193, p: 'year', cal: 'julian' }), '1193');
  assert.equal(whenWords(item('person', { start: { y: 1250, p: 'circa' }, end: { y: 1310, p: 'year' } })), 'born about 1250, died 1310');
  assert.equal(whenWords(item('person', { end: { y: -1213, p: 'circa' } })), 'died about 1213 BCE');
  assert.equal(whenWords(item('object', { start: { y: -664, p: 'year' }, end: { y: -525, p: 'year' } })), '664 BCE to 525 BCE');
  assert.equal(whenWords(item('object', { start: { y: -300, p: 'century' }, end: { y: -201, p: 'century' } })), 'the 3rd century BCE');
  assert.equal(whenWords(item('event', { start: { y: 1952, m: 7, d: 23, p: 'day' } })), '23 July 1952');
  assert.equal(whenWords(item('group', { end: { y: 1928, p: 'year' } })), 'until 1928');
  assert.equal(whenWords(item('group')), '');
  assert.equal(yearsWords(1258, 1258), '1258');
  assert.equal(yearsWords(-30, 54), '30 BCE to 54 CE');
});

const RULES: RulerRules = {
  offices: [{ id: 'topic/sultan', label: 'Sultan of the land' }],
  office_facts: ['Governor of the land'],
  generic_offices: ['king'],
  ruler_of: ['state/caliphate'],
  words: ['sovereign', 'monarch'],
  consort: ['queen consort'],
  doubt: ['consort', 'prince'],
  houses: ['state/house'],
  exclude: [{ person: 'person/far', office: 'topic/sultan', why: 'The description names another country.' }],
};
const isHouse = (id: string) => RULES.houses.includes(id);

test('the years of an office fact', () => {
  assert.deepEqual(yearsOfAt('1849/1854'), { from: 1849, to: 1854 });
  assert.deepEqual(yearsOfAt('-672/-664'), { from: -672, to: -664 });
  assert.deepEqual(yearsOfAt('1400/'), { from: 1400, to: undefined });
  assert.deepEqual(yearsOfAt('/1517'), { from: undefined, to: 1517 });
  assert.deepEqual(yearsOfAt(undefined), {});
  assert.deepEqual(yearsOfAt('about 1400'), {});
});

test('a record says that a person ruled by an office, by "ruler of", or by a word beside a ruling house', () => {
  const sultan = item('person', { id: 'person/s', rel: [['held_office', 'topic/sultan', { s: 0, from: 1260, to: 1277 }], ['held_office', 'topic/minister', { from: 1250 }]] });
  assert.deepEqual(reignsOf(sultan, RULES, isHouse), [{ person: 'person/s', kind: 'office', via: 'held_office', office: 'Sultan of the land', officeId: 'topic/sultan', from: 1260, to: 1277, house: undefined }]);
  const governor = item('person', { id: 'person/g', facts: [{ k: 'office', v: 'Governor of the land', at: '750/751' }, { k: 'office', v: 'Governor of another land', at: '760/761' }] });
  assert.deepEqual(reignsOf(governor, RULES, isHouse).map((x) => [x.office, x.from, x.to]), [['Governor of the land', 750, 751]]);
  const caliph = item('person', { id: 'person/c', rel: [['ruler_of', 'state/caliphate', { s: 1 }], ['ruler_of', 'state/other']] });
  assert.deepEqual(reignsOf(caliph, RULES, isHouse).map((x) => [x.via, x.officeId, x.from]), [['ruler_of', 'state/caliphate', undefined]]);
  // "king" names no country: it counts only for a member of a ruling house.
  const king = item('person', { id: 'person/k', facts: [{ k: 'office', v: 'king', at: '-672/-664' }] });
  assert.deepEqual(reignsOf(king, RULES, isHouse), []);
  const kingOfHouse = { ...king, rel: [['member_of', 'state/house']] as Item['rel'] };
  assert.deepEqual(reignsOf(kingOfHouse, RULES, isHouse).map((x) => [x.kind, x.office, x.from, x.to, x.house]), [['office', 'king', -672, -664, 'state/house']]);
  // A word of rule gives a row with no years, and only beside a ruling house.
  const named = item('person', { id: 'person/n', facts: [{ k: 'occupation', v: 'monarch' }], rel: [['member_of', 'state/house']] });
  assert.deepEqual(reignsOf(named, RULES, isHouse), [{ person: 'person/n', kind: 'word', via: 'fact', office: 'monarch', house: 'state/house' }]);
  assert.deepEqual(reignsOf({ ...named, rel: [['member_of', 'state/elsewhere']] }, RULES, isHouse), []);
  // The wife of a ruler is not a ruler by a word alone.
  assert.deepEqual(reignsOf({ ...named, facts: [{ k: 'occupation', v: 'monarch' }, { k: 'title', v: 'queen consort' }] }, RULES, isHouse), []);
  // A description that names a consort or a prince puts a row with no years in doubt. A sure office stays.
  assert.deepEqual(reignsOf({ ...named, desc: 'Queen consort of the land' }, RULES, isHouse), []);
  assert.deepEqual(reignsOf({ ...named, desc: 'A prince of the house' }, RULES, isHouse), []);
  assert.equal(reignsOf({ ...named, desc: 'The princes called him king' }, RULES, isHouse).length, 1);
  assert.deepEqual(reignsOf({ ...kingOfHouse, facts: [{ k: 'title', v: 'king' }], desc: 'A prince' }, RULES, isHouse), []);
  assert.equal(reignsOf({ ...kingOfHouse, desc: 'A prince' }, RULES, isHouse).length, 1);
  assert.equal(reignsOf({ ...governor, facts: [{ k: 'office', v: 'Governor of the land' }], desc: 'A prince' }, RULES, isHouse).length, 1);
  // Two offices with no years are one row, and so are two offices in the same years.
  const two = item('person', { id: 'person/2', facts: [{ k: 'office', v: 'Governor of the land' }], rel: [['held_office', 'topic/sultan', {}]] });
  assert.deepEqual(reignsOf(two, RULES, isHouse).map((x) => x.office), ['Sultan of the land; Governor of the land']);
  const same = item('person', { id: 'person/3', facts: [{ k: 'office', v: 'Governor of the land', at: '1290/1293' }], rel: [['held_office', 'topic/sultan', { from: 1290, to: 1293 }], ['held_office', 'topic/sultan', { from: 1299, to: 1309 }]] });
  assert.deepEqual(reignsOf(same, RULES, isHouse).map((x) => [x.office, x.from]), [['Sultan of the land; Governor of the land', 1290], ['Sultan of the land', 1299]]);
  // A statement on the list of exclusions is left out; a record of another class says nothing.
  assert.deepEqual(reignsOf({ ...sultan, id: 'person/far' }, RULES, isHouse), []);
  assert.deepEqual(reignsOf({ ...sultan, cls: 'group' }, RULES, isHouse), []);
  // Where the record gives years for one office, a second office with no years adds no row.
  const twice = item('person', { id: 'person/t', facts: [{ k: 'office', v: 'Governor of the land' }, { k: 'office', v: 'Governor of the land', at: '800/801' }],
    rel: [['held_office', 'topic/sultan', {}]] });
  assert.deepEqual(reignsOf(twice, RULES, isHouse).map((x) => [x.office, x.from]), [['Governor of the land', 800]]);
});

test('an office that names no country counts only where the statement names a state of the country', () => {
  const rules: RulerRules = { ...RULES, offices: [{ id: 'topic/amir', label: 'Amir', of: ['state/house'] }] };
  const amir = (q: Record<string, unknown>) => item('person', { id: 'person/a', rel: [['held_office', 'topic/amir', q]] });
  assert.deepEqual(reignsOf(amir({ from: 868, to: 884, of: 'state/house' }), rules, isHouse).map((x) => [x.office, x.from, x.to]), [['Amir', 868, 884]]);
  assert.deepEqual(reignsOf(amir({ from: 868, to: 884, of: 'state/elsewhere' }), rules, isHouse), []);
  assert.deepEqual(reignsOf(amir({ from: 868, to: 884 }), rules, isHouse), []);
});

test('the office of a state that came to the country later counts for the years of its chapter', () => {
  const rules: RulerRules = { ...RULES, offices: [{ id: 'topic/caliph', label: 'Caliph of the house', within: 'period/x', years: [969, 1170] }] };
  const caliph = (from: number, to: number, more: Partial<Item> = {}) => item('person', { id: 'person/c', rel: [['held_office', 'topic/caliph', { from, to }], ['member_of', 'state/house']], ...more });
  // The rule began before the state came: the row keeps the years of the record, and the page counts the later ones.
  const [early] = reignsOf(caliph(953, 975), rules, isHouse);
  assert.deepEqual([early.from, early.to, early.only], [953, 975, [969, 1170]]);
  assert.deepEqual(reignYears(early), [953, 975]);
  assert.deepEqual(ruleYears(early), [969, 975]);
  assert.deepEqual(ruleYears(reignsOf(caliph(996, 1021), rules, isHouse)[0]), [996, 1021]);
  assert.deepEqual(ruleYears(reignsOf(caliph(1160, 1171), rules, isHouse)[0]), [1160, 1170]);
  // A rule that ended before the state came is no rule over the country, and a word of rule does not bring it back.
  assert.deepEqual(reignsOf(caliph(909, 934), rules, isHouse), []);
  assert.deepEqual(reignsOf(caliph(909, 934, { facts: [{ k: 'occupation', v: 'monarch' }, { k: 'title', v: 'king' }] }), rules, isHouse), []);
  // The gaps and the order use the counted years.
  assert.deepEqual(gapsIn([[960, 980]], [early]), [[960, 968], [976, 980]]);
  assert.deepEqual(reignsIn([early], 950, 960), []);
  // A reign with no such office counts for all its years.
  assert.deepEqual(ruleYears(reign('a', 953, 975)), [953, 975]);
  assert.equal(ruleYears(reign('a')), undefined);
});

test('the office of an empire counts for the years in which it held the country, and never with no year', () => {
  const rules = { ...RULES, offices: [...RULES.offices, { id: 'topic/emperor', label: 'Emperor', years: [100, 200] }] } as RulerRules;
  const emperor = (id: string, more: object) => item('person', { id: `person/${id}`, rel: [['held_office', 'topic/emperor', { s: 0, ...more }]] as Item['rel'] });
  assert.equal(reignsOf(emperor('in', { from: 90, to: 120 }), rules, isHouse).length, 1);
  assert.equal(reignsOf(emperor('before', { from: 50, to: 60 }), rules, isHouse).length, 0);
  assert.equal(reignsOf(emperor('never', {}), rules, isHouse).length, 0);
});

test('an open rule goes on to this year only for a person who can be alive', () => {
  const holder = (more: Partial<Item>) => reignsOf(item('person', { id: 'person/h', rel: [['held_office', 'topic/sultan', { s: 0, from: 2014 }]] as Item['rel'], ...more }), RULES, isHouse, 2026)[0]!;
  assert.deepEqual(ruleYears(holder({ start: { y: 1954, p: 'year' } })), [2014, 2026]);
  assert.deepEqual(ruleYears(holder({ start: { y: 1954, p: 'year' }, end: { y: 2020, p: 'year' } })), [2014, 2014]);
  assert.deepEqual(ruleYears(holder({ start: { y: 1890, p: 'year' } })), [2014, 2014]);
  assert.deepEqual(ruleYears(holder({})), [2014, 2014]);
});

test('the years of rule in words keep what the source says: about, an open side, a date that is no year', () => {
  assert.equal(reignWords(reign('a', 1260, 1277)), '1260 to 1277');
  assert.equal(reignWords(reign('a', -1479, -1457)), '1479 BCE to 1457 BCE');
  assert.equal(reignWords(reign('a', 1967, 1967)), '1967');
  assert.equal(reignWords({ ...reign('a', -2570, -2530), circa: true }), 'about 2570 BCE to about 2530 BCE');
  assert.equal(reignWords(reign('a', 2014)), 'from 2014');
  assert.equal(reignWords(reign('a', undefined, -1545)), 'until 1545 BCE');
  assert.equal(reignWords({ ...reign('a'), fromd: { y: -3200, p: 'century' } }), 'from the 32nd century BCE');
  assert.equal(reignWords({ ...reign('a'), fromd: { y: -2960, p: 'decade' }, tod: { y: -2960, p: 'decade' } }), 'the 2960s BCE');
  assert.equal(reignWords(reign('a')), '');
  // The qualifiers of a relation "held office" give the same words; a year is a whole number or nothing.
  assert.equal(officeWords({ s: 0, from: 1940, to: 1941 }), '1940 to 1941');
  assert.equal(officeWords({ s: 0, from: -1333, to: -1324, circa: true }), 'about 1333 BCE to about 1324 BCE');
  assert.equal(officeWords({ s: 0, fromd: { y: 1080, p: 'decade' }, to: 1094 }), 'the 1080s to 1094');
  assert.equal(officeWords({ s: 0 }), '');
  assert.equal(officeWords(undefined), '');
  // A statement that gives one moment, and no first or last date.
  assert.equal(officeWords({ s: 0, atd: { y: -3500, p: 'millennium' } }), 'the 4th millennium BCE');
  assert.equal(officeWords({ s: 0, at: 1967 }), '1967');
  assert.equal(officeWords({ s: 0, from: 1966, at: 1967 }), 'from 1966');
});

test('a relation "held office" carries the mark of an approximate date and a date that is no year', () => {
  const rules: RulerRules = { ...RULES, offices: [{ id: 'topic/pharaoh', label: 'pharaoh', loose: true }] };
  const pharaoh = (q: Record<string, unknown>, more: Partial<Item> = {}) => item('person', { id: 'person/p', rel: [['held_office', 'topic/pharaoh', q]], ...more });
  const [about] = reignsOf(pharaoh({ from: -1333, to: -1324, circa: true }), rules, isHouse);
  assert.equal(about.circa, true);
  assert.equal(reignsOf(pharaoh({ from: -1479, to: -1457 }), rules, isHouse)[0].circa, undefined);
  // A date to the century gives no year: the row has no years, and the words say the century.
  const [coarse] = reignsOf(pharaoh({ fromd: { y: -3200, p: 'century' } }), rules, isHouse);
  assert.equal(reignYears(coarse), undefined);
  assert.equal(reignWords(coarse), 'from the 32nd century BCE');
  // A date with a wrong shape is no date: there is no year 0, and a date to the year is no coarse date.
  const [bad] = reignsOf(pharaoh({ from: 13.5, fromd: { y: 0, p: 'century' }, tod: { y: -3100, p: 'year' } }), rules, isHouse);
  assert.deepEqual([reignYears(bad), bad.fromd, bad.tod, reignWords(bad)], [undefined, undefined, undefined, '']);
  // An office that the source gives loosely: with no date, a description of doubt leaves the row out; with a date it stays.
  assert.equal(reignsOf(pharaoh({}), rules, isHouse).length, 1);
  assert.deepEqual(reignsOf(pharaoh({}, { desc: 'Queen consort of the land' }), rules, isHouse), []);
  assert.deepEqual(reignsOf(pharaoh({}, { desc: 'A prince and vizier' }), rules, isHouse), []);
  assert.equal(reignsOf(pharaoh({ from: -1479, to: -1457 }, { desc: 'A prince' }), rules, isHouse).length, 1);
  assert.equal(reignsOf(pharaoh({ fromd: { y: -2960, p: 'decade' } }, { desc: 'A prince' }), rules, isHouse).length, 1);
  // An office that is not loose stays with no date (the sultan of the first test).
  assert.equal(reignsOf(item('person', { id: 'person/s', desc: 'A prince', rel: [['held_office', 'topic/sultan', {}]] }), RULES, isHouse).length, 1);
});

test('an office that lasted through more than one chapter says nothing about the chapter of its holder', () => {
  assert.equal(spansChapters({ start: { y: -3150 }, end: { y: -30 } }), true);
  assert.equal(spansChapters({ start: { y: 1260 }, end: { y: 1277 } }), false);
  assert.equal(spansChapters({ start: { y: 1953 } }), false);
  assert.equal(spansChapters({}), false);
});

const reign = (person: string, from?: number, to?: number): Reign => ({ person, kind: 'office', via: 'fact', office: 'o', from, to });

test('reigns in order, and the reigns of a span of years', () => {
  assert.deepEqual(reignYears(reign('a', 1260, 1277)), [1260, 1277]);
  assert.deepEqual(reignYears(reign('a', 1400)), [1400, 1400]);
  assert.deepEqual(reignYears(reign('a', undefined, 1517)), [1517, 1517]);
  assert.equal(reignYears(reign('a')), undefined);
  const list = [reign('c', 1290, 1293), reign('a', 1260, 1277), reign('b', 1279, 1290), reign('d')];
  assert.deepEqual(list.filter((x) => reignYears(x)).sort(byReign).map((x) => x.person), ['a', 'b', 'c']);
  assert.deepEqual(reignsIn(list, 1201, 1300).map((x) => x.person), ['a', 'b', 'c']);
  assert.deepEqual(reignsIn(list, 1290, 1290).map((x) => x.person), ['b', 'c']);
  assert.deepEqual(reignsIn(list, 1301, 1400), []);
});

test('the own years of a chapter are the years that no shorter chapter takes', () => {
  const chapters = [{ id: 'long', start: 100, end: 300 }, { id: 'short', start: 150, end: 200 }, { id: 'old', start: -30, end: 50 }, { id: 'now', start: 2011, end: null }];
  const chapterOf = (y: number) => chapters.filter((c) => y >= c.start && y < (c.end ?? 9999)).sort((a, b) => ((a.end ?? 9999) - a.start) - ((b.end ?? 9999) - b.start))[0]?.id;
  assert.deepEqual(ownYears(chapters, 'long', chapterOf, 2026), [[100, 149], [200, 299]]);
  assert.deepEqual(ownYears(chapters, 'short', chapterOf, 2026), [[150, 199]]);
  assert.deepEqual(ownYears(chapters, 'old', chapterOf, 2026), [[-30, 49]]);
  assert.deepEqual(ownYears(chapters, 'now', chapterOf, 2026), [[2011, 2026]]);
  assert.deepEqual(ownYears(chapters, 'none', chapterOf, 2026), []);
});

test('a gap is a run of whole years that no reign covers', () => {
  const reigns = [reign('a', 100, 120), reign('b', 120, 130), reign('c', 140, 210), reign('undated')];
  assert.deepEqual(gapsIn([[100, 149], [200, 299]], reigns), [[131, 139], [211, 299]]);
  // Two reigns that meet in one year leave no gap; neither do two that follow year on year.
  assert.deepEqual(gapsIn([[1250, 1260]], [reign('a', 1250, 1257), reign('b', 1257, 1259), reign('c', 1260, 1277)]), []);
  // There is no year 0: 1 BCE is followed by 1 CE.
  assert.deepEqual(gapsIn([[-30, 49]], [reign('a', -30, -10), reign('b', 5, 49)]), [[-9, 4]]);
  assert.deepEqual(gapsIn([[-5, 5]], [reign('a', -5, -1), reign('b', 1, 5)]), []);
  assert.deepEqual(gapsIn([[-5, 5]], [reign('a', -5, -2), reign('b', 1, 5)]), [[-1, -1]]);
  // A reign that began before the chapter covers its first years. No reign at all: the whole span is a gap.
  assert.deepEqual(gapsIn([[100, 149]], [reign('a', 90, 110)]), [[111, 149]]);
  assert.deepEqual(gapsIn([[100, 149]], []), [[100, 149]]);
});

test('the rulers stand under each chapter in which they have a year of rule, with the gaps of the chapter between them', () => {
  const chapters = [{ id: 'one', start: 100, end: 200 }, { id: 'two', start: 200, end: 300 }, { id: 'three', start: 300, end: 400 }];
  const chapterOf = (y: number) => chapters.find((c) => y >= c.start && y < c.end)?.id;
  const reigns: Reign[] = [reign('b', 150, 210), reign('a', 100, 120), reign('c', 250, 260), { ...reign('u1'), house: 'state/h' },
    { ...reign('u2'), house: 'state/h' }, reign('lost'), reign('early', 50, 60)];
  const placeOf = (x: Reign) => (x.person === 'lost' ? undefined : 'two');
  const got = rulersByChapter(reigns, chapters, chapterOf, placeOf, 2026);
  const show = (c: (typeof got.chapters)[number]) => c.rows.map((r) => (r.reign ? r.reign.person : r.gap.join('-')));
  assert.deepEqual(show(got.chapters[0]), ['a', '121-149', 'b']);
  // The years before the first reign of the whole list are no gap: the reign of "early" is the first here.
  assert.deepEqual(rulersByChapter(reigns.filter((x) => x.person !== 'a' && x.person !== 'early'), chapters, chapterOf, placeOf, 2026).chapters[0].rows.length, 1);
  // The reign of "b" began in the first chapter and goes on in the second: it stands under both.
  assert.deepEqual(show(got.chapters[1]), ['b', '211-249', 'c', '261-299']);
  assert.deepEqual(got.chapters[1].undated.map(([house, list]) => [house, list.map((x) => x.person)]), [['state/h', ['u1', 'u2']]]);
  // A chapter with no reign that has years shows no gap: the page says that it has no ruler on record.
  assert.deepEqual(got.chapters[2], { id: 'three', rows: [], gaps: [], undated: [] });
  assert.deepEqual(got.unplaced.map((x) => x.person), ['early', 'lost']);
  // A gap after a rule with a first year and no last year is marked: the record does not say when the rule ended.
  const open = rulersByChapter([reign('a', 100, 120), reign('b', 150), reign('c', 190, 199)], chapters, chapterOf, placeOf, 2026).chapters[0].rows;
  assert.deepEqual(open.map((r) => (r.reign ? r.reign.person : `${r.gap.join('-')}${r.open ? ' open' : ''}`)), ['a', '121-149', 'b', '151-189 open', 'c']);
});

test('the list for "Surprise me" holds the records of the first importance that have a picture, in a fixed order', () => {
  const list = [item('object', { id: 'object/b', imp: 1 }), item('object', { id: 'object/a', imp: 1 }), item('object', { id: 'object/c', imp: 2 }), item('object', { id: 'object/d', imp: 1 })];
  assert.deepEqual(surpriseList(list, (r) => (r.id !== 'object/d' ? 1 : 0)).map((r) => r.id), ['object/a', 'object/b']);
});

// The pictures of Commons took the list from 123 to 586 cards, and the page to 233,617 bytes; a page has at most 200,000.
test('a long list for "Surprise me" is cut: the classes take turns, and the record with the most pictures comes first', () => {
  const pictures: Record<string, number> = { 'place/a': 1, 'place/b': 9, 'place/c': 4, 'work/z': 1, 'event/y': 2 };
  const list = Object.keys(pictures).map((id) => item(id.split('/')[0]!, { id, imp: 1 }));
  assert.deepEqual(surpriseList(list, (r) => pictures[r.id]!, 4).map((r) => r.id), ['event/y', 'place/b', 'place/c', 'work/z']);
});

test('schema/rulers.json names records that exist, and each office has the label that the file expects', () => {
  const rules = JSON.parse(readFileSync(join(ROOT, 'schema', 'rulers.json'), 'utf8')) as RulerRules;
  const jurisdictions = (rules as unknown as { jurisdictions: { id: string; wikidata: string; label: string }[] }).jurisdictions;
  const want = new Set<string>([...rules.offices.map((o) => o.id), ...rules.ruler_of, ...rules.houses, ...rules.exclude.map((x) => x.person),
    ...jurisdictions.map((j) => j.id), ...rules.offices.flatMap((o) => (o.within ? [o.within] : []))]);
  const labels = new Map<string, string>();
  const wikidata = new Map<string, string | undefined>();
  for (const cls of new Set([...want].map((id) => id.slice(0, id.indexOf('/'))))) {
    for (const f of readdirSync(join(DATA, cls))) {
      if (!f.endsWith('.jsonl')) continue;
      for (const line of readFileSync(join(DATA, cls, f), 'utf8').split('\n')) {
        // Read only the lines that can hold a wanted id.
        const m = /^\{"id":"([^"]+)"/.exec(line);
        if (!m || !want.has(m[1])) continue;
        const rec = JSON.parse(line) as { label: string; ext?: { wikidata?: string } };
        labels.set(m[1], rec.label);
        wikidata.set(m[1], rec.ext?.wikidata);
      }
    }
  }
  for (const id of want) assert.ok(labels.has(id), `schema/rulers.json names ${id}, and no record has that id`);
  for (const o of rules.offices) assert.equal(labels.get(o.id), o.label, `the label of ${o.id}`);
  // An office and a jurisdiction have the Wikidata id that the file gives: the ingest joins the statements by it.
  for (const o of [...rules.offices, ...jurisdictions]) assert.equal(wikidata.get(o.id), o.wikidata, `the Wikidata id of ${o.id}`);
  for (const j of jurisdictions) assert.equal(labels.get(j.id), j.label, `the label of ${j.id}`);
  for (const o of rules.offices) for (const s of o.of ?? []) assert.ok(jurisdictions.some((j) => j.id === s), `${o.id}: ${s} is no listed jurisdiction`);
  // No value is listed twice, and a word of a consort is not also a generic office.
  for (const list of [rules.office_facts, rules.generic_offices, rules.words, rules.consort, rules.houses]) assert.equal(new Set(list).size, list.length);
  for (const w of rules.consort) assert.ok(!rules.generic_offices.includes(w) && !rules.words.includes(w));
});

test('schema/rulers.json: the mark of an approximate date has the label of the source, where the harvest holds it', (t) => {
  const about = JSON.parse(readFileSync(join(ROOT, 'schema', 'rulers.json'), 'utf8')).about_dates as { values: { wikidata: string; label: string }[] };
  let harvested: ReturnType<typeof wdLabels>;
  try { harvested = wdLabels(); } catch { t.skip('the harvest of labels is not on this machine'); return; }
  const known = about.values.filter((v) => harvested.has(v.wikidata));
  // On 24 December 2026 the harvest held no label for the value. The day it does, the label must be the same.
  for (const v of known) assert.equal(harvested.get(v.wikidata)?.en, v.label, `the label of ${v.wikidata}`);
  if (!known.length) t.skip('the harvest of labels holds none of the values: the label in the file is not checked');
});
