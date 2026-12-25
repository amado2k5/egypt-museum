import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parentMark } from '../tools/ingest/lib/kinship.ts';

test('a father by adoption and a disputed father are marked, and a plain father is not', () => {
  assert.equal(parentMark({ P1039: 'Q61740757' }), 'by adoption');
  assert.equal(parentMark({ P1039: 'Q66363652', P5102: 'Q18912752' }), 'disputed');
  assert.equal(parentMark({ P1039: 'Q66363656' }), undefined, 'a legal father is a father');
  assert.equal(parentMark({}), undefined);
});
