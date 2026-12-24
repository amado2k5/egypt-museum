import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHAPTERS, chapterForDynasty, chapterForYear, chaptersInText, dateFromWikidata, dynastiesInText }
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
