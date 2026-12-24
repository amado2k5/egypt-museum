// The owner of a numbered tomb, from the category of its pictures (tools/ingest/lib/tomb-name.ts, decision D263).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ownerIn } from '../site/lib/tombs.ts';
import { tombNameIn } from '../tools/ingest/lib/tomb-name.ts';

test('the category names the owner beside the same number', () => {
  assert.equal(tombNameIn('TT263', 'Tomb of Piay TT263'), 'Tomb of Piay');
  assert.equal(tombNameIn('MMA 202', 'Tomb of Amenemhat and Neferu (MMA 202)'), 'Tomb of Amenemhat and Neferu');
  assert.equal(tombNameIn('TT 71', 'Tomb of Senenmut, TT71'), 'Tomb of Senenmut');
  assert.equal(ownerIn(tombNameIn('TT263', 'Tomb of Piay TT263')!), 'Piay');
});

test('another number, no name, or nobody gives nothing', () => {
  assert.equal(tombNameIn('TT263', 'Tomb of Piay TT264'), undefined);
  assert.equal(tombNameIn('KV10', 'KV10'), undefined);
  assert.equal(tombNameIn('TT225', 'Tomb TT225'), undefined);
  assert.equal(tombNameIn('QV40', 'Tomb of unnamed queen QV40'), undefined);
  assert.equal(tombNameIn('KV39', undefined), undefined);
  // A tomb that has a name keeps it.
  assert.equal(tombNameIn('Tomb of Ti', 'Tomb of Ti D22'), undefined);
});
