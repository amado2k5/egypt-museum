import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chapterForDate, chapterForYear } from '../tools/ingest/lib/chronology.ts';

const day = (y: number, m: number, d?: number) => chapterForDate({ y, m, ...(d ? { d } : {}), p: d ? 'day' : 'month' })?.id;
test('in a year in which one chapter follows another, the day decides', () => {
  assert.equal(day(1970, 4, 8), 'period/republic-nasser');
  assert.equal(day(1970, 9, 28), 'period/republic-sadat-mubarak');
  assert.equal(day(1250, 2, 8), 'period/ayyubid');
  assert.equal(day(1250, 5), 'period/bahri-mamluk');
  assert.equal(day(2011, 1, 1), 'period/republic-sadat-mubarak');
  assert.equal(day(2011, 1, 25), 'period/egypt-today');
  assert.equal(day(1517, 1, 22), 'period/ottoman');
  assert.equal(chapterForDate({ y: 969, m: 2, d: 6, p: 'day' }, 969, { y: 969, m: 7, d: 9, p: 'day' })?.id, 'period/fatimid');
  assert.equal(chapterForDate({ y: 1970, p: 'year' })?.id, 'period/republic-sadat-mubarak');
});
test('the years between the French and Muhammad Ali have a chapter', () => {
  assert.equal(chapterForYear(1801)?.id, 'period/french-expedition');
  assert.equal(chapterForYear(1803)?.id, 'period/muhammad-ali');
  assert.equal(chapterForYear(-900000), undefined);
});
