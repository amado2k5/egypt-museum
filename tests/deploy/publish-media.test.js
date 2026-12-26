// The media publisher and its tar reader, against an S3 held in memory. The packs are made in a temporary folder
// by the test; no pack is ever in git.
import assert from 'node:assert/strict';
import { uploadRule } from '../../tools/deploy/lib/uploadable.ts';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { USER_AGENT } from '../../tools/deploy/lib/environments.mjs';
import { readTarIndex } from '../../tools/deploy/lib/tar.mjs';
import {
  MEDIA_INDEX, MEDIA_MANIFEST_KEY, formatMediaPlan, loadMediaIndex, main, makeMediaPlan, mediaKey, mediaRefusals, packUrl,
  publishMedia, releaseDownloader,
} from '../../tools/deploy/publish-media.mjs';
import { bytesOf, fakeS3, jsonOf, sha256, tarOf, testStore, writeTree } from './helpers.js';

const B = 'islam-museum-uat';
const quiet = { rule: () => undefined, log: () => {}, pause: async () => {}, sameKeySpacingMs: 0 };

const MEDIA = {
  'met/1-960.avif': bytesOf(3000, 1),
  'met/1-480.avif': bytesOf(1200, 2),
  'met/2-960.avif': bytesOf(2500, 3),
  'bm/7-960.webp': bytesOf(900, 4),
  'sound/adhan.mp3': bytesOf(5000, 5),
  'models/mask.glb': bytesOf(700, 6),
};
const PACKS = {
  'pack-0001.tar': ['met/1-960.avif', 'met/1-480.avif', 'met/2-960.avif'],
  'pack-0002.tar': ['bm/7-960.webp', 'sound/adhan.mp3'],
  'pack-0003.tar': ['models/mask.glb'],
};

/** The packs and their index in a new folder: { root, index, packs, remove, download, downloads }. */
async function mediaFixture(t, { media = MEDIA, packs = PACKS } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'egypt-media-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const packDir = join(root, 'release');
  const index = join(root, 'derived-media');
  await mkdir(packDir);
  await mkdir(index);
  const packList = [];
  const lines = [];
  for (const [name, keys] of Object.entries(packs)) {
    const tar = tarOf(Object.fromEntries(keys.map((k) => [k, media[k]])));
    await writeFile(join(packDir, name), tar);
    packList.push({ name, sha256: sha256(tar), bytes: tar.length, files: keys.length });
    for (const k of keys) lines.push({ k, h: sha256(media[k]), n: media[k].length, p: name });
  }
  lines.sort((a, b) => (a.k < b.k ? -1 : 1));
  await writeFile(join(index, 'packs.json'), `${JSON.stringify({ v: 1, packs: packList })}\n`);
  // Two files of lines, as a large index has.
  const half = Math.ceil(lines.length / 2);
  await writeFile(join(index, 'files-01.jsonl'), lines.slice(0, half).map((l) => `${JSON.stringify(l)}\n`).join(''));
  await writeFile(join(index, 'files-02.jsonl'), lines.slice(half).map((l) => `${JSON.stringify(l)}\n`).join(''));
  const downloads = [];
  const download = async (pack, file) => {
    downloads.push(pack.name);
    await copyFile(join(packDir, pack.name), file);
  };
  return { root, index, packDir, download, downloads };
}

// ---------------------------------------------------------------------------------------------------------------
// The tar reader

test('the tar reader finds every member and where its bytes are', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'egypt-tar-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  // The third name is longer than a tar header holds: it is written as GNU tar writes a long name.
  const members = { 'met/1-960.avif': bytesOf(1000, 1), 'met/empty.txt': Buffer.alloc(0), [`met/${'long-'.repeat(30)}name.avif`]: bytesOf(40, 4), 'met/exact.bin': bytesOf(512, 2), 'sound/a.mp3': bytesOf(513, 3) };
  const tar = tarOf(members);
  await writeFile(join(dir, 'a.tar'), tar);
  const index = await readTarIndex(join(dir, 'a.tar'));
  assert.deepEqual([...index.keys()], Object.keys(members));
  for (const [name, bytes] of Object.entries(members)) {
    const { offset, size } = index.get(name);
    assert.equal(size, bytes.length, name);
    assert.ok(tar.subarray(offset, offset + size).equals(bytes), name);
  }
});

test('the tar reader reads what the tar command of this machine writes, long names included', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'egypt-tar-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  // A name that no plain ustar header can hold (tar writes a pax or a GNU long-name header for it), and a path
  // that a ustar header holds only by splitting it into its two name fields.
  const long = `met/${'a-very-long-name-'.repeat(8)}960.avif`;
  const split = `deep/${'d'.repeat(60)}/${'e'.repeat(60)}/x.webp`;
  assert.ok(long.length > 100 && split.length > 100);
  const formats = [
    { flags: [], members: { 'met/1-960.avif': bytesOf(1000, 1), [long]: bytesOf(300, 2), [split]: bytesOf(2000, 3) } },
    { flags: ['--format', 'pax'], members: { 'met/1-960.avif': bytesOf(1000, 1), [long]: bytesOf(300, 2), [split]: bytesOf(2000, 3) } },
    { flags: ['--format', 'ustar'], members: { 'met/1-960.avif': bytesOf(1000, 1), [split]: bytesOf(2000, 3) } },
  ];
  for (const [i, { flags, members }] of formats.entries()) {
    const src = join(dir, `src${i}`);
    await writeTree(src, members);
    const file = join(dir, `t${i}.tar`);
    execFileSync('tar', [...flags, '-cf', file, '-C', src, 'met', 'deep'], { env: { ...process.env, COPYFILE_DISABLE: '1' }, stdio: 'pipe' });
    const tar = await readFile(file);
    const index = await readTarIndex(file);
    for (const [name, bytes] of Object.entries(members)) {
      const member = index.get(name);
      assert.ok(member, `tar ${flags.join(' ')}: ${name}`);
      assert.ok(tar.subarray(member.offset, member.offset + member.size).equals(bytes), name);
    }
    // Folders are not files.
    assert.equal(index.size, Object.keys(members).length);
  }
});

test('a damaged tar stops the reading', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'egypt-tar-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const tar = tarOf({ 'a.avif': bytesOf(100, 1), 'b.avif': bytesOf(100, 2) });
  const broken = Buffer.from(tar);
  broken[1024 + 3] ^= 0xff;
  await writeFile(join(dir, 'broken.tar'), broken);
  await assert.rejects(readTarIndex(join(dir, 'broken.tar')), /header at byte 1024 is damaged/);
  await writeFile(join(dir, 'short.tar'), tar.subarray(0, 512 + 50));
  await assert.rejects(readTarIndex(join(dir, 'short.tar')), /longer than the tar/);
});

// ---------------------------------------------------------------------------------------------------------------
// The index and the plan

test('a media key is under egypt/media/ and nowhere else', () => {
  assert.equal(mediaKey('met/546454-960.avif'), 'egypt/media/met/546454-960.avif');
  for (const k of ['../site/index.html', '../_meta/manifest.json', '../../school/x.avif', '/met/x.avif', 'met//x.avif', 'met/x y.avif', 'met/.hidden', 'met/', '', null, undefined, 5]) {
    assert.throws(() => mediaKey(k), /refusing/, JSON.stringify(k));
  }
  assert.equal(MEDIA_INDEX, 'derived/media');
});

test('the index is read from packs.json and every files-*.jsonl', async (t) => {
  const fx = await mediaFixture(t);
  const index = await loadMediaIndex(fx.index);
  assert.equal(index.packs.size, 3);
  assert.equal(index.files.size, 6);
  assert.deepEqual(index.files.get('met/1-960.avif'), { h: sha256(MEDIA['met/1-960.avif']), n: 3000, p: 'pack-0001.tar' });
  assert.equal(index.packs.get('pack-0001.tar').files, 3);
});

test('an index with a mistake is refused, and the message says where', async (t) => {
  const good = { k: 'met/x.avif', h: 'a'.repeat(64), n: 5, p: 'pack-0001.tar' };
  const cases = [
    [{ ...good, k: '../site/index.html' }, /files-01\.jsonl:1: refusing/],
    [{ ...good, k: 'met/x y.avif' }, /files-01\.jsonl:1: refusing/],
    [{ ...good, p: 'pack-0009.tar' }, /names the pack pack-0009\.tar, which packs\.json does not list/],
    [{ ...good, h: 'xyz' }, /files-01\.jsonl:1 is not/],
    [{ ...good, n: -1 }, /files-01\.jsonl:1 is not/],
  ];
  for (const [line, pattern] of cases) {
    const fx = await mediaFixture(t);
    await writeFile(join(fx.index, 'files-01.jsonl'), `${JSON.stringify(line)}\n`);
    await assert.rejects(loadMediaIndex(fx.index), pattern, JSON.stringify(line));
  }
  const fx = await mediaFixture(t);
  await writeFile(join(fx.index, 'files-02.jsonl'), `${JSON.stringify({ ...good, k: 'met/1-960.avif' })}\n`);
  await writeFile(join(fx.index, 'files-01.jsonl'), `${JSON.stringify({ ...good, k: 'met/1-960.avif' })}\nnot json\n`);
  await assert.rejects(loadMediaIndex(fx.index), /files-01\.jsonl:2 is not JSON/);
  await writeFile(join(fx.index, 'files-01.jsonl'), `${JSON.stringify({ ...good, k: 'met/1-960.avif' })}\n`);
  await assert.rejects(loadMediaIndex(fx.index), /the key met\/1-960\.avif is in the index twice/);
  await writeFile(join(fx.index, 'packs.json'), '{"v":1,"packs":[{"name":"../evil.tar","sha256":"x","bytes":1}]}');
  await assert.rejects(loadMediaIndex(fx.index), /a pack is/);
  await writeFile(join(fx.index, 'packs.json'), '{"v":2,"packs":[]}');
  await assert.rejects(loadMediaIndex(fx.index), /is not \{"v":1,"packs":\[\.\.\.\]\}/);
  await assert.rejects(loadMediaIndex(join(fx.root, 'nowhere')), /packs\.json cannot be read/);
});

test('the plan names only the packs that hold a missing or changed file', async (t) => {
  const fx = await mediaFixture(t);
  const index = await loadMediaIndex(fx.index);
  const all = makeMediaPlan({ index });
  assert.equal(all.first, true);
  assert.equal(all.writes, 6);
  assert.deepEqual(all.packs.map((p) => p.name), ['pack-0001.tar', 'pack-0002.tar', 'pack-0003.tar']);
  // Six files and one save of the manifest after each pack.
  assert.equal(all.classA, 9);
  const held = Object.fromEntries([...index.files].map(([k, e]) => [k, { h: e.h, n: e.n }]));
  delete held['bm/7-960.webp'];
  held['models/mask.glb'] = { h: 'b'.repeat(64), n: 700 };
  held['old/gone.avif'] = { h: 'c'.repeat(64), n: 1 };
  const some = makeMediaPlan({ index, live: { v: 1, files: held } });
  assert.equal(some.first, false);
  assert.equal(some.missing, 1);
  assert.equal(some.changed, 1);
  assert.equal(some.extra, 1);
  assert.deepEqual(some.packs.map((p) => [p.name, p.files.map((f) => f.k)]), [['pack-0002.tar', ['bm/7-960.webp']], ['pack-0003.tar', ['models/mask.glb']]]);
  assert.equal(some.classA, 4);
  const text = formatMediaPlan(some, { environmentName: 'uat', bucket: B }).join('\n');
  assert.match(text, /to upload: 2 files \(1 missing, 1 changed\)/);
  assert.match(text, /WARNING: 1 file\(s\) are in the bucket under the same name with other bytes/);
  assert.match(text, /1 file\(s\) of the media manifest are no longer in the index\. They stay in the bucket/);
  const none = makeMediaPlan({ index, live: { v: 1, files: Object.fromEntries([...index.files].map(([k, e]) => [k, { h: e.h, n: e.n }])) } });
  assert.equal(none.writes, 0);
  assert.equal(none.packs.length, 0);
  assert.equal(none.classA, 0);
  assert.deepEqual(mediaRefusals(all, { maxWrites: 9 }), []);
  assert.match(mediaRefusals(all, { maxWrites: 8 })[0], /needs 9 Class A operations, more than max_writes \(8\)/);
});

// ---------------------------------------------------------------------------------------------------------------
// Whole runs

test('the first run uploads every file of the index from its pack', async (t) => {
  const fx = await mediaFixture(t);
  const s3 = fakeS3();
  const lines = [];
  const result = await publishMedia({ store: testStore(s3), index: await loadMediaIndex(fx.index), download: fx.download, commit: 'abc', time: '2026-12-24T10:00:00Z', ...quiet, log: (line) => lines.push(line) });
  assert.equal(result.published, true);
  assert.match(lines.join('\n'), /FIRST UPLOAD/);
  for (const [k, bytes] of Object.entries(MEDIA)) {
    const kept = s3.objects.get(`${B}/egypt/media/${k}`);
    assert.ok(kept?.bytes.equals(bytes), k);
    assert.equal(kept.cacheControl, null);
  }
  const type = (k) => s3.objects.get(`${B}/egypt/media/${k}`).contentType;
  assert.equal(type('met/1-960.avif'), 'image/avif');
  assert.equal(type('bm/7-960.webp'), 'image/webp');
  assert.equal(type('sound/adhan.mp3'), 'audio/mpeg');
  assert.equal(type('models/mask.glb'), 'model/gltf-binary');
  // One pack at a time, each once; the manifest is saved after each pack.
  assert.deepEqual(fx.downloads, ['pack-0001.tar', 'pack-0002.tar', 'pack-0003.tar']);
  assert.equal(s3.ops.filter((op) => op.op === 'put' && op.key === MEDIA_MANIFEST_KEY).length, 3);
  const manifest = jsonOf(s3, MEDIA_MANIFEST_KEY);
  assert.deepEqual(Object.keys(manifest.files), Object.keys(MEDIA).sort());
  assert.deepEqual(manifest.files['met/1-960.avif'], { h: sha256(MEDIA['met/1-960.avif']), n: 3000 });
  assert.equal(s3.classA, result.plan.classA);
  // Only egypt/media/ and the media manifest were touched; nothing was listed or deleted.
  for (const op of s3.ops) assert.ok(['get', 'put'].includes(op.op) && (op.key.startsWith('egypt/media/') || op.key === MEDIA_MANIFEST_KEY), JSON.stringify(op));
});

test('a second run downloads nothing and writes nothing', async (t) => {
  const fx = await mediaFixture(t);
  const s3 = fakeS3();
  await publishMedia({ store: testStore(s3), index: await loadMediaIndex(fx.index), download: fx.download, ...quiet });
  s3.ops.length = 0;
  fx.downloads.length = 0;
  const again = await publishMedia({ store: testStore(s3), index: await loadMediaIndex(fx.index), download: fx.download, ...quiet });
  assert.equal(again.plan.writes, 0);
  assert.deepEqual(fx.downloads, []);
  assert.deepEqual(s3.ops.map((op) => `${op.op} ${op.key}`), [`get ${MEDIA_MANIFEST_KEY}`]);
});

test('new files of the index download only their pack; what left the index is never deleted', async (t) => {
  const first = await mediaFixture(t, { packs: { 'pack-0001.tar': PACKS['pack-0001.tar'], 'pack-0002.tar': PACKS['pack-0002.tar'] } });
  const s3 = fakeS3();
  await publishMedia({ store: testStore(s3), index: await loadMediaIndex(first.index), download: first.download, ...quiet });
  // The next index: pack 3 is new, and pack 2 is no longer named at all.
  const next = await mediaFixture(t, { packs: { 'pack-0001.tar': PACKS['pack-0001.tar'], 'pack-0003.tar': PACKS['pack-0003.tar'] } });
  s3.ops.length = 0;
  const lines = [];
  await publishMedia({ store: testStore(s3), index: await loadMediaIndex(next.index), download: next.download, ...quiet, log: (line) => lines.push(line) });
  assert.deepEqual(next.downloads, ['pack-0003.tar']);
  assert.deepEqual(s3.ops.filter((op) => op.op === 'put').map((op) => op.key), ['egypt/media/models/mask.glb', MEDIA_MANIFEST_KEY]);
  assert.equal(s3.ops.filter((op) => op.op === 'delete').length, 0);
  assert.ok(s3.objects.has(`${B}/egypt/media/bm/7-960.webp`));
  // The manifest still knows the file that left the index: it is still in the bucket.
  assert.ok(Object.hasOwn(jsonOf(s3, MEDIA_MANIFEST_KEY).files, 'bm/7-960.webp'));
  assert.match(lines.join('\n'), /2 file\(s\) of the media manifest are no longer in the index/);
});

test('a pack that is not the one the index describes is refused, and nothing of it is uploaded', async (t) => {
  const fx = await mediaFixture(t);
  const s3 = fakeS3();
  const tampered = async (pack, file) => {
    await fx.download(pack, file);
    if (pack.name === 'pack-0002.tar') {
      const bytes = await readFile(file);
      bytes[600] ^= 0x01;
      await writeFile(file, bytes);
    }
  };
  await assert.rejects(publishMedia({ store: testStore(s3), index: await loadMediaIndex(fx.index), download: tampered, ...quiet }), /pack-0002\.tar is not the pack that packs\.json describes .* 3 of 6 files were uploaded/);
  assert.ok(!s3.objects.has(`${B}/egypt/media/bm/7-960.webp`));
  assert.ok(!s3.objects.has(`${B}/egypt/media/sound/adhan.mp3`));
  // What the first pack gave is recorded, so the next run starts at the second pack.
  assert.deepEqual(Object.keys(jsonOf(s3, MEDIA_MANIFEST_KEY).files), ['met/1-480.avif', 'met/1-960.avif', 'met/2-960.avif']);
  fx.downloads.length = 0;
  await publishMedia({ store: testStore(s3), index: await loadMediaIndex(fx.index), download: fx.download, ...quiet });
  assert.deepEqual(fx.downloads, ['pack-0002.tar', 'pack-0003.tar']);
  assert.equal(Object.keys(jsonOf(s3, MEDIA_MANIFEST_KEY).files).length, 6);
});

test('a pack that lacks a file, or holds it with another size or other bytes, stops the run', async (t) => {
  const fx = await mediaFixture(t);
  const lines = (await readFile(join(fx.index, 'files-01.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
  // The index says that pack 1 holds a file that it does not hold.
  await writeFile(join(fx.index, 'files-01.jsonl'), [...lines, { k: 'met/9-960.avif', h: 'a'.repeat(64), n: 10, p: 'pack-0001.tar' }].map((l) => `${JSON.stringify(l)}\n`).join(''));
  const s3 = fakeS3();
  await assert.rejects(publishMedia({ store: testStore(s3), index: await loadMediaIndex(fx.index), download: fx.download, ...quiet }), /pack-0001\.tar does not hold met\/9-960\.avif/);
  assert.equal([...s3.objects.keys()].filter((key) => key.includes('/egypt/media/')).length, 0);
  // Another size.
  const wrongSize = lines.map((l) => (l.k === 'met/1-480.avif' ? { ...l, n: l.n + 1 } : l));
  await writeFile(join(fx.index, 'files-01.jsonl'), wrongSize.map((l) => `${JSON.stringify(l)}\n`).join(''));
  await assert.rejects(publishMedia({ store: testStore(fakeS3()), index: await loadMediaIndex(fx.index), download: fx.download, ...quiet }), /holds met\/1-480\.avif with 1200 bytes; the index gives 1201/);
  // The right size, other bytes: the upload of that file is refused.
  const wrongHash = lines.map((l) => (l.k === 'met/1-480.avif' ? { ...l, h: 'd'.repeat(64) } : l));
  await writeFile(join(fx.index, 'files-01.jsonl'), wrongHash.map((l) => `${JSON.stringify(l)}\n`).join(''));
  const s3c = fakeS3();
  await assert.rejects(publishMedia({ store: testStore(s3c), index: await loadMediaIndex(fx.index), download: fx.download, concurrency: 1, ...quiet }), /do not have the SHA-256/);
  assert.ok(!s3c.objects.has(`${B}/egypt/media/met/1-480.avif`));
});

test('a run that fails inside a pack records what was uploaded, and the next run sends only the rest', async (t) => {
  const fx = await mediaFixture(t);
  const s3 = fakeS3();
  s3.failWhen = (op) => (op.op === 'put' && op.key === 'egypt/media/met/2-960.avif' ? 403 : null);
  await assert.rejects(publishMedia({ store: testStore(s3), index: await loadMediaIndex(fx.index), download: fx.download, concurrency: 1, ...quiet }), /HTTP 403 AccessDenied\. 2 of 6 files were uploaded\. Start the workflow again/);
  assert.deepEqual(Object.keys(jsonOf(s3, MEDIA_MANIFEST_KEY).files), ['met/1-480.avif', 'met/1-960.avif']);
  s3.failWhen = null;
  s3.ops.length = 0;
  await publishMedia({ store: testStore(s3), index: await loadMediaIndex(fx.index), download: fx.download, concurrency: 1, ...quiet });
  const sent = s3.ops.filter((op) => op.op === 'put' && op.key.startsWith('egypt/media/')).map((op) => op.key);
  assert.deepEqual(sent, ['egypt/media/met/2-960.avif', 'egypt/media/bm/7-960.webp', 'egypt/media/sound/adhan.mp3', 'egypt/media/models/mask.glb']);
});

test('a plan-only run downloads nothing and writes nothing; the guard on writes stops a real run', async (t) => {
  const fx = await mediaFixture(t);
  const s3 = fakeS3();
  const lines = [];
  const plan = await publishMedia({ store: testStore(s3), index: await loadMediaIndex(fx.index), download: fx.download, planOnly: true, maxWrites: 2, ...quiet, log: (line) => lines.push(line) });
  assert.equal(plan.published, false);
  assert.equal(plan.refused.length, 1);
  assert.deepEqual(fx.downloads, []);
  assert.deepEqual(s3.ops.map((op) => op.op), ['get']);
  assert.match(lines.join('\n'), /A real run would be REFUSED/);
  await assert.rejects(publishMedia({ store: testStore(s3), index: await loadMediaIndex(fx.index), download: fx.download, maxWrites: 2, ...quiet }), /refused: this upload needs 9 Class A operations/);
  assert.deepEqual(fx.downloads, []);
  assert.equal(s3.objects.size, 0);
});

test('the check before a deploy: every media file of the index must be in the bucket', async (t) => {
  const fx = await mediaFixture(t);
  const s3 = fakeS3();
  const index = await loadMediaIndex(fx.index);
  await assert.rejects(publishMedia({ store: testStore(s3), index, download: fx.download, requireComplete: true, ...quiet }), /6 media file\(s\) of the index are not in the bucket .* run the Media workflow for uat first/);
  assert.deepEqual(fx.downloads, []);
  assert.equal(s3.objects.size, 0);
  await publishMedia({ store: testStore(s3), index, download: fx.download, ...quiet });
  s3.ops.length = 0;
  const complete = await publishMedia({ store: testStore(s3), index, download: fx.download, requireComplete: true, ...quiet });
  assert.equal(complete.published, false);
  assert.deepEqual(s3.ops.map((op) => op.op), ['get']);
});

test('a pack whose members are named media/<k> is read too', async (t) => {
  const fx = await mediaFixture(t);
  const members = Object.fromEntries(PACKS['pack-0003.tar'].map((k) => [`media/${k}`, MEDIA[k]]));
  const tar = tarOf(members);
  await writeFile(join(fx.packDir, 'pack-0003.tar'), tar);
  const packs = JSON.parse(await readFile(join(fx.index, 'packs.json'), 'utf8'));
  packs.packs[2] = { name: 'pack-0003.tar', sha256: sha256(tar), bytes: tar.length, files: 1 };
  await writeFile(join(fx.index, 'packs.json'), JSON.stringify(packs));
  const s3 = fakeS3();
  await publishMedia({ store: testStore(s3), index: await loadMediaIndex(fx.index), download: fx.download, ...quiet });
  assert.ok(s3.objects.get(`${B}/egypt/media/models/mask.glb`).bytes.equals(MEDIA['models/mask.glb']));
});

test('the temporary folder of a run is removed, whether the run passes or fails', async (t) => {
  const fx = await mediaFixture(t);
  const work = join(fx.root, 'work');
  await mkdir(work);
  await publishMedia({ store: testStore(fakeS3()), index: await loadMediaIndex(fx.index), download: fx.download, workDir: work, ...quiet });
  assert.deepEqual(await readdir(work), []);
  const failing = fakeS3();
  failing.failWhen = (op) => (op.op === 'put' ? 403 : null);
  await assert.rejects(publishMedia({ store: testStore(failing), index: await loadMediaIndex(fx.index), download: fx.download, workDir: work, ...quiet }));
  assert.deepEqual(await readdir(work), []);
});

test('a pack is downloaded from the release of this repository, with the museum\'s client name', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'egypt-dl-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  assert.equal(packUrl('pack-0001.tar'), 'https://github.com/amado2k5/egypt-museum/releases/download/media-packs/pack-0001.tar');
  const seen = [];
  let failures = 1;
  const fakeFetch = async (url, init) => {
    seen.push({ url, agent: init.headers['user-agent'], redirect: init.redirect });
    if (failures-- > 0) return new Response('busy', { status: 503 });
    return new Response('pack-bytes');
  };
  const download = releaseDownloader({ fetch: fakeFetch, pause: async () => {} });
  await download({ name: 'pack-0001.tar' }, join(dir, 'p.tar'));
  assert.equal(await readFile(join(dir, 'p.tar'), 'utf8'), 'pack-bytes');
  assert.equal(seen.length, 2);
  assert.equal(seen[0].url, 'https://github.com/amado2k5/egypt-museum/releases/download/media-packs/pack-0001.tar');
  assert.equal(seen[0].agent, USER_AGENT);
  assert.equal(USER_AGENT, 'islam.museum research (https://islam.museum)');
  const missing = releaseDownloader({ fetch: async () => new Response('no', { status: 404 }), attempts: 2, pause: async () => {} });
  await assert.rejects(missing({ name: 'pack-0009.tar' }, join(dir, 'q.tar')), /download pack-0009\.tar failed on attempt 2 of 2: HTTP 404/);
});

test('the command line reads derived/media by default and goes to the bucket of the environment', async (t) => {
  const fx = await mediaFixture(t);
  const s3 = fakeS3();
  const makeStore = (target) => testStore(s3, { bucket: target.bucket });
  const result = await main(['--environment', 'production', '--index', fx.index, '--max-writes', '100'], { env: {}, log: () => {}, makeStore, rule: () => undefined, download: fx.download });
  assert.equal(result.published, true);
  assert.ok(s3.objects.has('islam-museum-search/egypt/media/met/1-960.avif'));
  assert.ok(![...s3.objects.keys()].some((key) => key.startsWith('islam-museum-uat/')));
  for (const argv of [[], ['--environment', 'staging'], ['--environment', 'uat', '--delete'], ['--environment', 'uat', '--max-writes', 'x', '--index', fx.index]]) {
    await assert.rejects(main(argv, { env: {}, log: () => {}, makeStore, rule: () => undefined, download: fx.download }), (error) => error.usage === true, argv.join(' '));
  }
});

test('a file that no record may publish is refused, and nothing is written', async (t) => {
  const fx = await mediaFixture(t);
  const s3 = fakeS3();
  const index = await loadMediaIndex(fx.index);
  const rule = (k) => (k === 'met/1-960.avif' ? 'media/met-1 is flagged prophet-depiction and is never shown' : undefined);
  for (const more of [{}, { requireComplete: true }]) await assert.rejects(publishMedia({ store: testStore(s3), index, download: fx.download, ...quiet, rule, ...more }), /1 file\(s\) of the index may not be published: met\/1-960\.avif/);
  await assert.rejects(publishMedia({ store: testStore(s3), index, download: fx.download, ...quiet, rule: undefined }), /the rule on which files may be published is missing/);
  assert.equal(s3.objects.size, 0);
  assert.deepEqual(fx.downloads, []);
});

test('other bytes under a name that is in use are refused', async (t) => {
  const fx = await mediaFixture(t);
  const s3 = fakeS3();
  const index = await loadMediaIndex(fx.index);
  await publishMedia({ store: testStore(s3), index, download: fx.download, ...quiet });
  index.files.set('met/1-960.avif', { ...index.files.get('met/1-960.avif'), h: 'd'.repeat(64) });
  s3.ops.length = 0;
  await assert.rejects(publishMedia({ store: testStore(s3), index, download: fx.download, ...quiet }), /give each changed file a new name \(met\/1-960\.avif\)/);
  assert.deepEqual(s3.ops.map((op) => op.op), ['get']);
});

test('the plan says which files of the bucket belong to pictures that are not shown any more, without their address', async (t) => {
  const fx = await mediaFixture(t);
  const index = await loadMediaIndex(fx.index);
  const one = { h: 'c'.repeat(64), n: 1 };
  const rule = uploadRule([{ id: 'media/later-9', flags: ['prophet-depiction'], x: { base: 'later/nine' }, lic: 'cc0' }], { cc0: { copy: true } });
  const plan = makeMediaPlan({ index, live: { v: 1, files: { 'later/nine-960.avif': one, 'old/gone-960.avif': one } }, rule: (k) => (index.files.has(k) ? undefined : rule(k)) });
  assert.equal(plan.extra, 2);
  assert.deepEqual(plan.withdrawn.map((w) => w.k), ['later/nine-960.avif']);
  const text = formatMediaPlan(plan, { environmentName: 'uat', bucket: B }).join('\n');
  assert.match(text, /media\/later-9 is flagged prophet-depiction/);
  assert.doesNotMatch(text, /later\/nine/);
});

test('the rule: a record that publishes the file, a licence to copy, and nobody who is never shown', () => {
  const file = (base) => ({ base, w: [400], ow: 500, oh: 500, fmt: 'avif' });
  const rule = uploadRule([
    { id: 'media/a', file: file('met/1'), lic: 'cc0' },
    { id: 'media/b', file: file('met/2'), lic: 'nc' },
    { id: 'media/c', file: file('met/3'), lic: 'cc0', flags: ['prophet-depiction'] },
    { id: 'media/d', file: file('met/4'), lic: 'cc0', rel: [['depicts', 'person/x', {}]] },
    { id: 'media/e', file: file('met/5'), lic: 'cc0' },
    { id: 'person/x', flags: ['no-depiction'], img: ['media/e'] },
  ], { cc0: { copy: true }, nc: { copy: false } });
  assert.equal(rule('met/1-400.avif'), undefined);
  assert.equal(rule('share/met/1.jpg'), undefined);
  assert.match(rule('met/1-123.avif'), /publishes no file of this name/);
  assert.match(rule('met/2-400.avif'), /does not allow copying/);
  assert.match(rule('met/3-400.avif'), /never shown/);
  assert.match(rule('met/4-400.avif'), /picture of person\/x/);
  assert.match(rule('met/5-400.avif'), /picture of person\/x/);
  assert.match(rule('met/6-400.avif'), /no media record names it/);
});
