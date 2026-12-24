// check:reviewed. The picture review list and the records agree, and every published picture was looked at.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { baseOfMediaId, flagsOfNames, reviewProblems } from '../tools/check/media-review.ts';
import { MediaReview } from '../tools/ingest/lib/media-review.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';

const list = (more: Record<string, unknown> = {}, pictures = 3) => new MediaReview({ 'test.json': {
  about: 'The pictures of a test museum.',
  looked: [{ set: 'test', pictures, how: 'every picture at 400 px', at: '2026-12-24' }],
  flag: [], clear: [], drop: [], ...more,
} });
const media = (id: string, more: Partial<Rec> = {}): { file: string; line: number; rec: Rec } => ({
  file: 'data/media/test-00.jsonl', line: 1,
  rec: {
    id, kind: 'image', label: 'A picture', lic: 'cc0', credit: 'A museum', page: 'https://example.org/1',
    rel: [['depicts', id.replace('media/', 'object/'), { s: 0 }]],
    file: { base: baseOfMediaId(id), w: [400], fmt: 'avif' },
    src: [{ id: 'source/test' }], prov: { by: 'test', v: 1 }, ...more,
  },
});
const hidden = (id: string) => media(id, { file: undefined, x: { base: baseOfMediaId(id) }, flags: ['prophet-depiction'] });
const object = (flags: string[] = []) => ({ file: 'data/object/test-00.jsonl', line: 1, flags });
const messages = (...args: Parameters<typeof reviewProblems>) => reviewProblems(...args).map((p) => p.message);

test('the base of a picture from its id', () => {
  assert.equal(baseOfMediaId('media/wellcome-geu4yk68'), 'wellcome/geu4yk68');
  assert.equal(baseOfMediaId('media/walters-80062-0'), 'walters/80062-0');
});

test('a list that agrees with the records has no problem', () => {
  const r = list({
    flag: [{ id: 'media/test-1', flag: 'prophet-depiction', why: 'a figure of Moses' }, { id: 'media/test-2', flag: 'human-remains', why: 'an unwrapped body' }],
    clear: [{ id: 'media/test-3', flag: 'human-remains', why: 'a closed jar' }, { id: 'object/test-5', flag: 'prophet-depiction', why: 'calligraphy; no figure' }],
    drop: [{ id: 'object/test-4', why: 'not of Egypt' }, { id: 'media/test-6', why: 'a nude studio photograph' }],
  });
  const m = [hidden('media/test-1'), media('media/test-2', { flags: ['human-remains'] }), media('media/test-3')];
  const objects = new Map([['object/test-5', object()]]);
  assert.deepEqual(messages(r, m, objects, ['test/2-400.avif', 'test/2-veil.avif', 'test/3-400.avif'], ['test/2-400.avif', 'test/3-400.avif']), []);
});

test('a word of remains or of a prophet in a title or a file name asks for the flag or for a decision', () => {
  const file = (name: string) => [{ id: 'source/wikimedia-commons', loc: `File:${name}` }];
  const names = ['Mummy of Katebet, British Museum.jpg', 'Mummy Masaherta Smith.JPG', 'Nazlet Khater Skeleton.jpg', 'Shoulder of a mummy with ba soul-MAHG 9171-P6130439.JPG'];
  for (const n of names) assert.deepEqual(flagsOfNames(media('media/test-1', { src: file(n) }).rec).map((x) => x.flag), ['human-remains'], n);
  assert.deepEqual(flagsOfNames(media('media/test-1', { src: file('Yaqub embraces Yusuf square.jpg') }).rec), [{ flag: 'prophet-depiction', name: 'Yaqub embraces Yusuf square' }]);
  assert.deepEqual(flagsOfNames(media('media/test-1', { src: file('Mosque of Yusuf Agha al-Hin.jpg') }).rec), []);
  const m = [media('media/test-1', { src: file(names[0]) }), media('media/test-2', { label: 'Mummy of a man' }), media('media/test-3', { label: 'Mummy of a man', flags: ['human-remains'] })];
  const got = messages(list(), m, new Map(), []);
  assert.equal(got.length, 2);
  assert.match(got[0], /media\/test-1: the name "Mummy of Katebet, British Museum" asks for the flag human-remains/);
  // A decision for the picture, or for the object that it shows, is enough.
  const clear = list({ clear: [{ id: 'media/test-1', flag: 'human-remains', why: 'a closed coffin' }, { id: 'object/test-2', flag: 'human-remains', why: 'a drawing' }] });
  assert.deepEqual(messages(clear, m, new Map([['object/test-2', object()]]), []), []);
});

test('an id of the list that is no record is reported', () => {
  const r = list({ flag: [{ id: 'media/test-9', flag: 'human-remains', why: 'a skull' }], clear: [{ id: 'object/test-8', flag: 'human-remains', why: 'a band' }] });
  assert.deepEqual(messages(r, [], new Map(), []), [
    'flag media/test-9: there is no record with this id',
    'clear object/test-8: there is no record with this id',
  ]);
});

test('a record that does not agree with the list is reported: the ingest was not run again', () => {
  const r = list({
    flag: [{ id: 'media/test-1', flag: 'prophet-depiction', why: 'a figure of Moses' }],
    clear: [{ id: 'media/test-2', flag: 'human-remains', why: 'a closed jar' }],
    drop: [{ id: 'object/test-3', why: 'not of Egypt' }, { id: 'media/test-4', why: 'a nude studio photograph' }],
  }, 9);
  const m = [media('media/test-1'), media('media/test-2', { flags: ['human-remains'] }), media('media/test-3'), media('media/test-4')];
  const got = messages(r, m, new Map([['object/test-3', object()]]), []);
  assert.equal(got.length, 5);
  assert.match(got[0], /media\/test-1: the list flags it prophet-depiction \(schema\/media-review\/test\.json\) and the record does not carry the flag/);
  assert.match(got[1], /media\/test-2: the list clears human-remains .* and the record still carries the flag/);
  assert.match(got[2], /object\/test-3: the list drops it .* and the record is still there/);
  assert.match(got[3], /media\/test-4: the list drops it .* and the record is still there/);
  assert.match(got[4], /media\/test-3: is a picture of object\/test-3, which the list drops/);
});

test('no file of a hidden or dropped picture is in the pack index or in the work folder', () => {
  const r = list({
    flag: [{ id: 'media/test-1', flag: 'prophet-depiction', why: 'a figure of Moses' }],
    drop: [{ id: 'media/test-2', why: 'a nude studio photograph' }],
  });
  // media/test-3 is hidden by its words and not by the list: its file must not be in a pack; the work folder
  // is asked only for what the list names.
  const m = [hidden('media/test-1'), hidden('media/test-3')];
  const got = messages(r, m, new Map(), ['test/1-400.avif', 'test/2-960.avif', 'test/3-400.avif', 'test/4-400.avif'], ['test/1-1920.avif', 'test/2-veil.avif', 'test/3-400.avif', 'test/4-400.avif']);
  assert.deepEqual(got, [
    'test/1-400.avif is a file of a picture that is hidden or dropped; it must not be in a pack',
    'test/2-960.avif is a file of a picture that is hidden or dropped; it must not be in a pack',
    'test/3-400.avif is a file of a picture that is hidden or dropped; it must not be in a pack',
    'a file of a picture that the list hides or drops lies in the work folder of the derived pictures; delete it',
    'a file of a picture that the list hides or drops lies in the work folder of the derived pictures; delete it',
  ]);
  assert.deepEqual(reviewProblems(r, m, new Map(), [], ['test/1-1920.avif']).map((p) => p.file), ['$EGYPT_WORK/media/test/1-1920.avif']);
});

test('the pictures of an object that the list hides as a whole are asked for in the work folder too', () => {
  const r = list({ flag: [{ id: 'object/test-1', flag: 'prophet-depiction', why: 'every plate shows Joseph' }] });
  const m = [hidden('media/test-a'), hidden('media/test-b')];
  m[0].rec.rel = [['depicts', 'object/test-1', { s: 0 }]];
  const got = reviewProblems(r, m, new Map([['object/test-1', object(['prophet-depiction'])]]), [], ['test/a-400.avif', 'test/b-400.avif']);
  assert.deepEqual(got.map((p) => p.file), ['$EGYPT_WORK/media/test/a-400.avif']);
});

test('every published picture belongs to a set that the list names under looked', () => {
  const r = list({}, 2);
  const m = [media('media/test-1'), media('media/test-2'), media('media/test-3'), hidden('media/test-4'),
    media('media/commons-1', { x: { set: 'bonfils' } }), media('media/commons-2', { x: { set: 'bonfils' } })];
  assert.deepEqual(messages(r, m, new Map(), []), [
    'the set "bonfils": 2 pictures are published and the list does not say that anybody looked at them',
    'the set "test": 3 pictures are published and the list says of 2 that they were looked at',
  ]);
  // A hidden picture is not published, so it does not count.
  assert.deepEqual(messages(list({}, 3), m.slice(0, 4), new Map(), []), []);
});
