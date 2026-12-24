import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oddFact } from '../tools/ingest/lib/odd-facts.ts';

test('a list, a word for our own time and a trait of a person are no facts of a thing', () => {
  assert.match(oddFact('monument', { k: 'part of', v: 'list of World Heritage in Danger' })!, /list/);
  assert.match(oddFact('person', { k: 'part of', v: 'Gottbegnadeten list' })!, /list/);
  assert.match(oddFact('event', { k: 'period', v: '2005-2006 one-year-period' })!, /date/);
  assert.match(oddFact('event', { k: 'period', v: 'newest history' })!, /date/);
  assert.match(oddFact('topic', { k: 'occupation', v: 'necropolis scholar' })!, /topic/);
  assert.match(oddFact('holder', { k: 'citizenship', v: 'France' })!, /holder/);
  assert.match(oddFact('group', { k: 'elevation', v: 32 })!, /group/);
});

test('what a visitor can use stays', () => {
  assert.equal(oddFact('person', { k: 'occupation', v: 'scribe' }), undefined);
  assert.equal(oddFact('person', { k: 'part of', v: 'companions of the Prophet' }), undefined);
  assert.equal(oddFact('place', { k: 'population', v: 1200 }), undefined);
  assert.equal(oddFact('monument', { k: 'elevation', v: 78 }), undefined);
  assert.equal(oddFact('event', { k: 'period', v: 'Late Bronze Age' }), undefined);
  assert.equal(oddFact('monument', { k: 'part of', v: 'Pachomian monasteries' }), undefined);
});
