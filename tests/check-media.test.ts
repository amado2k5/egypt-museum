import assert from 'node:assert/strict';
import { test } from 'node:test';
import { licenceProblems, lookProblems } from '../tools/check/media.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';

const licences = { cc0: { copy: true }, 'egypt-pd': { copy: false } };
const media = (id: string, more: Partial<Rec> = {}): { file: string; line: number; rec: Rec } => ({
  file: 'data/media/test-00.jsonl', line: 1,
  rec: {
    id, kind: 'image', label: 'A picture', lic: 'cc0', credit: 'A museum', page: 'https://example.org/1',
    file: { base: id.replace('media/', '').replace('-', '/'), w: [400], fmt: 'avif' },
    src: [{ id: 'source/test' }], prov: { by: 'test', v: 1 }, ...more,
  },
});
const line = (k: string, p = 'pack-0001.tar') => ({ k, h: 'a'.repeat(64), n: 10, p });
const packs = (files: number) => [{ name: 'pack-0001.tar', sha256: 'b'.repeat(64), bytes: 4096, files }];
const picture = (id: string, img: string[], flags: string[] = []) => ({ file: 'data/object/test-00.jsonl', line: 1, id, img, flags });
const messages = (...args: Parameters<typeof licenceProblems>) => licenceProblems(...args).map((p) => p.message);

test('a full and matching set has no problem', () => {
  const m = [media('media/met-1'), media('media/met-2', { flags: ['human-remains'] })];
  const index = { packs: packs(3), lines: [line('met/1-400.avif'), line('met/2-400.avif'), line('met/2-veil.avif')] };
  assert.deepEqual(messages(m, [picture('object/met-1', ['media/met-1'])], index, licences), []);
});

test('a media record needs a licence that allows copying, a credit and the address of its original', () => {
  const m = [media('media/met-1', { lic: 'egypt-pd' }), media('media/met-2', { credit: '' }), media('media/met-3', { page: 'not an address' })];
  const index = { packs: packs(3), lines: [line('met/1-400.avif'), line('met/2-400.avif'), line('met/3-400.avif')] };
  const got = messages(m, [], index, licences);
  assert.equal(got.length, 3);
  assert.match(got[0], /media\/met-1: the licence class "egypt-pd" does not allow copying/);
  assert.match(got[1], /media\/met-2: no credit/);
  assert.match(got[2], /media\/met-3: no address/);
});

test('img must point to a media record', () => {
  const got = messages([media('media/met-1')], [picture('object/met-9', ['media/met-9'])], { packs: packs(1), lines: [line('met/1-400.avif')] }, licences);
  assert.deepEqual(got, ['object/met-9: img points to media/met-9, which is not a media record']);
});

test('every file of a picture that may be shown must be in the pack index', () => {
  const got = messages([media('media/met-1', { flags: ['human-remains'] })], [], { packs: packs(1), lines: [line('met/1-400.avif')] }, licences);
  assert.deepEqual(got, ['media/met-1: the file met/1-veil.avif is not in the pack index']);
});

test('a picture flagged prophet-depiction has no file, is in no pack and is shown by no record', () => {
  const hidden = media('media/met-1', { flags: ['prophet-depiction'], file: undefined, x: { base: 'met/1' } });
  assert.deepEqual(messages([hidden], [], { packs: [], lines: [] }, licences), []);
  const packed = messages([hidden], [], { packs: packs(1), lines: [line('met/1-400.avif')] }, licences);
  assert.deepEqual(packed, ['met/1-400.avif is a file of a picture flagged prophet-depiction; it must not be in a pack']);
  const shown = messages([hidden], [picture('object/met-1', ['media/met-1'], ['prophet-depiction'])], { packs: [], lines: [] }, licences);
  assert.equal(shown.length, 2);
  assert.match(shown[0], /is flagged prophet-depiction and has a picture in img/);
  assert.match(shown[1], /img points to media\/met-1, which is flagged prophet-depiction/);
  const withFile = messages([media('media/met-1', { flags: ['prophet-depiction'] })], [], { packs: [], lines: [] }, licences);
  assert.deepEqual(withFile, ['media/met-1: is flagged prophet-depiction and still has a file']);
});

test('the index must be sorted, must name listed packs and must hold nothing that no record publishes', () => {
  const m = [media('media/met-1'), media('media/met-2')];
  const index = { packs: packs(2), lines: [line('met/2-400.avif'), line('met/1-400.avif', 'pack-0009.tar'), line('met/7-400.avif')] };
  const got = messages(m, [], index, licences);
  assert.ok(got.some((t) => /not sorted by key at met\/1-400.avif/.test(t)));
  assert.ok(got.some((t) => /met\/1-400.avif is in pack-0009.tar, which packs.json does not list/.test(t)));
  assert.ok(got.some((t) => /met\/7-400.avif is in the pack index and no media record publishes it/.test(t)));
  assert.ok(got.some((t) => /pack-0001.tar: packs.json says 2 files, the index has 2/.test(t)) === false);
});

test('many problems of one sort are counted, not all listed', () => {
  const m = Array.from({ length: 40 }, (_, i) => media(`media/met-${i + 1}`));
  const got = messages(m, [], { packs: [], lines: [] }, licences);
  assert.equal(got.length, 26);
  assert.match(got[25], /15 more problems of the sort "missing"/);
});

test('the pictures of Commons agree with the list of the pictures that a person looked at', () => {
  const commons = (n: number, more: Partial<Rec> = {}) => media(`media/commons-${n}`, { x: { set: 'bonfils' }, ...more });
  const review = {
    looked: [{ set: 'bonfils', pictures: 3, how: 'every picture on a contact sheet', at: '2026-12-24' }],
    flag: [{ id: 'media/commons-1', flag: 'prophet-depiction', why: 'a mosaic of Christ' }],
    clear: [{ id: 'media/commons-2', flag: 'prophet-depiction', why: 'a place; no figure' }],
    drop: [{ id: 'media/commons-3', why: 'not of Egypt: Jerusalem' }],
  };
  const say = (m: ReturnType<typeof media>[], r: unknown = review) => lookProblems(m, r).map((p) => p.message);
  assert.deepEqual(say([commons(1, { flags: ['prophet-depiction'] }), commons(2), commons(4), media('media/met-1')]), []);
  assert.match(say([commons(1)])[0], /media\/commons-1: a look gave the flag prophet-depiction and the record does not have it/);
  assert.match(say([commons(2, { flags: ['prophet-depiction'] })])[0], /a look cleared the flag prophet-depiction and the record still has it/);
  assert.match(say([commons(3)])[0], /the list of looks leaves this picture out \(not of Egypt: Jerusalem\) and it has a record/);
  // A set that nobody looked at, and a set with more pictures than were looked at.
  assert.match(say([commons(4, { x: { set: 'history-of-cairo' } })])[0], /the set "history-of-cairo" has 1 pictures in the museum and the list does not say/);
  assert.match(say([commons(4), commons(5), commons(6), commons(7)])[0], /the set "bonfils" has 4 pictures in the museum and the list says that 3 were looked at/);
  // No list at all, a list that is not JSON, a list with a wrong shape.
  assert.match(lookProblems([commons(4)], undefined)[0].message, /there are 1 pictures of Wikimedia Commons and no list/);
  assert.deepEqual(lookProblems([media('media/met-1')], undefined), []);
  assert.deepEqual(say([commons(4)], null), ['the list is not an object']);
  assert.match(say([commons(4)], { ...review, drop: 'none' })[0], /"drop" is not a list/);
});
