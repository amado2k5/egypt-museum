// The picture review list: its shape, and how its entries change the flags that the words gave.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MediaReview, reviewShapeProblems, setOfMedia, sourceOfId } from '../tools/ingest/lib/media-review.ts';

const file = (more: Record<string, unknown> = {}) => ({
  about: 'What the looking decided for the pictures of a test museum.',
  looked: [{ set: 'test', pictures: 3, how: 'every picture at 400 px', at: '2026-12-24' }],
  flag: [], clear: [], drop: [], ...more,
});

test('a file with exactly the five keys and well-formed entries has no problem', () => {
  assert.deepEqual(reviewShapeProblems('test.json', file({
    flag: [{ id: 'media/test-1', flag: 'prophet-depiction', why: 'two men with a staff before a king' }],
    clear: [{ id: 'object/test-2', flag: 'human-remains', why: 'a closed jar' }],
    drop: [{ id: 'object/test-3', why: 'not of Egypt: Cairo, Illinois' }],
  })), []);
});

test('a file with a wrong shape is refused, and the message says where', () => {
  assert.match(reviewShapeProblems('t.json', [])[0], /is not an object/);
  assert.match(reviewShapeProblems('t.json', { ...file(), extra: 1 })[0], /the keys must be about, looked, flag, clear and drop/);
  assert.match(reviewShapeProblems('t.json', file({ flag: {} }))[0], /"flag" must be a list/);
  assert.match(reviewShapeProblems('t.json', file({ flag: [{ id: 'media/test-1', flag: 'nudity', why: 'x' }] }))[0], /flag\[0\]: the flag must be one of/);
  assert.match(reviewShapeProblems('t.json', file({ flag: [{ id: 'test-1', flag: 'human-remains', why: 'x' }] }))[0], /is not the id of a picture or of an object/);
  assert.match(reviewShapeProblems('t.json', file({ clear: [{ id: 'media/test-1', flag: 'human-remains', why: ' ' }] }))[0], /"why" must give the reason/);
  assert.match(reviewShapeProblems('t.json', file({ drop: [{ id: 'place/test-1', why: 'x' }] }))[0], /is not the id of a picture or of an object/);
  assert.match(reviewShapeProblems('t.json', file({ drop: [{ id: 'object/test-1', why: 'x', flag: 'human-remains' }] }))[0], /the keys must be id and why/);
  assert.match(reviewShapeProblems('t.json', file({ looked: [{ set: 'test', pictures: '3', how: 'x', at: '2026-12-24' }] }))[0], /"pictures" must be a whole number/);
  assert.match(reviewShapeProblems('t.json', file({ looked: [{ set: 'test', pictures: 3, how: 'x', at: 'today' }] }))[0], /"at" must be a day/);
  assert.throws(() => new MediaReview({ 't.json': file({ flag: 1 }) }), /The picture review list is not usable/);
});

test('two entries that disagree, or the same entry twice, are refused', () => {
  const twice = { id: 'media/test-1', flag: 'human-remains', why: 'a skull' };
  assert.throws(() => new MediaReview({ 'a.json': file({ flag: [twice] }), 'b.json': file({ flag: [twice] }) }), /b\.json: media\/test-1 with human-remains is in the list twice/);
  assert.throws(() => new MediaReview({ 'a.json': file({ flag: [twice], clear: [twice] }) }), /is in the list twice/);
  assert.throws(() => new MediaReview({ 'a.json': file({ flag: [twice], drop: [{ id: 'media/test-1', why: 'x' }] }) }), /is dropped and has a flag entry/);
});

test('an entry adds a flag that the words did not give and takes away one that they gave wrongly', () => {
  const r = new MediaReview({ 'a.json': file({
    flag: [{ id: 'media/test-1', flag: 'prophet-depiction', why: 'a figure of Moses' }],
    clear: [{ id: 'media/test-2', flag: 'human-remains', why: 'a closed jar' }],
  }) });
  assert.deepEqual(r.apply('media/test-1', []), ['prophet-depiction']);
  assert.deepEqual(r.apply('media/test-1', ['human-remains']), ['human-remains', 'prophet-depiction']);
  assert.deepEqual(r.apply('media/test-2', ['human-remains', 'prophet-depiction']), ['prophet-depiction']);
  assert.deepEqual(r.apply('media/test-3', ['human-remains']), ['human-remains']);
});

test('one flagged picture of an object is hidden and the object keeps its other pictures', () => {
  const r = new MediaReview({ 'a.json': file({ flag: [{ id: 'media/test-b', flag: 'prophet-depiction', why: 'the Virgin with the Child' }] }) });
  const got = r.flagsOf('object/test-1', [], ['media/test-a', 'media/test-b']);
  assert.deepEqual(got.object, []);
  assert.deepEqual(got.media.get('media/test-a'), []);
  assert.deepEqual(got.media.get('media/test-b'), ['prophet-depiction']);
});

test('an object whose every picture is flagged carries the flag itself, so its page gives the notice', () => {
  const r = new MediaReview({ 'a.json': file({ flag: [
    { id: 'media/test-a', flag: 'prophet-depiction', why: 'a crucifix with the figure' },
    { id: 'media/test-b', flag: 'prophet-depiction', why: 'the same' },
  ] }) });
  assert.deepEqual(r.flagsOf('object/test-1', [], ['media/test-a', 'media/test-b']).object, ['prophet-depiction']);
});

test('an entry for an object holds for all its pictures; an entry for a picture is read after it', () => {
  const r = new MediaReview({ 'a.json': file({
    flag: [{ id: 'media/test-b', flag: 'prophet-depiction', why: 'this plate shows Joseph' }, { id: 'object/test-2', flag: 'human-remains', why: 'an open coffin with the body' }],
    clear: [{ id: 'object/test-1', flag: 'prophet-depiction', why: 'calligraphy; no figure' }],
  }) });
  const one = r.flagsOf('object/test-1', ['prophet-depiction'], ['media/test-a', 'media/test-b']);
  assert.deepEqual(one.object, []);
  assert.deepEqual(one.media.get('media/test-a'), []);
  assert.deepEqual(one.media.get('media/test-b'), ['prophet-depiction']);
  const two = r.flagsOf('object/test-2', [], ['media/test-c']);
  assert.deepEqual(two.object, ['human-remains']);
  assert.deepEqual(two.media.get('media/test-c'), ['human-remains']);
});

test('a flag of the words stays where the list says nothing, with and without pictures', () => {
  const r = new MediaReview({ 'a.json': file() });
  assert.deepEqual(r.flagsOf('object/test-1', ['prophet-depiction'], []).object, ['prophet-depiction']);
  const got = r.flagsOf('object/test-1', ['prophet-depiction', 'human-remains'], ['media/test-a']);
  assert.deepEqual(got.object, ['human-remains', 'prophet-depiction']);
  assert.deepEqual(got.media.get('media/test-a'), ['human-remains', 'prophet-depiction']);
});

test('a cleared picture of an object flagged by its words is shown, and the object no longer carries the flag', () => {
  const r = new MediaReview({ 'a.json': file({ clear: [{ id: 'media/test-a', flag: 'prophet-depiction', why: 'the title page; no figure' }] }) });
  const got = r.flagsOf('object/test-1', ['prophet-depiction'], ['media/test-a', 'media/test-b']);
  assert.deepEqual(got.object, []);
  assert.deepEqual(got.media.get('media/test-a'), []);
  assert.deepEqual(got.media.get('media/test-b'), ['prophet-depiction']);
});

test('a veil on a picture is also on its object; a cleared veil of one picture leaves the words of the object', () => {
  const r = new MediaReview({ 'a.json': file({
    flag: [{ id: 'media/test-a', flag: 'human-remains', why: 'an unwrapped body' }],
    clear: [{ id: 'media/test-c', flag: 'human-remains', why: 'a closed jar; nothing of what it holds is seen' }],
  }) });
  assert.deepEqual(r.flagsOf('object/test-1', [], ['media/test-a', 'media/test-b']).object, ['human-remains']);
  const jar = r.flagsOf('object/test-2', ['human-remains'], ['media/test-c']);
  assert.deepEqual(jar.object, ['human-remains']);
  assert.deepEqual(jar.media.get('media/test-c'), []);
});

test('a dropped record is named with its reason, and the list knows which entries no run has met', () => {
  const r = new MediaReview({ 'a.json': file({
    flag: [{ id: 'media/test-9', flag: 'human-remains', why: 'a skull' }],
    drop: [{ id: 'object/test-3', why: 'not of Egypt: Cairo, Illinois' }, { id: 'object/other-1', why: 'a tarot pack' }],
  }) });
  assert.equal(r.dropped('object/test-4'), undefined);
  assert.deepEqual(r.unused('test').map((e) => `${e.list} ${e.id}`), ['flag media/test-9', 'drop object/test-3']);
  assert.equal(r.dropped('object/test-3'), 'not of Egypt: Cairo, Illinois');
  r.flagsOf('object/test-8', [], ['media/test-9']);
  assert.deepEqual(r.unused('test'), []);
  assert.deepEqual(r.unused('other').map((e) => e.id), ['object/other-1']);
});

test('the set of a picture is its Commons set, or its source', () => {
  assert.equal(sourceOfId('media/wellcome-geu4yk68'), 'wellcome');
  assert.equal(sourceOfId('object/met-547758'), 'met');
  assert.equal(setOfMedia({ id: 'media/met-547758' }), 'met');
  assert.equal(setOfMedia({ id: 'media/commons-101245566', x: { set: 'prisse-d-avesnes' } }), 'prisse-d-avesnes');
  const r = new MediaReview({ 'a.json': file(), 'b.json': file({ looked: [{ set: 'test', pictures: 4, how: 'by its words only', at: '2026-12-24' }, { set: 'other', pictures: 1, how: 'x', at: '2026-12-24' }] }) });
  assert.deepEqual([...r.lookedSets()], [['test', 7], ['other', 1]]);
});
