import assert from 'node:assert/strict';
import { test } from 'node:test';
import { firstSentence } from '../tools/ingest/lib/sentence.ts';

test('a short form or a bracket does not end the first sentence', () => {
  assert.equal(firstSentence('Cousin and son-in-law of the Prophet and the fourth caliph (r. 656–661 CE); the first Imam in Shia tradition. The rest.'),
    'Cousin and son-in-law of the Prophet and the fourth caliph (r. 656–661 CE); the first Imam in Shia tradition.');
  assert.equal(firstSentence('He was the son of the governor Ahmad b. Tulun and ruled after him {cite:x p. 3}. More.'), 'He was the son of the governor Ahmad b. Tulun and ruled after him.');
  assert.equal(firstSentence('A quarter that the emir J. W. Smith described ca. 1850 as "ruined." It stands.'), 'A quarter that the emir J. W. Smith described ca. 1850 as "ruined."');
});

test('a letter after an apostrophe is the end of a word and not a short form', () => {
  assert.equal(firstSentence("A lexicographer and man of letters from Herat, a Shafi'i. He studied first."), "A lexicographer and man of letters from Herat, a Shafi'i.");
});

test('a long sentence is cut after a clause or a word and says so', () => {
  const long = `The town was taken by treaty after a siege, ${'and it was lost and won again, '.repeat(5)}so the caliph rebuilt it; its walls were ${'long and '.repeat(20)}high.`;
  assert.match(firstSentence(long), /so the caliph rebuilt it …$/);
  const words = `The town ${'was taken and lost and '.repeat(20)}rebuilt.`;
  assert.match(firstSentence(words), / (?:was|taken|and|lost) …$/);
  assert.ok(firstSentence(words).length <= 302);
});

test('a short text stays whole', () => {
  assert.equal(firstSentence('Egyptian author'), 'Egyptian author');
  assert.equal(firstSentence('  A   sura . '), 'A sura .');
});
