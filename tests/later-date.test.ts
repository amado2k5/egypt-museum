// The date words of the later objects: parts of a century, Hijri years, months, decades.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateWordsOf, laterSpan } from '../tools/ingest/lib/later-date.ts';

const years = (text: string, b?: number, e?: number) => { const s = laterSpan(text, b, e); return [s.start?.y, s.end?.y, s.start?.p ?? s.end?.p]; };

test('a whole century comes from the words', () => {
  assert.deepEqual(years('14th–15th century', 1300, 1500), [1301, 1500, 'century']);
  assert.deepEqual(years('4th–7th century', 300, 600), [301, 700, 'century']);
  assert.deepEqual(years('500s', 500, 599), [501, 600, 'century']);
  assert.deepEqual(years('400s - 600s', 400, 699), [401, 700, 'century']);
  assert.deepEqual(years('300s–500s CE', 300, 599), [301, 600, 'century']);
  assert.deepEqual(years('3rd–12th centruy', 200, 1199), [201, 1200, 'century']);
});

test('a part of a century comes from the years that the museum gives beside the words', () => {
  assert.deepEqual(years('second quarter 16th century', 1525, 1550), [1525, 1550, 'circa']);
  assert.deepEqual(years('4th–early 5th century', 300, 435), [300, 435, 'circa']);
  assert.deepEqual(years('late 700s - early 800s', 775, 825), [775, 825, 'circa']);
  // Years outside the century that the words name are a slip: the words stay, with no part.
  assert.deepEqual(years('probably early 7th century', 500, 550), [601, 700, 'century']);
  assert.deepEqual(years('late 19th century'), [1801, 1900, 'century']);
  assert.deepEqual(years('mid-14th century (after 1342)', 1325, 1375), [1325, 1375, 'circa']);
  assert.deepEqual(years('shortly after 1285', 1260, 1310), [1285, 1285, 'circa']);
  assert.deepEqual(years('Between 1940 and 1949', 1940, 1940), [1940, 1949, 'circa']);
});

test('a Hijri year, a month and the year of a later print are no year of the thing', () => {
  assert.equal(dateWordsOf('dated 1214  AH/1799 CE'), 'dated 1799 CE');
  assert.deepEqual(years('dated 1214  AH/1799 CE', 1799, 1799), [1799, 1799, 'year']);
  assert.deepEqual(years('dated 363 AH/973–74 CE'), [973, 974, 'year']);
  assert.deepEqual(years('AH 417/1026 CE and between 1064 and 1066', 1001, 1091), [1026, 1026, 'year']);
  assert.deepEqual(years('December 1849–January 1850, printed 1852', 1849, 1850), [1849, 1850, 'year']);
  assert.deepEqual(years('dated June 4, 1036', 1036, 1036), [1036, 1036, 'year']);
  assert.deepEqual(years('April 1850', 1850, 1850), [1850, 1850, 'year']);
  assert.deepEqual(years('660–880 (radiocarbon date, 95% probability)', 635, 905), [660, 880, 'year']);
});

test('decades, bounds and the rest', () => {
  assert.deepEqual(years('1860s–70s', 1860, 1879), [1860, 1879, 'decade']);
  assert.deepEqual(years('1850s–1910s', 1850, 1919), [1850, 1919, 'decade']);
  assert.deepEqual(years('1901/25', 1901, 1901), [1901, 1925, 'year']);
  assert.deepEqual(years('after 1867', 1867, 1875), [1867, 1875, 'circa']);
  assert.deepEqual(laterSpan('before 1200', 1175, 1225), { end: { y: 1200, p: 'circa', note: 'before' } });
  assert.equal(laterSpan('15th century or later', 1400, 1499).start?.note, 'or later');
  assert.deepEqual(years('30 BCE–CE 364', -7000, 330), [-30, 364, 'year']);
  assert.deepEqual(years('ca. 1020–35', 995, 1060), [1020, 1035, 'circa']);
  assert.deepEqual(laterSpan(undefined), {});
});
