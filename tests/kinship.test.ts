import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doubtOf, isAdoption, parentMark } from '../tools/ingest/lib/kinship.ts';

test('a father by adoption and a disputed father are marked, and a plain father is not', () => {
  assert.equal(parentMark({ P1039: 'Q61740757' }), 'by adoption');
  assert.equal(parentMark({ P1039: 'Q66363652', P5102: 'Q18912752' }), 'disputed');
  assert.equal(parentMark({ P1039: 'Q66363656' }), undefined, 'a legal father is a father');
  assert.equal(parentMark({}), undefined);
});

test('each word of doubt of the source is kept, whichever qualifier holds it', () => {
  assert.equal(parentMark({ P5102: 'Q30230067' }), 'possibly', 'Tutankhamun and Akhenaten');
  assert.equal(parentMark({ P1480: ['Q18122778'] }), 'presumably', 'P1480 can have more than one value');
  assert.equal(parentMark({ P1480: ['Q5727902', 'Q56644435'] }), 'probably', '"circa" beside it is no word on a parent');
  assert.equal(doubtOf({ P1480: ['Q32188232'] }), 'allegedly', 'Caesarion, on the statement of his father');
  assert.equal(doubtOf({ P1480: ['Q5727902'] }), undefined);
});

test('an adoption is known by the word of the source, for a father and for a mother', () => {
  assert.equal(isAdoption({ P1039: 'Q61740757' }), true);
  assert.equal(parentMark({ P1039: 'Q61740758' }), 'by adoption');
  assert.equal(isAdoption({ P1039: 'Q66363652' }), false, 'a biological father');
});
