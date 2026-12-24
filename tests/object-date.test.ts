import assert from 'node:assert/strict';
import { test } from 'node:test';
import { midYear, ordinalSpan, parseDateText, spanFromSource } from '../tools/ingest/lib/object-date.ts';

test('a century and a millennium have no year 0 at either end', () => {
  assert.deepEqual(ordinalSpan(1, 'century', 'ce'), [1, 100]);
  assert.deepEqual(ordinalSpan(1, 'century', 'bce'), [-100, -1]);
  assert.deepEqual(ordinalSpan(3, 'millennium', 'bce'), [-3000, -2001]);
  assert.deepEqual(ordinalSpan(2, 'century', 'ce'), [101, 200]);
});

const texts: [string, { b?: number; e?: number; p: string } | undefined][] = [
  ['ca. 1479–1425 B.C.', { b: -1479, e: -1425, p: 'circa' }],
  ['664-525 BCE', { b: -664, e: -525, p: 'year' }],
  ['1539 - 1075 BCE', { b: -1539, e: -1075, p: 'year' }],
  // Around the year 1: the year before 1 CE is 1 BCE (-1). There is no year 0.
  ['1st century BCE', { b: -100, e: -1, p: 'century' }],
  ['1st century CE', { b: 1, e: 100, p: 'century' }],
  ['1st century BCE–1st century CE', { b: -100, e: 100, p: 'century' }],
  ['2nd century BCE–2nd century CE', { b: -200, e: 200, p: 'century' }],
  ['30 B.C.–A.D. 14', { b: -30, e: 14, p: 'year' }],
  ['100 BCE-300 CE', { b: -100, e: 300, p: 'year' }],
  ['1 BCE - 1 CE', { b: -1, e: 1, p: 'year' }],
  ['A.D. 1–100', { b: 1, e: 100, p: 'year' }],
  ['ca. 1 CE', { b: 1, e: 1, p: 'circa' }],
  ['0', undefined],
  // Other forms that museums write.
  ['after 600 CE', { b: 600, p: 'year' }],
  ['3rd millennium BCE', { b: -3000, e: -2001, p: 'millennium' }],
  ['5th/6th century', { b: 401, e: 600, p: 'century' }],
  ['mid 7th-late 4th century BCE', { b: -700, e: -301, p: 'century' }],
  ['302–9 CE', { b: 302, e: 309, p: 'year' }],
  ['1028 AH/AD 1618-1619', { b: 1618, e: 1619, p: 'year' }],
  // A dynasty number is not a year.
  ['Dynasty 21–25, ca. 1070–664 B.C.', { b: -1070, e: -664, p: 'circa' }],
  // A modern copy stands in the time of its original.
  ['A.D. 1913–1916; original ca. 1400 B.C.', { b: -1400, e: -1400, p: 'circa' }],
];

for (const [text, want] of texts) {
  // A key with no value and a missing key are the same here: both go through JSON.
  test(`date text "${text}"`, () => assert.deepEqual(JSON.parse(JSON.stringify(parseDateText(text) ?? null)), want ?? null));
}

test('a source year 0 means "no value": it is never written', () => {
  assert.deepEqual(spanFromSource('', 0, 0), {});
  assert.deepEqual(spanFromSource('', 0, 100), { end: { y: 100, p: 'year' } });
  assert.deepEqual(spanFromSource('', -100, 0), { start: { y: -100, p: 'year' } });
  assert.deepEqual(spanFromSource('', 0, 0, 'numbers'), {});
});

test('years on both sides of the year 1 are kept as they are', () => {
  assert.deepEqual(spanFromSource('', -1, 1), { start: { y: -1, p: 'year' }, end: { y: 1, p: 'year' } });
  assert.deepEqual(spanFromSource('', 1, 1), { start: { y: 1, p: 'year' }, end: { y: 1, p: 'year' } });
  assert.deepEqual(spanFromSource('', -1, -1), { start: { y: -1, p: 'year' }, end: { y: -1, p: 'year' } });
  assert.deepEqual(spanFromSource('', '0276', '0282'), { start: { y: 276, p: 'year' }, end: { y: 282, p: 'year' } });
});

test('an end before the start is dropped', () => {
  assert.deepEqual(spanFromSource('', -5, -10), { start: { y: -5, p: 'year' } });
});

test('the text leads for the Met: a century number in the year fields is not a year', () => {
  assert.deepEqual(spanFromSource('3rd century', 3, 3), { start: { y: 201, p: 'century' }, end: { y: 300, p: 'century' } });
  assert.deepEqual(spanFromSource('ca. 1479–1425 B.C.', -1479, -1425), { start: { y: -1479, p: 'circa' }, end: { y: -1425, p: 'circa' } });
});

test('the middle of a span is never the year 0', () => {
  assert.equal(midYear({ start: { y: -1 }, end: { y: 1 } }), 1);
  assert.equal(midYear({ start: { y: -5 }, end: { y: 5 } }), 1);
  assert.equal(midYear({ start: { y: -30 }, end: { y: 14 } }), -8);
  assert.equal(midYear({ start: { y: 100 } }), 100);
  assert.equal(midYear({}), undefined);
});
