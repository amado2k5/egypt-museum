// The date of an object against its title, and the era in a label that a tool built (decision D268).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDateText, titleAgainstDate } from '../tools/ingest/lib/object-date.ts';
import { datesOf, labelDate } from '../tools/ingest/objects/lib.ts';

test('a month before a year is no day: "April 1924" is not the year 924', () => {
  assert.equal(parseDateText('April 1924 CE')?.b, 1924);
  assert.equal(parseDateText('January 1868')?.b, 1868);
  assert.equal(parseDateText('January 4-9, 1868')?.b, 1868);
  assert.equal(parseDateText('June 12th, 1890')?.b, 1890);
});

test('the year of a gift does not date a coin whose title gives its time', () => {
  assert.equal(titleAgainstDate('1 Tetradrachm, Egypt, 305-283 BCE', { start: { y: 1966, p: 'year' } }, false), '305-283 BCE');
  // A picture is as young as it says, a near date is no contradiction, and a title without an era proves nothing.
  assert.equal(titleAgainstDate('The temple of Karnak, 1400 BCE', { start: { y: 1856, p: 'year' } }, true), undefined);
  assert.equal(titleAgainstDate('Coin, 1801 CE', { start: { y: 1850, p: 'year' } }, false), undefined);
  assert.equal(titleAgainstDate('Tomb 1479', { start: { y: 1966, p: 'year' } }, false), undefined);
  const when = datesOf({ sid: 'x', title: '1 Tetradrachm, Egypt, 305-283 BCE', name: 'Coin', dateText: '1966' } as never);
  assert.deepEqual([when.span.start?.y, when.span.end?.y, when.shown], [-305, -283, '305-283 BCE']);
  assert.match(when.fact ?? '', /its field for the date says 1966/);
});

test('the era stands once, after the years', () => {
  for (const [from, to] of [['1479–1425', '1479–1425 BCE'], ['-1539-1292', '1539–1292 BCE'], ['1539 - 1292-BCE', '1539–1292 BCE'], ['BCE 1500', '1500 BCE'],
    ['BCE 1500-BCE 3rd Century', '1500–3rd century BCE'], ['BCE 2567-1372, 18th Dynasty', '2567–1372 BCE, 18th Dynasty'], ['-2300 to -1780 (BCE)', '2300–1780 BCE'], ['-1000 (BCE)', '1000 BCE'],
    ['ca. 1550–1295 BCE', 'ca. 1550–1295 BCE'], ['1539- 1075 BCE', '1539- 1075 BCE'], ['1st century BCE', '1st century BCE']] as const) assert.equal(labelDate(from, true), to);
  // Dates of the common era, or a span that ends in it, get no word.
  assert.equal(labelDate('1479-1425'), '1479-1425');
});
