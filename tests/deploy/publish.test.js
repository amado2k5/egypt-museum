// The publisher: the difference, the guards, the order, the resume after a failure, and the egypt/ guard, against
// an S3 held in memory.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { writeManifest } from '../../tools/deploy/manifest.mjs';
import { CHECKPOINT_WRITES, DELETE_SHARE, IN_DOUBT, MANIFEST_KEY, ORDER, PROGRESS_KEY, deployId, deployKey, formatPlan, groupOf, keyOf, loadBuild, main, makePlan, pageAddress, publish, refusals, stepOf, usableProgress } from '../../tools/deploy/publish.mjs';
import { fakeS3, jsonOf, makeFixture, sha256, siteFiles, testStore, writeTree } from './helpers.js';

const B = 'islam-museum-uat';
const entry = (text) => ({ h: sha256(text), n: Buffer.byteLength(text) });
const filesOf = (object) => Object.fromEntries(Object.entries(object).map(([path, text]) => [path, entry(text)]));
const quiet = { log: () => {}, pause: async () => {}, sameKeySpacingMs: 0 };
const puts = (s3) => s3.ops.filter((op) => op.op === 'put').map((op) => op.key);
// Every file of the fixture but _meta/build.json: 14 files of the site and the redirect table.
const FILES = Object.keys(siteFiles()).length - 1;

async function fixture(t, options) {
  const fx = await makeFixture(options);
  t.after(fx.remove);
  return fx;
}

// ---------------------------------------------------------------------------------------------------------------
// Pure rules

test('the key of a file of the build', () => {
  assert.equal(keyOf('index.html'), 'egypt/site/index.html');
  assert.equal(keyOf('place/aswan/index.html'), 'egypt/site/place/aswan/index.html');
  assert.equal(keyOf('assets/fonts/a.woff2'), 'egypt/site/assets/fonts/a.woff2');
  assert.equal(keyOf('_meta/redirects.json'), 'egypt/_meta/redirects.json');
});

test('a path that would leave egypt/site/ has no key', () => {
  for (const path of ['../school/index.html', '../../x', 'a/../../x', '/etc/passwd', 'a//b', '', 'a b.html', '.env', 'a/', '_meta/manifest.json', '_meta/build.json', '_meta/deploys/x.json', 'media/x.avif', 'tiles/x.pmtiles', 'api/graph/x.json']) {
    assert.throws(() => keyOf(path), /refusing/, JSON.stringify(path));
  }
});

test('the upload group of a file', () => {
  assert.equal(groupOf('assets/site.css'), 'assets');
  assert.equal(groupOf('assets/fonts/a.woff2'), 'assets');
  assert.equal(groupOf('data/search/a.json'), 'data');
  assert.equal(groupOf('pagefind/pagefind.js'), 'data');
  assert.equal(groupOf('index.html'), 'pages');
  assert.equal(groupOf('404.html'), 'pages');
  assert.equal(groupOf('sitemap.xml'), 'feeds');
  assert.equal(groupOf('sitemaps/pages-1.xml'), 'feeds');
  assert.equal(groupOf('robots.txt'), 'feeds');
  assert.equal(groupOf('_meta/redirects.json'), 'meta');
  assert.deepEqual(ORDER, ['assets', 'data', 'pages', 'feeds', 'meta']);
});

test('the address of a page', () => {
  assert.equal(pageAddress('index.html'), '/');
  assert.equal(pageAddress('place/aswan/index.html'), '/place/aswan/');
  assert.equal(pageAddress('404.html'), null);
  assert.equal(pageAddress('assets/site.css'), null);
  assert.equal(pageAddress('data/index.json'), null);
});

test('a deploy id is the time and the commit', () => {
  assert.equal(deployId('2026-12-24T10:15:00Z', '04944d0aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), '20261224T101500Z-04944d0');
  assert.equal(deployId('2026-12-24T10:15:00.123Z', null), '20261224T101500Z-local');
});

test('the first deploy writes every file', () => {
  const build = { files: filesOf({ 'index.html': 'home', 'a/index.html': 'a', 'assets/site.css': 'css' }) };
  const plan = makePlan({ build });
  assert.equal(plan.first, true);
  assert.equal(plan.writes.length, 3);
  assert.equal(plan.deletes.length, 0);
  assert.equal(plan.build.pages, 2);
  assert.deepEqual(plan.changedPages, ['/', '/a/']);
  // The marks before the first upload, three files, the manifest and the deploy record.
  assert.equal(plan.marksFirst, true);
  assert.equal(plan.classA, 6);
  assert.match(formatPlan(plan, { environmentName: 'uat', bucket: B }).join('\n'), /FIRST DEPLOY, and every file is uploaded/);
});

test('only what differs is written, and what left the build is deleted', () => {
  const live = { v: 1, deploy: 'd1', files: filesOf({ 'index.html': 'home', 'a/index.html': 'a', 'b/index.html': 'b', 'assets/site.css': 'css', 'data/x.json': '1' }) };
  const build = { files: filesOf({ 'index.html': 'home', 'a/index.html': 'a CHANGED', 'c/index.html': 'c', 'assets/site.css': 'css', 'data/x.json': '2' }) };
  const plan = makePlan({ build, live });
  assert.equal(plan.first, false);
  assert.deepEqual(plan.writes.map((w) => w.path), ['data/x.json', 'a/index.html', 'c/index.html']);
  assert.deepEqual(plan.deletes, [{ path: 'b/index.html' }]);
  assert.deepEqual(plan.changedPages, ['/a/', '/b/', '/c/']);
  assert.deepEqual(plan.byGroup.pages, { files: 2, bytes: 10 });
  assert.equal(plan.liveFiles, 5);
  // The marks before the first upload, three files, the manifest and the deploy record. Deletes are free.
  assert.equal(plan.classA, 6);
});

test('a build that changed nothing writes only the deploy record', () => {
  const files = filesOf({ 'index.html': 'home', 'assets/site.css': 'css' });
  const plan = makePlan({ build: { files }, live: { v: 1, deploy: 'd1', files } });
  assert.equal(plan.writes.length, 0);
  assert.equal(plan.deletes.length, 0);
  assert.equal(plan.writesManifest, false);
  assert.equal(plan.marksFirst, false);
  assert.equal(plan.classA, 1);
  assert.deepEqual(plan.changedPages, []);
});

test('a file that only moved is written at its new place and deleted at its old one', () => {
  const live = { v: 1, deploy: 'd1', files: filesOf({ 'a/index.html': 'same' }) };
  const moved = makePlan({ build: { files: filesOf({ 'b/index.html': 'same' }) }, live });
  assert.deepEqual(moved.writes.map((w) => w.path), ['b/index.html']);
  assert.deepEqual(moved.deletes, [{ path: 'a/index.html' }]);
});

test('uploads go in the order assets, data, pages, feeds, redirect table; sitemaps before their index', () => {
  const build = { files: filesOf({
    'robots.txt': 'r', 'sitemap.xml': 's', 'sitemaps/pages-2.xml': '2', 'sitemaps/pages-1.xml': '1', 'llms.txt': 'l', 'index.html': 'home', 'z/index.html': 'z',
    '404.html': 'no', 'data/b.json': 'b', 'data/a.json': 'a', 'assets/site.js': 'js', 'assets/site.css': 'css', 'assets/fonts/a.woff2': 'f', '_meta/redirects.json': '{}',
  }) };
  assert.deepEqual(makePlan({ build }).writes.map((w) => w.path), [
    'assets/fonts/a.woff2', 'assets/site.css', 'assets/site.js', 'data/a.json', 'data/b.json', '404.html', 'index.html', 'z/index.html',
    'sitemaps/pages-1.xml', 'sitemaps/pages-2.xml', 'llms.txt', 'robots.txt', 'sitemap.xml', '_meta/redirects.json',
  ]);
});

test('the plan counts the parts of a large file and the progress saves', () => {
  const files = {};
  for (let i = 0; i < 25; i++) files[`p${i}/index.html`] = entry(`page ${i}`);
  files['data/big.bin'] = { h: sha256('big'), n: 100 * 1024 * 1024 };
  const plan = makePlan({ build: { files }, checkpointWrites: 10 });
  // The marks before the first upload, 25 small files, one file of 100 MiB in 4 parts (4 + 2), 2 progress saves on
  // the way, the manifest, the deploy record.
  assert.equal(plan.classA, 1 + 25 + 6 + 2 + 1 + 1);
  assert.equal(CHECKPOINT_WRITES, 10000);
});

test('a plan refuses a manifest entry that points outside egypt/site/', () => {
  for (const path of ['../school/index.html', '_meta/manifest.json', 'media/x.avif', 'a b.html']) {
    assert.throws(() => makePlan({ build: { files: { 'index.html': entry('x'), [path]: entry('y') } } }), /refusing/, path);
  }
  // A live manifest that names such a key would make a delete outside the folder: refused too.
  assert.throws(() => makePlan({ build: { files: { 'index.html': entry('x') } }, live: { v: 1, deploy: 'd', files: { '../school/index.html': entry('y'), 'index.html': entry('x') } } }), /refusing/);
});

test('the guard on writes', () => {
  const files = {};
  for (let i = 0; i < 50; i++) files[`p${i}/index.html`] = entry(`page ${i}`);
  const plan = makePlan({ build: { files } });
  assert.equal(plan.classA, 53);
  assert.deepEqual(refusals(plan, { maxWrites: 53 }), []);
  const refused = refusals(plan, { maxWrites: 52 });
  assert.equal(refused.length, 1);
  assert.match(refused[0], /needs 53 Class A operations, more than max_writes \(52\)/);
});

test('the guard on pages', () => {
  const empty = makePlan({ build: { files: filesOf({ 'assets/site.css': 'css', '404.html': 'no' }) } });
  assert.match(refusals(empty, { maxWrites: 1e9 })[0], /0 page\(s\), fewer than min_pages \(1\)/);
  const small = makePlan({ build: { files: filesOf({ 'index.html': 'home', 'a/index.html': 'a' }) } });
  assert.deepEqual(refusals(small, { maxWrites: 1e9, minPages: 2 }), []);
  assert.match(refusals(small, { maxWrites: 1e9, minPages: 3 })[0], /2 page\(s\), fewer than min_pages \(3\)/);
  // min_pages of 0 still refuses a build with no page at all.
  assert.equal(refusals(empty, { maxWrites: 1e9, minPages: 0 }).length, 1);
});

test('the guard on deletes: more than 2 % of the live files needs allow_deletes', () => {
  const liveFiles = {};
  for (let i = 0; i < 100; i++) liveFiles[`p${i}/index.html`] = entry(`page ${i}`);
  const live = { v: 1, deploy: 'd1', files: liveFiles };
  const without = (n) => ({ files: Object.fromEntries(Object.entries(liveFiles).slice(n)) });
  assert.equal(DELETE_SHARE, 0.02);
  const two = makePlan({ build: without(2), live });
  assert.equal(two.deletes.length, 2);
  assert.deepEqual(refusals(two, { maxWrites: 1e9 }), []);
  const three = makePlan({ build: without(3), live });
  assert.match(refusals(three, { maxWrites: 1e9 })[0], /deletes 3 of the 100 live files, more than 2 %/);
  assert.deepEqual(refusals(three, { maxWrites: 1e9, allowDeletes: true }), []);
  // A small site: one delete of ten files is already more than 2 %.
  const ten = { v: 1, deploy: 'd1', files: Object.fromEntries(Object.entries(liveFiles).slice(0, 10)) };
  const one = makePlan({ build: { files: Object.fromEntries(Object.entries(liveFiles).slice(1, 10)) }, live: ten });
  assert.equal(refusals(one, { maxWrites: 1e9 }).length, 1);
});

test('a progress manifest is used only when it belongs to the live manifest', () => {
  const files = filesOf({ 'index.html': 'home' });
  assert.equal(usableProgress({ v: 1, base: null, files }, null), true);
  assert.equal(usableProgress({ v: 1, base: 'd1', files }, { deploy: 'd1' }), true);
  assert.equal(usableProgress({ v: 1, base: 'd1', files }, { deploy: 'd2' }), false);
  assert.equal(usableProgress({ v: 1, base: null, files }, { deploy: 'd2' }), false);
  assert.equal(usableProgress({ v: 1, base: 'd1', files }, null), false);
  assert.equal(usableProgress(null, null), false);
  assert.equal(usableProgress({ v: 2, base: null, files }, null), false);
});

test('a resumed plan does not send again what the unfinished run recorded', () => {
  const live = { v: 1, deploy: 'd1', files: filesOf({ 'index.html': 'old home', 'a/index.html': 'old a', 'gone/index.html': 'gone' }) };
  const build = { files: filesOf({ 'index.html': 'new home', 'a/index.html': 'new a', 'b/index.html': 'b' }) };
  const progress = { v: 1, partial: true, deploy: 'd2', base: 'd1', files: { ...live.files, 'index.html': entry('new home') } };
  const plan = makePlan({ build, live, progress });
  assert.equal(plan.resumed, true);
  assert.deepEqual(plan.writes.map((w) => w.path), ['a/index.html', 'b/index.html']);
  assert.deepEqual(plan.deletes, [{ path: 'gone/index.html' }]);
  assert.equal(plan.writesManifest, true);
  // Search engines are told of everything that differs from the last complete deploy.
  assert.deepEqual(plan.changedPages, ['/', '/a/', '/b/', '/gone/']);
  assert.match(formatPlan(plan, { environmentName: 'uat', bucket: B }).join('\n'), /resume: +an unfinished run \(deploy d2\)/);
});

test('a path in doubt is written again when the build has it, and deleted when the build does not', () => {
  const live = { v: 1, deploy: 'd1', files: filesOf({ 'index.html': 'home', 'a/index.html': 'a', 'b/index.html': 'b' }) };
  // The run of d2 was about to change /, to delete /a/ and to add /new/ and /other/. It was killed.
  const progress = { v: 1, partial: true, deploy: 'd2', base: 'd1', files: { ...live.files, 'index.html': IN_DOUBT, 'a/index.html': IN_DOUBT, 'new/index.html': IN_DOUBT, 'other/index.html': IN_DOUBT } };
  const plan = makePlan({ build: { files: live.files }, live, progress });
  assert.deepEqual(plan.writes.map((w) => w.path), ['a/index.html', 'index.html']);
  assert.deepEqual(plan.deletes.map((d) => d.path), ['new/index.html', 'other/index.html']);
  // Every path to settle has its mark already, so the marks are not saved again: two files, the manifest, the record.
  assert.equal(plan.marksFirst, false);
  assert.equal(plan.classA, 4);
  assert.deepEqual(plan.progress, { deploy: 'd2', commit: null, files: 1, inDoubt: 4 });
  // The limit on deletes is measured against the files that a complete deploy had, not against the paths in doubt.
  assert.equal(plan.liveFiles, 3);
  assert.equal(plan.leftovers, 2);
  assert.match(refusals(plan, { maxWrites: 1e9 })[0], /deletes 2 of the 3 live files/);
  assert.match(formatPlan(plan, { environmentName: 'uat', bucket: B }).join('\n'), /4 are in doubt and are settled by this run[^]*2 of them were never part of a complete deploy/);
  // Another build changes a file that is not in doubt: that needs a new mark before the first upload.
  const next = makePlan({ build: { files: { ...live.files, 'b/index.html': entry('b CHANGED') } }, live, progress });
  assert.equal(next.marksFirst, true);
  assert.equal(next.classA, 1 + 3 + 2);
});

// ---------------------------------------------------------------------------------------------------------------
// Whole runs against the S3 held in memory

test('each step of the upload ends before the next begins, however slow a file is', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  // The files that must be in the bucket first are the slow ones: the assets, the pages and the sitemaps. In one
  // pool, the files of a later step would arrive before them.
  const arrive = s3.fetch;
  const finished = [];
  s3.fetch = async (request, init) => {
    const key = decodeURIComponent(new URL(request.url).pathname.split('/').slice(2).join('/'));
    const slow = request.method === 'PUT' && /^egypt\/site\/(assets\/|sitemaps\/|.*index\.html$)/.test(key);
    if (slow) await new Promise((done) => setTimeout(done, 25));
    const response = await arrive(request, init);
    if (request.method === 'PUT') finished.push(key);
    return response;
  };
  const result = await publish({ store: testStore(s3), dir: fx.dist, environmentName: 'uat', ...quiet });
  assert.equal(result.published, true);
  const stepOfKey = (key) => {
    const path = key === 'egypt/_meta/redirects.json' ? '_meta/redirects.json' : key.slice('egypt/site/'.length);
    return stepOf({ path, group: groupOf(path) });
  };
  // First the marks of what is about to change; then the files.
  assert.equal(finished.shift(), PROGRESS_KEY);
  const steps = finished.slice(0, FILES).map(stepOfKey);
  assert.deepEqual(steps, [...steps].sort((a, b) => a - b), finished.join('\n'));
  // Six steps in this build: assets, data, pages, sitemaps, the files at the top, the redirect table.
  assert.deepEqual([...new Set(steps)], [0, 2, 4, 6, 7, 8]);
  assert.deepEqual(finished.slice(FILES), [MANIFEST_KEY, deployKey(result.id)]);
});

test('the first deploy uploads everything, in order, and writes the manifest last', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  const lines = [];
  const result = await publish({ store: testStore(s3), dir: fx.dist, environmentName: 'uat', commit: '04944d0aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', time: '2026-12-24T10:15:00Z', run: '77', ...quiet, log: (line) => lines.push(line) });
  assert.equal(result.published, true);
  assert.equal(result.id, '20261224T101500Z-04944d0');
  assert.match(lines.join('\n'), /FIRST DEPLOY/);
  // Every file of the build is in the bucket with its bytes, and nothing else is.
  const files = siteFiles();
  delete files['_meta/build.json'];
  for (const [path, content] of Object.entries(files)) {
    const kept = s3.objects.get(`${B}/${keyOf(path)}`);
    assert.ok(kept, path);
    assert.ok(kept.bytes.equals(Buffer.from(content)), path);
    assert.equal(kept.cacheControl, null, 'no cache rule is stored with an object');
  }
  assert.deepEqual([...s3.objects.keys()].sort(), [...Object.keys(files).map((path) => `${B}/${keyOf(path)}`), `${B}/${MANIFEST_KEY}`, `${B}/${deployKey(result.id)}`].sort());
  // The notes of the build are not published.
  assert.ok(!s3.objects.has(`${B}/egypt/site/_meta/build.json`) && !s3.objects.has(`${B}/egypt/_meta/build.json`));
  // The order: assets, data, pages, feeds, redirect table; then the manifest; then the deploy record.
  const written = puts(s3);
  assert.equal(written.shift(), PROGRESS_KEY, 'the marks of what is about to change are saved before the first upload');
  const group = (key) => (key === 'egypt/_meta/redirects.json' ? 'meta' : groupOf(key.slice('egypt/site/'.length)));
  const fileGroups = written.slice(0, FILES).map(group);
  assert.deepEqual(fileGroups, [...fileGroups].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)));
  assert.deepEqual(written.slice(FILES), [MANIFEST_KEY, deployKey(result.id)]);
  // Among the feeds, the sitemaps are in the bucket before the index that names them.
  assert.ok(written.indexOf('egypt/site/sitemaps/pages-1.xml') < written.indexOf('egypt/site/sitemap.xml'));
  assert.ok(written.indexOf('egypt/site/sitemaps/pages-1.xml') < written.indexOf('egypt/site/robots.txt'));
  assert.match(lines.join('\n'), /uploading feeds: 1 files\nuploading feeds \(the files at the top, after the sitemaps\): 3 files/);
  // The manifest in the bucket is the build's, with the deploy that made it.
  const manifest = jsonOf(s3, MANIFEST_KEY);
  assert.equal(manifest.deploy, result.id);
  assert.equal(manifest.commit, '04944d0aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert.deepEqual(Object.keys(manifest.files).sort(), Object.keys(files).sort());
  assert.deepEqual(manifest.files['index.html'], fx.manifest.files['index.html']);
  // The deploy record.
  const record = jsonOf(s3, deployKey(result.id));
  assert.equal(record.commit, '04944d0aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert.equal(record.time, '2026-12-24T10:15:00Z');
  assert.equal(record.run, '77');
  assert.equal(record.environment, 'uat');
  assert.equal(record.first, true);
  assert.equal(record.previous, null);
  assert.equal(record.written.files, FILES);
  assert.equal(record.build.pages, 5);
  assert.equal(record.deleted, 0);
  // The count of Class A operations is the one the plan gave, and the one that was made.
  assert.equal(result.plan.classA, FILES + 3);
  assert.equal(s3.classA, result.plan.classA);
  assert.equal(record.classA, s3.classA);
  // Nothing was listed, nothing outside egypt/ was touched, and the only delete is that of the marks, at the end.
  for (const op of s3.ops) assert.ok((['get', 'put'].includes(op.op) || (op.op === 'delete' && op.key === PROGRESS_KEY)) && op.key.startsWith('egypt/') && op.bucket === B, JSON.stringify(op));
});

test('each kind of file is stored with its content type', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  await publish({ store: testStore(s3), dir: fx.dist, ...quiet });
  const type = (key) => s3.objects.get(`${B}/${key}`).contentType;
  assert.equal(type('egypt/site/index.html'), 'text/html; charset=utf-8');
  assert.equal(type('egypt/site/404.html'), 'text/html; charset=utf-8');
  assert.equal(type('egypt/site/assets/site.css'), 'text/css; charset=utf-8');
  assert.equal(type('egypt/site/assets/site.js'), 'text/javascript; charset=utf-8');
  assert.equal(type('egypt/site/assets/fonts/test-regular.woff2'), 'font/woff2');
  assert.equal(type('egypt/site/data/search/as.json'), 'application/json; charset=utf-8');
  assert.equal(type('egypt/site/robots.txt'), 'text/plain; charset=utf-8');
  assert.equal(type('egypt/site/sitemap.xml'), 'application/xml; charset=utf-8');
  assert.equal(type('egypt/_meta/redirects.json'), 'application/json; charset=utf-8');
  assert.equal(type(MANIFEST_KEY), 'application/json; charset=utf-8');
});

test('a second deploy of the same build writes only the deploy record', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  await publish({ store: testStore(s3), dir: fx.dist, time: '2026-12-24T10:00:00Z', ...quiet });
  s3.ops.length = 0;
  const again = await publish({ store: testStore(s3), dir: fx.dist, time: '2026-12-24T11:00:00Z', ...quiet });
  assert.equal(again.plan.writes.length, 0);
  assert.deepEqual(s3.ops.map((op) => `${op.op} ${op.key}`).sort(), [`get ${MANIFEST_KEY}`, `get ${PROGRESS_KEY}`, `put ${deployKey(again.id)}`].sort());
  // The live manifest still names the deploy that last changed the site.
  assert.equal(jsonOf(s3, MANIFEST_KEY).deploy, '20261224T100000Z-local');
});

test('a later deploy uploads only what changed and deletes what left the build', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  const first = await publish({ store: testStore(s3), dir: fx.dist, time: '2026-12-24T10:00:00Z', ...quiet });
  // The next build: one page changed, one page new, one page gone, the stylesheet changed.
  await writeFile(join(fx.dist, 'place/aswan/index.html'), '<!doctype html><html><head><title>Aswan</title></head><body>new text</body></html>');
  await writeTree(fx.dist, { 'place/edfu/index.html': '<!doctype html><html><head><title>Edfu</title></head><body></body></html>', 'assets/site.css': 'body { margin: 1px; }\n' });
  await unlink(join(fx.dist, 'story/the-river/index.html'));
  await writeManifest(fx.dist);
  s3.ops.length = 0;
  const lines = [];
  const second = await publish({ store: testStore(s3), dir: fx.dist, time: '2026-12-24T12:00:00Z', allowDeletes: true, concurrency: 1, ...quiet, log: (line) => lines.push(line) });
  assert.deepEqual(puts(s3), [PROGRESS_KEY, 'egypt/site/assets/site.css', 'egypt/site/place/aswan/index.html', 'egypt/site/place/edfu/index.html', MANIFEST_KEY, deployKey(second.id)]);
  assert.deepEqual(s3.ops.filter((op) => op.op === 'delete').map((op) => op.key), ['egypt/site/story/the-river/index.html', PROGRESS_KEY]);
  assert.ok(!s3.objects.has(`${B}/egypt/site/story/the-river/index.html`));
  assert.match(s3.objects.get(`${B}/egypt/site/place/aswan/index.html`).bytes.toString(), /new text/);
  assert.deepEqual(second.plan.changedPages, ['/place/aswan/', '/place/edfu/', '/story/the-river/']);
  const record = jsonOf(s3, deployKey(second.id));
  assert.deepEqual(record.previous, { deploy: first.id, commit: null });
  assert.equal(record.first, false);
  assert.equal(record.deleted, 1);
  assert.equal(record.written.files, 3);
  assert.doesNotMatch(lines.join('\n'), /FIRST DEPLOY/);
  // The record of the deploy before is kept: it is how a roll-back finds its commit.
  assert.ok(s3.objects.has(`${B}/${deployKey(first.id)}`));
});

test('a plan-only run writes nothing, and says whether a real run would be refused', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  const lines = [];
  const result = await publish({ store: testStore(s3), dir: fx.dist, planOnly: true, maxWrites: 3, ...quiet, log: (line) => lines.push(line) });
  assert.equal(result.published, false);
  assert.equal(result.refused.length, 1);
  assert.deepEqual(s3.ops.map((op) => op.op), ['get', 'get']);
  assert.equal(s3.objects.size, 0);
  assert.match(lines.join('\n'), /A real run would be REFUSED: this publish needs \d+ Class A operations, more than max_writes \(3\)/);
  assert.match(lines.join('\n'), /Plan only: nothing was written\./);
  const fine = [];
  await publish({ store: testStore(s3), dir: fx.dist, planOnly: true, ...quiet, log: (line) => fine.push(line) });
  assert.match(fine.join('\n'), /A real run would pass every guard\./);
});

test('a run that breaks a guard stops before the first write', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  await assert.rejects(publish({ store: testStore(s3), dir: fx.dist, maxWrites: 5, ...quiet }), /refused: this publish needs \d+ Class A operations, more than max_writes \(5\)/);
  await assert.rejects(publish({ store: testStore(s3), dir: fx.dist, minPages: 100, ...quiet }), /refused: the build has 5 page\(s\), fewer than min_pages \(100\)/);
  assert.equal(s3.objects.size, 0);
  assert.ok(s3.ops.every((op) => op.op === 'get'));
  // The delete limit: a build that lost a page of a small site.
  await publish({ store: testStore(s3), dir: fx.dist, ...quiet });
  await unlink(join(fx.dist, 'place/luxor/index.html'));
  await writeManifest(fx.dist);
  const before = s3.objects.size;
  await assert.rejects(publish({ store: testStore(s3), dir: fx.dist, ...quiet }), /refused: this publish deletes 1 of the 15 live files, more than 2 %/);
  assert.equal(s3.objects.size, before);
  assert.ok(s3.objects.has(`${B}/egypt/site/place/luxor/index.html`));
  await publish({ store: testStore(s3), dir: fx.dist, allowDeletes: true, ...quiet });
  assert.ok(!s3.objects.has(`${B}/egypt/site/place/luxor/index.html`));
});

test('a build manifest that names a key outside egypt/site/ is refused, and nothing is written', async (t) => {
  for (const path of ['../school/index.html', '../../other-bucket/x.html', '_meta/deploys/x.json', 'media/met/1.avif']) {
    const fx = await fixture(t);
    const manifest = JSON.parse(await readFile(join(fx.dist, '_meta/manifest.json'), 'utf8'));
    manifest.files[path] = manifest.files['index.html'];
    await writeFile(join(fx.dist, '_meta/manifest.json'), JSON.stringify(manifest));
    const s3 = fakeS3();
    await assert.rejects(publish({ store: testStore(s3), dir: fx.dist, ...quiet }), /refusing|not part of the site/, path);
    assert.equal(s3.objects.size, 0, path);
    for (const op of s3.ops) assert.ok(op.key.startsWith('egypt/'), JSON.stringify(op));
  }
});

test('a file that is not the one its manifest describes stops the run', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  // Another size: seen before the first byte leaves.
  await writeFile(join(fx.dist, 'place/aswan/index.html'), 'short');
  await assert.rejects(publish({ store: testStore(s3), dir: fx.dist, ...quiet }), /place\/aswan\/index\.html is 5 bytes .* Build again/);
  assert.equal(s3.objects.size, 0);
  // The same size with other bytes: the upload of that file is refused, and no manifest is written.
  const fx2 = await fixture(t);
  const original = await readFile(join(fx2.dist, 'place/aswan/index.html'), 'utf8');
  await writeFile(join(fx2.dist, 'place/aswan/index.html'), original.replace('Aswan', 'Aswam'));
  const s3b = fakeS3();
  await assert.rejects(publish({ store: testStore(s3b), dir: fx2.dist, ...quiet }), /do not have the SHA-256/);
  assert.ok(!s3b.objects.has(`${B}/${MANIFEST_KEY}`));
  assert.ok(!s3b.objects.has(`${B}/egypt/site/place/aswan/index.html`));
  // A build with no manifest is not a build.
  const empty = await mkdtemp(join(tmpdir(), 'egypt-empty-'));
  t.after(() => rm(empty, { recursive: true, force: true }));
  await assert.rejects(loadBuild(empty), /run the build/);
});

test('an object in the bucket that is not a manifest stops the run', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  s3.objects.set(`${B}/${MANIFEST_KEY}`, { bytes: Buffer.from('{"v":7}'), etag: '"x"' });
  await assert.rejects(publish({ store: testStore(s3), dir: fx.dist, ...quiet }), /is not a manifest of version 1/);
  assert.equal(s3.objects.size, 1);
});

test('a failed run saves its progress, and the next run sends only the rest', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  // The upload of one page is refused. Everything before it in the order is already in the bucket.
  s3.failWhen = (op) => (op.op === 'put' && op.key === 'egypt/site/place/aswan/index.html' ? 403 : null);
  await assert.rejects(
    publish({ store: testStore(s3), dir: fx.dist, concurrency: 1, checkpointWrites: 4, time: '2026-12-24T10:00:00Z', ...quiet }),
    /HTTP 403 AccessDenied\. The run stopped while uploading: 7 of 15 files were written\. Start the workflow again: it resumes/,
  );
  // No manifest: the deploy is not complete. The progress manifest gives a hash to exactly what is in the bucket, and
  // says of every other path of the run that it is in doubt.
  assert.ok(!s3.objects.has(`${B}/${MANIFEST_KEY}`));
  const progress = jsonOf(s3, PROGRESS_KEY);
  assert.equal(progress.partial, true);
  assert.equal(progress.base, null);
  const sent = [...s3.objects.keys()].filter((key) => key.startsWith(`${B}/egypt/site/`)).map((key) => key.slice(`${B}/egypt/site/`.length)).sort();
  assert.deepEqual(Object.keys(progress.files).filter((path) => progress.files[path].h !== null).sort(), sent);
  assert.equal(sent.length, 7);
  assert.equal(Object.keys(progress.files).length, FILES);
  for (const path of sent) assert.equal(progress.files[path].h, fx.manifest.files[path].h, path);

  // The next run.
  s3.failWhen = null;
  s3.ops.length = 0;
  const lines = [];
  const result = await publish({ store: testStore(s3), dir: fx.dist, concurrency: 1, checkpointWrites: 4, time: '2026-12-24T10:30:00Z', ...quiet, log: (line) => lines.push(line) });
  assert.equal(result.plan.resumed, true);
  assert.equal(result.plan.writes.length, 8);
  const again = puts(s3).filter((key) => key.startsWith('egypt/site/'));
  assert.equal(again.length, 7, 'the redirect table is the eighth');
  for (const path of sent) assert.ok(!again.includes(`egypt/site/${path}`), `${path} was sent twice`);
  assert.match(lines.join('\n'), /resume: +an unfinished run/);
  assert.doesNotMatch(lines.join('\n'), /FIRST DEPLOY/);
  // Now the deploy is complete: the manifest is there and the progress manifest is gone.
  assert.equal(Object.keys(jsonOf(s3, MANIFEST_KEY).files).length, 15);
  assert.ok(!s3.objects.has(`${B}/${PROGRESS_KEY}`));
  assert.equal(jsonOf(s3, deployKey(result.id)).resumed, true);
  // Search engines are told of every page: no deploy before this one was complete.
  assert.equal(result.plan.changedPages.length, 5);
});

test('progress is saved after every N writes, never faster than the bucket allows for one key', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  let clock = 0;
  const pauses = [];
  const result = await publish({
    store: testStore(s3), dir: fx.dist, concurrency: 1, checkpointWrites: 4, sameKeySpacingMs: 2000, log: () => {},
    now: () => clock,
    pause: async (ms) => {
      pauses.push(ms);
      clock += ms;
    },
  });
  const saves = s3.ops.filter((op) => op.op === 'put' && op.key === PROGRESS_KEY).length;
  assert.equal(saves, 4, '15 files: the marks before the first, then a save after every 4');
  // The clock did not move between the saves, so every save but the first waited the full spacing.
  assert.deepEqual(pauses, [2000, 2000, 2000]);
  assert.equal(s3.classA, result.plan.classA);
  assert.equal(result.plan.classA, 1 + 15 + 3 + 2);
  // The last thing done to the progress key is its removal.
  assert.equal(s3.ops.filter((op) => op.key === PROGRESS_KEY).at(-1).op, 'delete');
});

test('a run that fails while deleting resumes with the deletes that are left', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  await publish({ store: testStore(s3), dir: fx.dist, time: '2026-12-24T10:00:00Z', ...quiet });
  await unlink(join(fx.dist, 'place/luxor/index.html'));
  await unlink(join(fx.dist, 'story/the-river/index.html'));
  await writeFile(join(fx.dist, 'index.html'), '<!doctype html><html><head><title>Home</title></head><body>new home</body></html>');
  await writeManifest(fx.dist);
  s3.failWhen = (op) => (op.op === 'delete' && op.key === 'egypt/site/story/the-river/index.html' ? 403 : null);
  await assert.rejects(publish({ store: testStore(s3), dir: fx.dist, concurrency: 1, allowDeletes: true, time: '2026-12-24T11:00:00Z', ...quiet }), /The run stopped while deleting/);
  // The live manifest is still the one of the deploy before.
  assert.equal(jsonOf(s3, MANIFEST_KEY).deploy, '20261224T100000Z-local');
  const progress = jsonOf(s3, PROGRESS_KEY);
  assert.equal(progress.base, '20261224T100000Z-local');
  assert.ok(!Object.hasOwn(progress.files, 'place/luxor/index.html'));
  assert.ok(Object.hasOwn(progress.files, 'story/the-river/index.html'));
  s3.failWhen = null;
  s3.ops.length = 0;
  const result = await publish({ store: testStore(s3), dir: fx.dist, concurrency: 1, allowDeletes: true, time: '2026-12-24T11:30:00Z', ...quiet });
  assert.deepEqual(puts(s3), [MANIFEST_KEY, deployKey(result.id)]);
  assert.deepEqual(s3.ops.filter((op) => op.op === 'delete').map((op) => op.key), ['egypt/site/story/the-river/index.html', PROGRESS_KEY]);
  assert.equal(Object.keys(jsonOf(s3, MANIFEST_KEY).files).length, 13);
});

test('a progress manifest of an older run is ignored and removed', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  await publish({ store: testStore(s3), dir: fx.dist, time: '2026-12-24T10:00:00Z', ...quiet });
  s3.objects.set(`${B}/${PROGRESS_KEY}`, { bytes: Buffer.from(JSON.stringify({ v: 1, partial: true, deploy: 'old', base: 'some-older-deploy', files: {} })), etag: '"x"' });
  await writeFile(join(fx.dist, 'index.html'), '<!doctype html><html><head><title>Home</title></head><body>newer</body></html>');
  await writeManifest(fx.dist);
  s3.ops.length = 0;
  const lines = [];
  const result = await publish({ store: testStore(s3), dir: fx.dist, time: '2026-12-24T12:00:00Z', ...quiet, log: (line) => lines.push(line) });
  assert.equal(result.plan.resumed, false);
  assert.equal(result.plan.staleProgress, true);
  assert.deepEqual(puts(s3), [PROGRESS_KEY, 'egypt/site/index.html', MANIFEST_KEY, deployKey(result.id)]);
  assert.ok(!s3.objects.has(`${B}/${PROGRESS_KEY}`));
  assert.match(lines.join('\n'), /progress manifest of an older run/);
});

test('a failure that passes does not stop a run', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  // The first three files fail twice each and pass at the third and last attempt: six failures in all.
  // The failures are counted for each file. A count over all requests would depend on the order in which the
  // uploads of the pool happen to arrive, and one file could then meet three failures and stop the run.
  const attempts = new Map();
  s3.failWhen = (op) => {
    if (op.op !== 'put') return null;
    const n = (attempts.get(op.key) ?? 0) + 1;
    attempts.set(op.key, n);
    const amongFirstThree = [...attempts.keys()].indexOf(op.key) < 3;
    return amongFirstThree && n <= 2 ? 503 : null;
  };
  const result = await publish({ store: testStore(s3), dir: fx.dist, ...quiet });
  assert.equal(result.published, true);
  assert.equal([...attempts.values()].filter((n) => n === 3).length, 3);
  assert.equal(Object.keys(jsonOf(s3, MANIFEST_KEY).files).length, 15);
});

test('uploads run several at once, and the order of the groups still holds', async (t) => {
  const files = siteFiles();
  for (let i = 0; i < 40; i++) {
    files[`place/p${i}/index.html`] = `<!doctype html><html><head><title>${i}</title></head><body></body></html>`;
    files[`data/d${i}.json`] = `{"i":${i}}`;
    files[`assets/a${i}.js`] = `void ${i};`;
  }
  const fx = await fixture(t, { files });
  const s3 = fakeS3();
  await publish({ store: testStore(s3), dir: fx.dist, concurrency: 8, ...quiet });
  const written = puts(s3).filter((key) => key.startsWith('egypt/site/')).map((key) => groupOf(key.slice('egypt/site/'.length)));
  assert.deepEqual(written, [...written].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)));
  assert.equal(written.length, 14 + 120);
});

test('the command line: production goes to the production bucket, and the results are written for the workflow', async (t) => {
  const fx = await fixture(t);
  const out = await mkdtemp(join(tmpdir(), 'egypt-out-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  const s3 = fakeS3();
  const env = { GITHUB_OUTPUT: join(out, 'output'), GITHUB_STEP_SUMMARY: join(out, 'summary') };
  const makeStore = (target) => testStore(s3, { bucket: target.bucket });
  const result = await main(['--environment', 'production', '--dist', fx.dist, '--commit', '04944d0aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '--time', '2026-12-24T10:15:00Z', '--run', '9', '--changed-out', join(out, 'changed.txt')], { env, log: () => {}, makeStore });
  assert.equal(result.published, true);
  assert.ok(s3.objects.has('islam-museum-search/egypt/site/index.html'));
  assert.ok(![...s3.objects.keys()].some((key) => key.startsWith('islam-museum-uat/')));
  assert.deepEqual((await readFile(join(out, 'changed.txt'), 'utf8')).split('\n'), ['/', '/person/hatshepsut/', '/place/aswan/', '/place/luxor/', '/story/the-river/', '']);
  const output = await readFile(join(out, 'output'), 'utf8');
  assert.match(output, /^published=true$/m);
  assert.match(output, /^deploy_id=20261224T101500Z-04944d0$/m);
  assert.match(output, /^first=true$/m);
  assert.match(output, /^changed_pages=5$/m);
  assert.match(await readFile(join(out, 'summary'), 'utf8'), /Publish to R2 \(production\)[\s\S]*FIRST DEPLOY[\s\S]*Published as deploy/);
  // A plan-only run through the command line.
  s3.ops.length = 0;
  const plan = await main(['--environment', 'production', '--dist', fx.dist, '--plan-only', '--max-writes', '0'], { env: {}, log: () => {}, makeStore });
  assert.equal(plan.published, false);
  assert.ok(s3.ops.every((op) => op.op === 'get'));
});

test('--announce-all: the deploy after one that failed its smoke test tells IndexNow of every page', async (t) => {
  const fx = await fixture(t);
  const out = await mkdtemp(join(tmpdir(), 'egypt-out-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  const s3 = fakeS3();
  const makeStore = (target) => testStore(s3, { bucket: target.bucket });
  const run = async (...more) => {
    const result = await main(['--environment', 'production', '--dist', fx.dist, '--changed-out', join(out, 'changed.txt'), ...more], { env: {}, log: () => {}, makeStore });
    return { result, told: (await readFile(join(out, 'changed.txt'), 'utf8')).split('\n').filter(Boolean) };
  };
  await run();
  // The build is live already, so nothing changed and nobody is told.
  assert.deepEqual((await run()).told, []);
  const all = await run('--announce-all');
  assert.deepEqual(all.told, ['/', '/person/hatshepsut/', '/place/aswan/', '/place/luxor/', '/story/the-river/']);
  // It changes who is told, not what is written: the plan counts no changed page and no file.
  assert.equal(all.result.plan.changedPages.length, 0);
  assert.equal(all.result.plan.writes.length, 0);
});

test('the command line refuses a mistake before it reads the bucket', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  const makeStore = (target) => testStore(s3, { bucket: target.bucket });
  for (const argv of [[], ['--dist', fx.dist], ['--environment', 'staging', '--dist', fx.dist], ['--environment', 'uat', '--bucket', 'another'], ['--environment', 'uat', '--max-writes', 'many'], ['--environment', 'uat', '--time', 'yesterday'], ['--environment', 'uat', '--concurrency', '0']]) {
    await assert.rejects(main(argv, { env: {}, log: () => {}, makeStore }), (error) => error.usage === true, argv.join(' '));
  }
  assert.deepEqual(s3.ops, []);
  // Without the credentials there is no client, and the message names the variables, not their values.
  await assert.rejects(main(['--environment', 'uat', '--dist', fx.dist], { env: {}, log: () => {} }), /CLOUDFLARE_ACCOUNT_ID is not set/);
  await assert.rejects(main(['--environment', 'uat', '--dist', fx.dist], { env: { CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef' }, log: () => {} }), /R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY must be set/);
});

// ---------------------------------------------------------------------------------------------------------------
// A run that is killed: the "Cancel workflow" button, the time limit, a lost runner. The process gets no chance to
// save anything. The tests below kill a run at every request that it sends to the bucket, and then deploy again.

/** A `fetch` for the store that lets `n` requests of a kind through, and answers no request after them. */
function killedAfter(s3, n, { landed = false } = {}) {
  let sent = 0;
  let dead = false;
  let report;
  const died = new Promise((done) => { report = done; });
  return {
    died,
    async fetch(request) {
      if (dead) return new Promise(() => {});
      if (request.method !== 'GET' && ++sent > n) {
        dead = true;
        // The last request may have reached the bucket although the runner never saw its answer.
        if (landed) await s3.fetch(request);
        report();
        return new Promise(() => {});
      }
      return s3.fetch(request);
    },
  };
}

/** What a visitor can be given: every object of the site and the redirect table, key -> bytes as text. */
const servedBy = (s3) => Object.fromEntries([...s3.objects].filter(([key]) => key.startsWith(`${B}/egypt/site/`) || key === `${B}/egypt/_meta/redirects.json`)
  .sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, value]) => [key, value.bytes.toString('latin1')]));

/** The same, from the files of a build. */
const builtAs = (files) => Object.fromEntries(Object.entries(files).filter(([path]) => path !== '_meta/build.json')
  .map(([path, content]) => [`${B}/${keyOf(path)}`, Buffer.from(content).toString('latin1')]).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Three builds: GOOD; BAD, which changes, adds and removes pages and other files; and a later one, AFTER. */
function threeBuilds() {
  const good = siteFiles();
  for (let i = 0; i < 6; i++) good[`person/p${i}/index.html`] = `<!doctype html><title>GOOD ${i}</title>`;
  const bad = { ...good };
  for (let i = 0; i < 4; i++) bad[`person/p${i}/index.html`] = `<!doctype html><title>BAD ${i}</title>`;
  delete bad['person/p4/index.html'];
  delete bad['person/p5/index.html'];
  for (let i = 0; i < 3; i++) bad[`person/new${i}/index.html`] = `<!doctype html><title>NEW ${i}</title>`;
  bad['assets/site.css'] = 'body { margin: 9px; }\n';
  bad['assets/new.js'] = 'void 0;\n';
  bad['_meta/redirects.json'] = '{"v":1,"map":{"/person/p4/":"/person/p0/"}}\n';
  const after = { ...bad, 'person/p1/index.html': '<!doctype html><title>AFTER</title>', 'person/later/index.html': '<!doctype html><title>LATER</title>' };
  delete after['person/new1/index.html'];
  return { good, bad, after };
}

test('a run killed at any request: the earlier commit and the later commit both restore every byte', async (t) => {
  const { good, bad, after } = threeBuilds();
  const [G, X, A] = [await fixture(t, { files: good }), await fixture(t, { files: bad }), await fixture(t, { files: after })];
  const run = { ...quiet, allowDeletes: true, concurrency: 3, checkpointWrites: 4 };
  const start = async (first) => {
    const s3 = fakeS3();
    if (first) await publish({ ...run, store: testStore(s3), dir: G.dist, time: '2026-12-24T10:00:00Z', commit: 'aaaaaaa' });
    return s3;
  };
  // How many requests that change the bucket a whole run of BAD sends.
  const whole = await start(true);
  const before = whole.ops.length;
  await publish({ ...run, store: testStore(whole), dir: X.dist, time: '2026-12-24T11:00:00Z', commit: 'bbbbbbb' });
  const requests = whole.ops.slice(before).filter((op) => op.op !== 'get').length;
  assert.deepEqual(servedBy(whole), builtAs(bad));
  assert.ok(requests >= 15, `${requests} requests`);

  let mixed = 0;
  for (const landed of [false, true]) {
    for (let n = 0; n < requests; n++) {
      for (const [name, dir, files] of [['back', G.dist, good], ['again', X.dist, bad], ['forward', A.dist, after]]) {
        const s3 = await start(true);
        const kill = killedAfter(s3, n, { landed });
        publish({ ...run, store: testStore({ fetch: kill.fetch }), dir: X.dist, time: '2026-12-24T11:00:00Z', commit: 'bbbbbbb' }).catch(() => {});
        await kill.died;
        const left = JSON.stringify(servedBy(s3));
        if (left !== JSON.stringify(builtAs(good)) && left !== JSON.stringify(builtAs(bad))) mixed += 1;
        const where = `killed after ${n} requests${landed ? ' (the last one landed)' : ''}, then ${name}`;
        await publish({ ...run, store: testStore(s3), dir, time: '2026-12-24T12:00:00Z', commit: 'ccccccc' });
        assert.deepEqual(servedBy(s3), builtAs(files), where);
        const manifest = jsonOf(s3, MANIFEST_KEY);
        for (const [path, content] of Object.entries(files)) if (path !== '_meta/build.json') assert.equal(manifest.files[path]?.h, sha256(Buffer.from(content)), `${where}: ${path}`);
        assert.ok(!s3.objects.has(`${B}/${PROGRESS_KEY}`), where);
      }
    }
  }
  // The test means something only when most of the kills left a mixture of the two builds.
  assert.ok(mixed > requests, `${mixed} mixtures`);
});

test('two runs killed one after the other, then the first commit again: every byte is back', async (t) => {
  const { good, bad, after } = threeBuilds();
  const [G, X, A] = [await fixture(t, { files: good }), await fixture(t, { files: bad }), await fixture(t, { files: after })];
  const run = { ...quiet, allowDeletes: true, concurrency: 2, checkpointWrites: 3 };
  for (const first of [2, 6, 11]) {
    for (const second of [1, 4, 9]) {
      const s3 = fakeS3();
      await publish({ ...run, store: testStore(s3), dir: G.dist, time: '2026-12-24T10:00:00Z' });
      for (const [dir, n, time] of [[X.dist, first, '2026-12-24T11:00:00Z'], [A.dist, second, '2026-12-24T11:30:00Z']]) {
        const kill = killedAfter(s3, n);
        publish({ ...run, store: testStore({ fetch: kill.fetch }), dir, time }).catch(() => {});
        await kill.died;
      }
      await publish({ ...run, store: testStore(s3), dir: G.dist, time: '2026-12-24T12:00:00Z' });
      assert.deepEqual(servedBy(s3), builtAs(good), `killed after ${first}, then after ${second}`);
    }
  }
});

test('the first deploy of all is killed: the next run, of another commit, leaves nothing of it behind', async (t) => {
  const { good, bad } = threeBuilds();
  const [G, X] = [await fixture(t, { files: good }), await fixture(t, { files: bad })];
  const run = { ...quiet, concurrency: 1 };
  for (const n of [0, 1, 5, 12, 20]) {
    const s3 = fakeS3();
    const kill = killedAfter(s3, n);
    publish({ ...run, store: testStore({ fetch: kill.fetch }), dir: X.dist, time: '2026-12-24T11:00:00Z' }).catch(() => {});
    await kill.died;
    const result = await publish({ ...run, store: testStore(s3), dir: G.dist, time: '2026-12-24T12:00:00Z', allowDeletes: true });
    assert.deepEqual(servedBy(s3), builtAs(good), `killed after ${n}`);
    // Killed before the marks: the bucket is untouched, and this is still the first deploy.
    assert.equal(result.plan.first, n === 0);
  }
});

test('nothing is uploaded when the marks cannot be saved', async (t) => {
  const fx = await fixture(t);
  const s3 = fakeS3();
  s3.failWhen = (op) => (op.op === 'put' && op.key === PROGRESS_KEY ? 403 : null);
  await assert.rejects(publish({ store: testStore(s3), dir: fx.dist, ...quiet }), /HTTP 403 AccessDenied\. The run stopped while uploading: 0 of 15 files were written/);
  assert.equal(s3.objects.size, 0);
});
