import assert from 'node:assert/strict';
import { test } from 'node:test';
import { licenceProblems } from '../tools/check/media.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';
import { shareKey } from '../tools/media/lib/published.ts';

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
const bare = (...args: Parameters<typeof licenceProblems>) => licenceProblems(...args).map((p) => p.message);
/** The problems of a set whose preview cards are all there, so that a test names only the files that it is about. */
const messages: typeof bare = (m, pictures, index, ...rest) => {
  const cards = m.map(({ rec }) => shareKey(rec)).filter((k) => k !== undefined).sort().map((k) => line(k, 'share-0001.tar'));
  const pack = cards.length ? [{ ...packs(cards.length)[0]!, name: 'share-0001.tar' }] : [];
  return bare(m, pictures, { packs: [...index.packs, ...pack], lines: [...index.lines, ...cards] }, ...rest);
};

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

test('a picture has a preview card, and human remains have none', () => {
  const lines = [line('met/1-400.avif'), line('met/2-400.avif'), line('met/2-veil.avif')];
  const m = [media('media/met-1'), media('media/met-2', { flags: ['human-remains'] })];
  assert.deepEqual(bare(m, [], { packs: packs(3), lines }, licences), ['media/met-1: the file share/met/1.jpg is not in the pack index']);
  const share = { ...packs(2)[0]!, name: 'share-0001.tar' };
  const cards = [line('share/met/1.jpg', 'share-0001.tar'), line('share/met/2.jpg', 'share-0001.tar')];
  assert.deepEqual(bare(m, [], { packs: [...packs(3), share], lines: [...lines, ...cards] }, licences), ['share/met/2.jpg is in the pack index and no media record publishes it']);
});

test('a model, a film and a sound need their own file in the pack index, and a picture must not have one', () => {
  const model = media('media/petrie-uc1', { kind: 'model', play: { key: 'petrie/uc1.glb', n: 10 } });
  const own = (n: number) => packs(n).map((p) => ({ ...p, name: 'av-0001.tar' }));
  const lines = [line('petrie/uc1-400.avif', 'av-0001.tar'), line('petrie/uc1.glb', 'av-0001.tar')];
  assert.deepEqual(messages([model], [], { packs: own(2), lines }, licences), []);
  // Films, sounds and scans have packs of their own (`tools/media/lib/pack-family.ts`).
  assert.deepEqual(messages([model], [], { packs: packs(2), lines: [line('petrie/uc1-400.avif'), line('petrie/uc1.glb')] }, licences),
    ['petrie/uc1-400.avif is of the family "av" and is in pack-0001.tar', 'petrie/uc1.glb is of the family "av" and is in pack-0001.tar']);
  assert.deepEqual(messages([model], [], { packs: own(1), lines: lines.slice(0, 1) }, licences), ['media/petrie-uc1: the file petrie/uc1.glb is not in the pack index']);
  const both = messages([media('media/met-1', { play: { key: 'met/1.glb', n: 10 } })], [], { packs: packs(2), lines: [line('met/1-400.avif'), line('met/1.glb')] }, licences);
  assert.deepEqual(both, ['media/met-1: a record of the kind "image" has no file to play']);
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

test('each family of packs has its own order, and a file stands in a pack of its own family', () => {
  const m = [media('media/met-1'), media('media/description-1')];
  const both = [...packs(1), { ...packs(1)[0], name: 'plates-0001.tar' }];
  const met = line('met/1-400.avif');
  const plate = line('description/1-400.avif', 'plates-0001.tar');
  assert.deepEqual(messages(m, [], { packs: both, lines: [met, plate] }, licences), []);
  const wrong = messages(m, [], { packs: [{ ...packs(2)[0] }], lines: [met, line('description/1-400.avif')] }, licences);
  assert.deepEqual(wrong, ['description/1-400.avif is of the family "plates" and is in pack-0001.tar']);
  const torn = messages([...m, media('media/met-2')], [], { packs: [packs(2)[0], both[1]], lines: [met, plate, line('met/2-400.avif')] }, licences);
  assert.deepEqual(torn, ['the lines of the family "main" do not stand together at met/2-400.avif']);
});
