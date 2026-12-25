// The content-safety patterns are a copy of islam.museum's. These tests show that the copy works here and that
// ordinary words of Egypt's history are not caught by it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLOCKED, findBlocked, NON_MATCHES } from '../tools/safety/blocked.ts';

test('the pattern lists are present', () => {
  assert.ok(BLOCKED.length >= 5);
  assert.ok(NON_MATCHES.length >= 10);
});

test('a listed name is found', () => {
  // The name is assembled so that this file does not hold it as plain text.
  const name = ['Islamic', 'State'].join(' ');
  assert.equal(findBlocked(`A statement by the ${name} group.`).length > 0, true);
});

test('words of Egyptian history are not caught', () => {
  for (const text of [
    'Isis, the wife of Osiris and mother of Horus, was worshipped at Philae.',
    'The Temple of Isis stands on the island of Agilkia.',
    'The battle of Marj Dabiq in 1516 ended Mamluk rule in Syria.',
    'The Fatimid state moved its capital to Cairo in 973.',
    'Rashid Rida published the journal al-Manar in Cairo.',
    'An armed group attacked visitors at Luxor in 1997.',
  ]) {
    assert.deepEqual(findBlocked(text), [], text);
  }
});

test('a listed group that the shared list lacked, and the mosque whose name it took', () => {
  assert.ok(findBlocked("the Al-Aqsa Martyrs' Brigades").length > 0);
  assert.equal(findBlocked('Saladin prayed in al-Aqsa Mosque; the Church of the Martyrs').length, 0);
});
