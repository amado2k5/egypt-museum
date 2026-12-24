import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { indexReview, lookedProblems, reviewProblems, type Review } from '../tools/ingest/lib/commons-review.ts';

const review: Review = {
  about: 'a test',
  looked: [{ set: 'bonfils', pictures: 3, how: 'every picture on a contact sheet', at: '2026-12-24' }],
  flag: [{ id: 'media/commons-1', flag: 'prophet-depiction', why: 'a mosaic of Christ' }],
  clear: [{ id: 'media/commons-2', flag: 'prophet-depiction', why: 'a place; no figure' }],
  drop: [{ id: 'media/commons-3', why: 'not of Egypt: Jerusalem' }, { id: 'media/commons-1', why: 'not of Egypt: Istanbul' }],
};

test('the list of looks has a fixed shape', () => {
  assert.deepEqual(reviewProblems(review), []);
  assert.deepEqual(reviewProblems(null), ['the list is not an object']);
  assert.match(reviewProblems({ looked: [], flag: [], clear: [] })[0], /"drop" is not a list/);
  const bad = (more: Partial<Review>) => reviewProblems({ ...review, ...more }).join('\n');
  assert.match(bad({ flag: [{ id: 'media/met-1', flag: 'prophet-depiction', why: 'x' }] }), /not the id of a Commons picture/);
  assert.match(bad({ flag: [{ id: 'media/commons-1', flag: 'no-depiction', why: 'x' }] }), /a look gives or clears only/);
  assert.match(bad({ flag: [{ id: 'media/commons-1', flag: 'human-remains', why: ' ' }] }), /does not say why/);
  assert.match(bad({ clear: [{ id: 'media/commons-1', flag: 'prophet-depiction', why: 'x' }] }), /both given and cleared/);
  assert.match(bad({ drop: [{ id: 'media/commons-3', why: 'a' }, { id: 'media/commons-3', why: 'b' }] }), /there twice/);
  assert.match(bad({ looked: [{ set: 'bonfils', pictures: 3, how: '', at: '24 December' }] }), /does not say how[^]*has no day/);
  assert.match(bad({ looked: [...review.looked, ...review.looked] }), /the set "bonfils" is there twice/);
});

test('what the look decided is found by the id of the picture', () => {
  const idx = indexReview(review);
  assert.deepEqual(idx.of('media/commons-1'), { add: ['prophet-depiction'], remove: [], drop: 'not of Egypt: Istanbul' });
  assert.deepEqual(idx.of('media/commons-2'), { add: [], remove: ['prophet-depiction'] });
  assert.equal(idx.of('media/commons-9'), undefined);
  assert.equal(idx.looked('bonfils'), 3);
  assert.equal(idx.looked('history-of-cairo'), undefined);
});

test('a set enters only when the list says that exactly its pictures were looked at', () => {
  assert.deepEqual(lookedProblems(review, { bonfils: 3 }), []);
  assert.match(lookedProblems(review, { bonfils: 4 })[0], /has 4 pictures and the list says that 3 were looked at/);
  assert.match(lookedProblems(review, { bonfils: 2 })[0], /has 2 pictures and the list says that 3/);
  assert.match(lookedProblems(review, { bonfils: 3, 'history-of-cairo': 10 })[0], /"history-of-cairo" has 10 pictures and the list does not say that anyone looked/);
});

test('the list of the repository has no problem', () => {
  const real = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'schema', 'media-review', 'commons.json'), 'utf8'));
  assert.deepEqual(reviewProblems(real), []);
});
