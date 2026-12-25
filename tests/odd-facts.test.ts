import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oddFact, outsideLife } from '../tools/ingest/lib/odd-facts.ts';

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
  assert.match(oddFact('person', { k: 'title', v: 'king' }, undefined, 'Ancient Egyptian queen consort')!, /consort/);
  assert.equal(oddFact('person', { k: 'title', v: 'king' }, 1951, 'King of Egypt'), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'queen regnant' }, -1760, 'Egyptian queen regnant'), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'queen regnant' }, -115, 'Queen of Egypt from 116–115 BC'), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'queen regnant' }, -115), undefined);
});

test('a God\'s Wife of Amun was no sovereign, and a queen consort no female pharaoh', () => {
  const wife = 'ancient Egyptian princess and priestess, God\'s Wife of Amun';
  assert.match(oddFact('person', { k: 'occupation', v: 'sovereign' }, -586, wife)!, /priestess/);
  assert.match(oddFact('person', { k: 'occupation', v: 'sovereign' }, -600, '6th century BC Egyptian princess, High Priest of Amun')!, /priestess/);
  assert.match(oddFact('person', { k: 'occupation', v: 'female pharaoh' }, -1525, 'ancient Egyptian queen consort')!, /consort/);
  assert.equal(oddFact('person', { k: 'office', v: 'God\'s Wife of Amun' }, -586, wife), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'sovereign' }, -30, 'Queen of Ptolemaic Kingdom of Egypt from 51 to 30 BCE'), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'sovereign' }, -1186, 'Egyptian pharaoh of the 20th dynasty'), undefined);
});

test('no king, queen or vizier before 641 is a politician, unless the source describes a public life', () => {
  assert.match(oddFact('person', { k: 'occupation', v: 'politician' }, -2566, 'Fourth Dynasty ancient Egyptian pharaoh')!, /641/);
  assert.match(oddFact('person', { k: 'occupation', v: 'statesperson' }, 217, 'Roman emperor from 211 to 217')!, /641/);
  assert.match(oddFact('person', { k: 'occupation', v: 'politician' }, -2200)!, /641/);
  assert.match(oddFact('person', { k: 'occupation', v: 'statesperson' }, undefined, 'queen of Egypt during the 4th dynasty')!, /641/);
  assert.match(oddFact('person', { k: 'occupation', v: 'politician' }, undefined, 'Egyptian pharaoh of XIV dynasty')!, /641/);
  assert.equal(oddFact('person', { k: 'occupation', v: 'politician' }, -48, 'Ancient Roman politician, consul in 49 BCE'), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'statesperson' }, -44, 'Roman general and dictator'), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'politician' }, 682, 'Governor of Egypt'), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'politician' }, undefined, 'Egyptian politician'), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'politician' }, undefined, 'Prince of the Muhammad Ali dynasty'), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'politician' }), undefined);
  assert.equal(oddFact('person', { k: 'occupation', v: 'vizier' }, -1449, 'ancient Egyptian vizier'), undefined);
});

test('an office outside a life belongs to a namesake, and a marriage loses its impossible year only', () => {
  const life = [{ y: 1840, p: 'day' }, { y: 1914, p: 'day' }] as const;
  assert.equal(outsideLife(['held_office', 'topic/minister-of-public-works', { from: 1949, to: 1950 }], ...life), 'statement');
  assert.equal(outsideLife(['member_of', 'group/zamalek-sc', { from: 1920 }], { y: 1995, p: 'day' }), 'statement');
  assert.equal(outsideLife(['spouse_of', 'person/wahid-al-naqash', { from: 1937 }], { y: 1941, p: 'day' }), 'year');
  assert.equal(outsideLife(['held_office', 'topic/prime-minister-of-egypt', { from: 1891, to: 1893 }], ...life), undefined);
  assert.equal(outsideLife(['held_office', 'topic/pharaoh', { from: 1915 }], ...life), undefined, 'two sources count one year in two ways');
  assert.equal(outsideLife(['held_office', 'topic/pharaoh', { from: 1500 }], { y: 1600, p: 'century' }), undefined, 'a century is no year');
  assert.equal(outsideLife(['held_office', 'topic/pharaoh', { from: -1349, to: -1332 }], { y: -1370, p: 'year' }, { y: -1335, p: 'year' }), undefined, 'two chronologies');
  assert.equal(outsideLife(['member_of', 'holder/institut-degypte', { from: 1898, to: 1941 }], ...life), 'end');
  assert.equal(outsideLife(['held_office', 'topic/pasha', {}], ...life), undefined);
  assert.equal(outsideLife(['spouse_of', 'person/mohamed-ali-fattouh', { from: 1935, to: 1950 }], { y: 1926, p: 'day' }), 'year', 'a wedding at nine years');
  assert.equal(outsideLife(['held_office', 'topic/sultan-of-egypt', { from: 1421 }], { y: 1419, p: 'year' }), undefined, 'a sultan of two years');
  assert.equal(outsideLife(['died_in', 'place/cairo', { from: 1950 }], ...life), undefined);
});
