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
  // A date that its source gives as a bound keeps the word of the source, and is never shown as the year itself.
  assert.equal(span({ y: -400, p: 'century', note: 'or later' }, undefined, { from: '' }), 'c. 400 BCE or later');
  assert.equal(span({ y: 600, note: 'after' }, undefined, { from: '' }), 'after 600 CE');
  assert.equal(span(undefined, { y: 1920, note: 'before' }), 'before 1920');
  assert.equal(span(undefined, { y: 10, p: 'circa', note: 'or earlier' }), 'c. 10 CE or earlier');
  assert.equal(span({ y: 1805, note: 'the coronation' }, undefined), 'from 1805');
});

test('dates say their precision', () => {
  assert.equal(date({ y: 1952, m: 7, d: 23, p: 'day' }), '23 July 1952');
  assert.equal(date({ y: -2600, p: 'circa' }), 'about 2600 BCE');
  assert.equal(date({ y: 1250, p: 'century' }), 'the 13th century');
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
