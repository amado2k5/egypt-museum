import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { placeReader, placesProblems, wordPattern, type Places } from '../tools/ingest/lib/commons-places.ts';

const places: Places = { egypt: ['egypt*', 'cairo', 'medinet habu', 'nile'], elsewhere: ['jerusalem', 'holy land', 'palestin*', "souvenirs d'orient, 1878"] };
const where = placeReader(places);

test('a place word is matched whole, without regard to capitals; * stands for further letters', () => {
  const re = wordPattern(['cairo', 'egypt*', 'nile']);
  assert.ok(re.test('A street in CAIRO'));
  assert.ok(re.test('Egyptian women'));
  assert.ok(re.test('(Egypt.)'));
  assert.ok(!re.test('Cairouan'));
  assert.ok(!re.test('Juvenile court'));
  assert.ok(!re.test('Senile'));
});

test('a space in a word also matches a hyphen, and a longer word is not cut short', () => {
  const re = wordPattern(['medinet habu', 'holy land']);
  assert.ok(re.test('Entrance to Temple Medinet-Habu'));
  assert.ok(re.test('Views of the Holy  Land'));
  assert.ok(!re.test('Holyland Model'));
});

test('a picture is of Egypt, of elsewhere, of both, or of neither by the words of its title and categories', () => {
  assert.deepEqual(where(['Karnak', 'Photographs of Egypt by Francis Frith']), { cls: 'egypt', egypt: 'Egypt' });
  assert.deepEqual(where(['Mosque of Omar', 'Jerusalem in the 1880s']), { cls: 'elsewhere', elsewhere: 'Jerusalem' });
  assert.equal(where(['Coptic convent', 'Jerusalem', 'Photographs of Egypt and Palestine']).cls, 'both');
  assert.equal(where(['Arabpipe', 'Félix Bonfils']).cls, 'neither');
  assert.equal(where(["Souvenirs d'Orient, 1878 by Félix Bonfils 0042"]).cls, 'elsewhere');
});

test('the word lists are checked: small letters, no word twice or in both lists, no very short word', () => {
  assert.deepEqual(placesProblems(places), []);
  assert.match(placesProblems({ egypt: ['Cairo'], elsewhere: ['jerusalem'] })[0], /not a word in small letters/);
  assert.match(placesProblems({ egypt: ['cairo', 'cairo'], elsewhere: ['jerusalem'] })[0], /there twice/);
  assert.match(placesProblems({ egypt: ['cairo'], elsewhere: ['cairo'] })[0], /in both lists/);
  assert.match(placesProblems({ egypt: ['ni'], elsewhere: ['jerusalem'] })[0], /shorter than three letters/);
  assert.match(placesProblems({ egypt: [] })[0], /not a list of words/);
});

test('the word lists of the repository have no problem and read the known cases', () => {
  const real = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'schema', 'commons-places.json'), 'utf8')) as Places;
  assert.deepEqual(placesProblems(real), []);
  const read = placeReader(real);
  assert.equal(read(['Ruines de Karnac', 'Félix Bonfils']).cls, 'egypt');
  assert.equal(read(['Mur des lamentations', 'Jérusalem']).cls, 'elsewhere');
  assert.equal(read(['Grece -533 LACMA M.2008.40.267']).cls, 'elsewhere');
  assert.equal(read(['Photographies de Palestine, Egypte, Grèce, Syrie - btv1b10102145w (22 of 33)']).cls, 'both');
  // A doubtful name is in neither list: the look decides.
  assert.equal(read(['Mosque of Omar']).cls, 'neither');
  assert.equal(read(['Damask textile']).cls, 'neither');
});
