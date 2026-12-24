import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centuryName, centuryOf, commonEraYears, date, hijriYears, span, year } from '../site/lib/dates.ts';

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
