import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centuryName, centuryOf, date, hijriYears, span, year } from '../site/lib/dates.ts';

test('years are written with their era', () => {
  assert.equal(year(-2686), '2686 BCE');
  assert.equal(year(641), '641 CE');
  assert.equal(year(1952), '1952');
  assert.equal(year(-700000), '700,000 years ago');
});

test('spans across the year 1 name both eras', () => {
  assert.equal(span({ y: -30 }, { y: 14 }), '30 BCE–14 CE');
  assert.equal(span({ y: -1507 }, { y: -1458 }), '1507–1458 BCE');
  assert.equal(span({ y: 1911 }, { y: 2006 }), '1911–2006');
  assert.equal(span({ y: -2600, p: 'circa' }, { y: -2500, p: 'circa' }), 'c. 2600–c. 2500 BCE');
  assert.equal(span({ y: 1957 }, undefined, { from: 'born' }), 'born 1957');
});

test('dates say their precision', () => {
  assert.equal(date({ y: 1952, m: 7, d: 23, p: 'day' }), '23 July 1952');
  assert.equal(date({ y: -2600, p: 'circa' }), 'about 2600 BCE');
  assert.equal(date({ y: 1250, p: 'century' }), 'the 13th century');
});

test('a date known to its century or millennium never shows a year', () => {
  // Wikidata writes "11th century" as the year 1050 and "2nd millennium" as the year 1100.
  assert.equal(span({ y: 1050, p: 'century' }, { y: 1050, p: 'century' }), '11th century');
  assert.equal(span({ y: 1100, p: 'millennium' }, { y: 1153, m: 4, d: 3, p: 'day' }), '2nd millennium – 1153');
  assert.equal(span({ y: 801, p: 'century' }, { y: 929, p: 'year' }), '9th century – 929 CE');
  assert.equal(span({ y: 401, p: 'century' }, { y: 600, p: 'century' }), '5th–6th century');
  assert.equal(span({ y: -400, p: 'century' }, { y: -30, p: 'century' }), '4th–1st century BCE');
  assert.equal(span({ y: -25, p: 'century' }, { y: 100, p: 'century' }), '1st century BCE – 1st century');
  assert.equal(span({ y: 400, p: 'century' }, undefined, { from: 'born' }), 'born in the 4th century');
  assert.equal(span(undefined, { y: -1650, p: 'millennium' }, { until: 'died' }), 'died in the 2nd millennium BCE');
  assert.equal(span({ y: -1000, p: 'millennium' }, undefined, { from: '' }), '1st millennium BCE');
  // A round year long before writing stays a round year; the same rough year twice keeps its "c.".
  assert.equal(span({ y: -7500, p: 'century' }, { y: -5500, p: 'century' }), 'c. 7500–c. 5500 BCE');
  assert.equal(span({ y: 1930, p: 'decade' }, { y: 1930, p: 'decade' }), 'c. 1930');
});

test('centuries have no year 0', () => {
  assert.equal(centuryOf(1), 1);
  assert.equal(centuryOf(100), 1);
  assert.equal(centuryOf(101), 2);
  assert.equal(centuryOf(-1), -1);
  assert.equal(centuryOf(-100), -1);
  assert.equal(centuryOf(-101), -2);
  assert.equal(centuryName(-14), '14th century BCE');
  assert.equal(centuryName(21), '21st century');
});

test('Hijri years of well-known years', () => {
  assert.equal(hijriYears(600), null);
  assert.equal(hijriYears(622), '1');
  // The Fatimid conquest of Egypt, 969 CE, is 358 AH.
  assert.equal(hijriYears(969), '358–359');
  // 1517, the Ottoman conquest: 922–923 AH.
  assert.equal(hijriYears(1517), '922–923');
  // 2000 CE: 1420–1421 AH.
  assert.equal(hijriYears(2000), '1420–1421');
});
