import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHAPTERS, chapterForDynasty, chapterForYear, chapterNear, chaptersInText, dateFromWikidata, dynastiesInText, endCannotBe, fitsDates, periodChapters, sharperDate, yearFor, yearOfHijriDeath }
  from '../tools/ingest/lib/chronology.ts';

test('there are thirty chapters, numbered in order, twenty after Cleopatra', () => {
  assert.equal(CHAPTERS.length, 30);
  CHAPTERS.forEach((c, i) => assert.equal(c.n, i + 1));
  assert.equal(CHAPTERS.filter((c) => c.start >= -30).length, 20);
});

test('a year falls in the right chapter', () => {
  assert.equal(chapterForYear(-2500)?.id, 'period/old-kingdom');
  assert.equal(chapterForYear(-1350)?.id, 'period/new-kingdom');
  assert.equal(chapterForYear(-30)?.id, 'period/roman');
  assert.equal(chapterForYear(-31)?.id, 'period/ptolemaic');
  assert.equal(chapterForYear(1)?.id, 'period/roman');
  assert.equal(chapterForYear(1200)?.id, 'period/ayyubid');
  assert.equal(chapterForYear(1919)?.id, 'period/british-occupation');
  assert.equal(chapterForYear(2024)?.id, 'period/egypt-today');
});

test('where chapters overlap, the shorter one wins', () => {
  assert.equal(chapterForYear(880)?.id, 'period/tulunid');
  assert.equal(chapterForYear(800)?.id, 'period/abbasid');
  assert.equal(chapterForYear(640)?.id, 'period/arab-conquest-rashidun');
});

test('dynasties map to chapters', () => {
  assert.equal(chapterForDynasty(4)?.id, 'period/old-kingdom');
  assert.equal(chapterForDynasty(18)?.id, 'period/new-kingdom');
  assert.equal(chapterForDynasty(26)?.id, 'period/late-period');
});

test('period words of museum records are read', () => {
  assert.deepEqual(chaptersInText('New Kingdom, Ramesside'), ['period/new-kingdom']);
  assert.deepEqual(chaptersInText('Late Period–Ptolemaic Period'), ['period/late-period', 'period/ptolemaic']);
  assert.deepEqual(chaptersInText('Ptolemaic or Roman Period'), ['period/ptolemaic', 'period/roman']);
  assert.deepEqual(chaptersInText('Predynastic, Naqada II'), ['period/before-writing']);
  assert.deepEqual(chaptersInText(''), []);
});

test('dynasty numbers are read from text', () => {
  assert.deepEqual(dynastiesInText('Dynasty 18'), [18]);
  assert.deepEqual(dynastiesInText('Dynasty 12–13'), [12, 13]);
  assert.deepEqual(dynastiesInText('Dynasty 18, early'), [18]);
  assert.deepEqual(dynastiesInText('Dynasty 17–Early Dynasty 18'), [17, 18]);
  assert.deepEqual(dynastiesInText('no dynasty'), []);
});

test('Wikidata times become dates; BCE years are negative; year 0 is refused', () => {
  assert.deepEqual(dateFromWikidata({ t: '+1250-00-00', p: 9 }), { y: 1250, p: 'year' });
  assert.deepEqual(dateFromWikidata({ t: '-0030-00-00', p: 9 }), { y: -30, p: 'year' });
  assert.deepEqual(dateFromWikidata({ t: '+1922-02-28', p: 11 }), { y: 1922, m: 2, d: 28, p: 'day' });
  assert.deepEqual(dateFromWikidata({ t: '+0900-00-00', p: 7 }), { y: 900, p: 'century' });
  assert.equal(dateFromWikidata({ t: '+0000-00-00', p: 9 }), undefined);
  assert.equal(dateFromWikidata(undefined), undefined);
});

test('an end that cannot belong to its start is found, and a real long span is not', () => {
  const y = (n: number) => ({ y: n, p: 'year' as const });
  // The source had "+0715" for the end of a dynasty that began in 945 BCE, and "+1213" for a death.
  assert.equal(endCannotBe('state', 'dynasty', y(-945), y(715)), true);
  assert.equal(endCannotBe('person', 'person', y(-1300), y(1213)), true);
  // Real spans across the year 1: an era of 973 years, a dynasty of 275 years, a life of 76 years.
  assert.equal(endCannotBe('state', 'era', y(-332), y(641)), false);
  assert.equal(endCannotBe('state', 'dynasty', y(-305), y(-30)), false);
  assert.equal(endCannotBe('person', 'person', y(-63), y(14)), false);
  assert.equal(endCannotBe('person', 'person', y(-63), undefined), false);
  // A date that is not exact is as wide as its precision: born in the 1st century BCE, died in 36 CE.
  assert.equal(endCannotBe('person', 'person', { y: -100, p: 'century' }, y(36)), false);
  assert.equal(endCannotBe('person', 'person', { y: -100, p: 'century' }, { y: 100, p: 'century' }), false);
  assert.equal(endCannotBe('person', 'person', { y: -1300, p: 'millennium' }, y(1213)), true);
});

test('a period word of a museum object that spans two chapters gives both, and "Greco-Roman" is not "Roman"', () => {
  assert.deepEqual(periodChapters('Greco-Roman Period'), ['period/ptolemaic', 'period/roman']);
  assert.deepEqual(periodChapters('Graeco-Roman'), ['period/ptolemaic', 'period/roman']);
  assert.deepEqual(periodChapters('Late Period–Greco-Roman'), ['period/late-period', 'period/ptolemaic', 'period/roman']);
  assert.deepEqual(periodChapters('Roman Period'), ['period/roman']);
  assert.deepEqual(periodChapters('Mamluk'), ['period/bahri-mamluk', 'period/burji-mamluk']);
  assert.deepEqual(periodChapters('New Kingdom'), ['period/new-kingdom']);
  assert.deepEqual(periodChapters(undefined), []);
});

test('a chapter is near a span of years when it comes within sixty years of it', () => {
  // An object of 305–246 BCE is of the Ptolemies, and not of Rome.
  assert.ok(chapterNear('period/ptolemaic', -305, -246));
  assert.ok(!chapterNear('period/roman', -305, -246));
  assert.ok(chapterNear('period/roman', -50, 20));
  assert.ok(!chapterNear('period/new-kingdom', 1880, 1900));
  assert.ok(!chapterNear('period/none-such', 1, 2));
});

test('the year that stands for a wide date is the middle of the time that the date can mean', () => {
  assert.equal(yearFor({ y: -1350, p: 'year' }), -1350);
  assert.equal(yearFor({ y: 1905, p: 'decade' }), 1905);
  // "The 3rd millennium BCE" is stored as its first year or as its last one: the same time, and so the same chapter.
  assert.equal(yearFor({ y: -3000, p: 'millennium' }), yearFor({ y: -2001, p: 'millennium' }));
  assert.equal(chapterForYear(yearFor({ y: -2001, p: 'millennium' }))?.id, 'period/old-kingdom');
});

test('a chapter must come near the dates of a record; the old chronologies have more room', () => {
  assert.ok(fitsDates('period/new-kingdom', { y: -1500, p: 'year' }, { y: -1400, p: 'year' }));
  assert.ok(!fitsDates('period/new-kingdom', { y: -1980, p: 'year' }, { y: -1700, p: 'year' }));
  assert.ok(fitsDates('period/new-kingdom', undefined, undefined));
  assert.ok(!fitsDates('period/ptolemaic', { y: 70, p: 'year' }, { y: 140, p: 'year' }));
});

test('"born in the 13th century, died in 1260": the exact date stays, and two dates that cannot meet say nothing', () => {
  assert.equal(sharperDate({ y: 1300, p: 'century' }, { y: 1260, m: 10, d: 24, p: 'day' }), 'end');
  assert.equal(sharperDate({ y: 1300, p: 'century' }, { y: 1160, p: 'year' }), undefined);
  assert.equal(sharperDate({ y: 1300, p: 'year' }, { y: 1260, p: 'year' }), undefined);
  assert.equal(sharperDate({ y: -40, p: 'year' }, { y: -100, p: 'century' }), 'start');
});

test('the month of the Hijri year decides the year of a death', () => {
  assert.equal(yearOfHijriDeath("caliphs; died Dhu'l-Hijja 874 {cite:x p. 1}", 874), 1470);
  assert.equal(yearOfHijriDeath("died in Egypt, Rabi\u2019 I 264", 264), 877);
  assert.equal(yearOfHijriDeath('died 3 Ramadan 658', 658), 1260);
  // The text names another year, or no month: the table of years stays.
  assert.equal(yearOfHijriDeath("died Dhu'l-Hijja 873", 874), undefined);
  assert.equal(yearOfHijriDeath('died in 874', 874), undefined);
});
