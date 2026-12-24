import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allRecords } from '../tools/ingest/lib/jsonl.ts';
import { guardEarlyYears } from '../tools/ingest/lib/early-years.ts';

const wd = [{ id: 'source/wikidata', ref: 'Q43247' }], met = [{ id: 'source/met-open-access' }];

test('a year before 664 BCE from Wikidata is an approximate one, also when it has a day', () => {
  const battle = { start: { y: -1457, m: 4, d: 16, p: 'day', s: 0 }, src: wd };
  assert.equal(guardEarlyYears(battle), 1);
  assert.deepEqual(battle.start, { y: -1457, p: 'circa', s: 0 });
  const king = { start: { y: -1300, p: 'century' }, end: { y: -1213, p: 'year' }, src: wd };
  assert.equal(guardEarlyYears(king), 1);
  assert.deepEqual([king.start.p, king.end.p], ['century', 'circa']);
});

test('a later year, and the years of a museum, stay as they are', () => {
  assert.equal(guardEarlyYears({ start: { y: -525, p: 'year' }, src: wd }), 0);
  assert.equal(guardEarlyYears({ start: { y: 1457, m: 4, d: 16, p: 'day' }, src: wd }), 0);
  assert.equal(guardEarlyYears({ start: { y: -1353, p: 'year' }, end: { y: -1319, p: 'year' }, src: met }), 0);
});

test('no record says an exact early year on the word of Wikidata', () => {
  const left: string[] = [];
  for (const r of allRecords(['person', 'event', 'monument', 'state', 'topic', 'group', 'work'])) {
    if (guardEarlyYears(structuredClone(r) as unknown as Record<string, unknown>)) left.push(r.id);
  }
  assert.deepEqual(left, []);
});
