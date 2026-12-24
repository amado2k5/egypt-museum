import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centuryName, centuryOf, commonEraYears, date, hijriYears, middle, span, year } from '../site/lib/dates.ts';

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
  assert.equal(span({ y: -400, p: 'century', note: 'or later' }, undefined, { from: '' }), '4th century BCE or later');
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

test('a date known to its century or millennium never shows a year', () => {
  // The sources write "11th century" as the year 1050 and "2nd millennium" as the year 1100.
  assert.equal(span({ y: 1050, p: 'century' }, { y: 1050, p: 'century' }), '11th century');
  assert.equal(span({ y: 1100, p: 'millennium' }, { y: 1153, m: 4, d: 3, p: 'day' }), '2nd millennium – 1153');
  assert.equal(span({ y: 801, p: 'century' }, { y: 929, p: 'year' }), '9th century – 929 CE');
  assert.equal(span({ y: 401, p: 'century' }, { y: 600, p: 'century' }), '5th–6th century');
  assert.equal(span({ y: -400, p: 'century' }, { y: -30, p: 'century' }), '4th–1st century BCE');
  assert.equal(span({ y: -25, p: 'century' }, { y: 100, p: 'century' }), '1st century BCE – 1st century CE');
  assert.equal(span({ y: 400, p: 'century' }, undefined, { from: 'born' }), 'born in the 4th century');
  assert.equal(span(undefined, { y: -1650, p: 'millennium' }, { until: 'died' }), 'died in the 2nd millennium BCE');
  assert.equal(span({ y: -1000, p: 'millennium' }, undefined, { from: '' }), '1st millennium BCE');
  // A round year long before writing stays a round year; the same rough year twice keeps its "c.".
  assert.equal(span({ y: -7500, p: 'century' }, { y: -5500, p: 'century' }), 'c. 7500–c. 5500 BCE');
  assert.equal(span({ y: 1930, p: 'decade' }, { y: 1930, p: 'decade' }), 'c. 1930');
});

test('the order of the records takes the middle of a century, and not its last year', () => {
  assert.equal(middle({ y: 2000, p: 'century' }), 1950);
  assert.equal(middle({ y: 1901, p: 'century' }), 1950);
  assert.equal(middle({ y: -1800, p: 'century' }), -1750);
  assert.equal(middle({ y: -3000, p: 'millennium' }), -2500);
  assert.equal(middle({ y: 1889 }), 1889);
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
  // A day has one Hijri year: Fustat burned on 12 November 1168, 9 Safar 564.
  assert.equal(hijriYears(1168), '563–564');
  assert.equal(hijriYears(1168, 11, 12), '564');
  assert.equal(hijriYears(1168, 2), '563');
  // 1 Muharram 1421 was 6 April 2000; the day beside the new year keeps both.
  assert.equal(hijriYears(2000, 4, 6), '1420–1421');
  assert.equal(hijriYears(2000, 4), '1420–1421');
  assert.equal(hijriYears(2000, 12, 31), '1421');
});

test('a year of five digits or more has a comma, a shorter year has none', () => {
  assert.equal(span({ y: -700000, p: 'circa' }, { y: -2950, p: 'circa' }), 'c. 700,000–c. 2950 BCE');
  assert.equal(year(-12000), '12,000 BCE');
  assert.equal(year(-2686), '2686 BCE');
  assert.equal(date({ y: -10500, p: 'year' }), '10,500 BCE');
});

test('a Hijri year gives the years of the common era that it touches, and the one that holds most of it', () => {
  // 1 Muharram 1228 is 4 January 1813, so the year ends in 1813 too.
  assert.deepEqual(commonEraYears(1228), { y: 1813, text: '1813' });
  // 1 Muharram 883 is 4 April 1478 (Julian).
  assert.deepEqual(commonEraYears(883), { y: 1478, text: '1478–1479' });
  // 922 AH ended in January 1517, in the days of the Ottoman conquest: most of it is 1516.
  assert.deepEqual(commonEraYears(922), { y: 1516, text: '1516–1517' });
  // 1 AH began on 16 July 622, so 169 of its 354 days are in 622 and the others in 623.
  assert.deepEqual(commonEraYears(1), { y: 623, text: '622–623 CE' });
  // The two conversions agree on every year.
  for (let ah = 1; ah < 1500; ah++) {
    const { y } = commonEraYears(ah);
    const back = hijriYears(y)!.split('–').map(Number);
    assert.ok(ah >= back[0] && ah <= back[back.length - 1], `${ah} AH`);
  }
});
