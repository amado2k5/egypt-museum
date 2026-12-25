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

test('nobody of ancient Egypt spoke Arabic, and a person of the caliphate did', () => {
  assert.match(oddFact('person', { k: 'language', v: 'Arabic' }, -1500)!, /Arabic/);
  assert.match(oddFact('person', { k: 'language', v: 'Egyptian Arabic' }, 540)!, /Arabic/);
  assert.equal(oddFact('person', { k: 'language', v: 'Arabic' }, 833), undefined);
  assert.equal(oddFact('person', { k: 'language', v: 'Arabic' }), undefined);
  assert.equal(oddFact('person', { k: 'language', v: 'Old Arabic' }, -30), undefined);
  assert.equal(oddFact('person', { k: 'language', v: 'Coptic' }, 540), undefined);
});

test('a queen consort is no queen regnant, and a queen who ruled keeps the word', () => {
  assert.match(oddFact('person', { k: 'occupation', v: 'queen regnant' }, -1700, 'ancient Egyptian queen consort')!, /consort/);
  assert.match(oddFact('person', { k: 'office', v: 'queen regnant' }, undefined, 'Ancient Egyptian queen consort')!, /consort/);
  assert.equal(oddFact('person', { k: 'title', v: 'queen consort' }, -1700, 'ancient Egyptian queen consort'), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'queen regnant' }, -1760, 'Egyptian queen regnant'), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'queen regnant' }, -115, 'Queen of Egypt from 116–115 BC'), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'queen regnant' }, -115), undefined);
});
