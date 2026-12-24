// The pool, the retries, the S3 client and the store, against an S3 held in memory.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { FinalError, runPool, withRetry } from '../../tools/deploy/lib/pool.mjs';
import { createS3, r2Endpoint } from '../../tools/deploy/lib/s3.mjs';
import { MULTIPART_BYTES, PART_BYTES, classAOf } from '../../tools/deploy/lib/store.mjs';
import { TEST_ENDPOINT, bytesOf, fakeS3, sha256, testStore } from './helpers.js';

const client = (s3, extra = {}) => createS3({ endpoint: TEST_ENDPOINT, bucket: 'islam-museum-uat', accessKeyId: 'test-access-key-id', secretAccessKey: 'test-secret-access-key', fetch: s3.fetch, attempts: 4, backoffMs: 1, pause: async () => {}, ...extra });

test('the pool runs every job, never more than the limit at once', async () => {
  let running = 0;
  let most = 0;
  const done = [];
  await runPool(Array.from({ length: 50 }, (_, i) => i), async (item) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((r) => setTimeout(r, 1));
    done.push(item);
    running -= 1;
  }, { concurrency: 8 });
  assert.equal(done.length, 50);
  assert.equal(most, 8);
  await runPool([], async () => assert.fail('no job'), { concurrency: 8 });
});

test('after a failure the pool starts no new job and throws the first error', async () => {
  const started = [];
  await assert.rejects(runPool(Array.from({ length: 100 }, (_, i) => i), async (item) => {
    started.push(item);
    await new Promise((r) => setTimeout(r, 1));
    if (item === 5) throw new Error('job 5 failed');
  }, { concurrency: 4 }), /job 5 failed/);
  assert.ok(started.length < 20, `${started.length} jobs started`);
});

test('a failure that may pass is tried again with a doubling pause', async () => {
  const waits = [];
  let calls = 0;
  const result = await withRetry('thing', async () => {
    calls += 1;
    if (calls < 4) throw new Error('not yet');
    return 'done';
  }, { attempts: 5, backoffMs: 100, pause: async (ms) => waits.push(ms) });
  assert.equal(result, 'done');
  assert.deepEqual(waits, [100, 200, 400]);
});

test('a final error is not tried again, and the last attempt reports the count', async () => {
  let calls = 0;
  await assert.rejects(withRetry('thing', async () => {
    calls += 1;
    throw new FinalError('no');
  }, { pause: async () => {} }), (error) => error instanceof FinalError && error.message === 'no');
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(withRetry('thing', async () => {
    calls += 1;
    throw new Error('down');
  }, { attempts: 3, pause: async () => {} }), /thing failed on attempt 3 of 3: down/);
  assert.equal(calls, 3);
});

test('the endpoint needs an account id, and an error never repeats the value', () => {
  assert.equal(r2Endpoint('0123456789abcdef0123456789abcdef'), TEST_ENDPOINT);
  for (const value of [undefined, '', 'not-an-id', '0123456789ABCDEF0123456789ABCDEF', '0123456789abcdef0123456789abcdef0']) {
    assert.throws(() => r2Endpoint(value), (error) => /CLOUDFLARE_ACCOUNT_ID/.test(error.message) && (!value || !error.message.includes(value)));
  }
  assert.throws(() => createS3({ endpoint: TEST_ENDPOINT, bucket: 'islam-museum-uat' }), /R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY/);
});

test('write, read and delete one object', async () => {
  const s3 = fakeS3();
  const c = client(s3);
  assert.equal(await c.getObject('egypt/_meta/manifest.json'), null);
  const bytes = Buffer.from('{"v":1}');
  await c.putObject('egypt/_meta/manifest.json', bytes, { contentType: 'application/json; charset=utf-8', sha256: sha256(bytes) });
  const kept = s3.objects.get('islam-museum-uat/egypt/_meta/manifest.json');
  assert.equal(kept.contentType, 'application/json; charset=utf-8');
  // No cache rule is stored with an object: the Worker decides the headers.
  assert.equal(kept.cacheControl, null);
  assert.equal(Buffer.from(await c.getObject('egypt/_meta/manifest.json')).toString(), '{"v":1}');
  await c.deleteObject('egypt/_meta/manifest.json');
  assert.equal(await c.getObject('egypt/_meta/manifest.json'), null);
  // Deleting what is already gone is not an error.
  await c.deleteObject('egypt/_meta/manifest.json');
  assert.deepEqual(s3.ops.map((op) => op.op), ['get', 'put', 'get', 'delete', 'get', 'delete']);
});

test('a missing bucket or a refused request is an error, never "the object is not there"', async () => {
  const s3 = fakeS3({ buckets: [] });
  await assert.rejects(client(s3).getObject('egypt/_meta/manifest.json'), /read egypt\/_meta\/manifest\.json: HTTP 404 NoSuchBucket/);
  const denied = fakeS3();
  denied.failWhen = () => 403;
  await assert.rejects(client(denied).getObject('egypt/_meta/manifest.json'), /HTTP 403 AccessDenied/);
  // A refusal is final: it is not tried again.
  assert.equal(denied.ops.length, 1);
});

test('a server error and a dropped connection are tried again', async () => {
  for (const kind of [503, 500, 429, 'network']) {
    const s3 = fakeS3();
    let failures = 2;
    s3.failWhen = (op) => (op.op === 'put' && failures-- > 0 ? kind : null);
    await client(s3).putObject('egypt/site/index.html', Buffer.from('home'), { contentType: 'text/html; charset=utf-8' });
    assert.equal(s3.ops.filter((op) => op.op === 'put').length, 3, String(kind));
    assert.ok(s3.objects.has('islam-museum-uat/egypt/site/index.html'));
  }
  const down = fakeS3();
  down.failWhen = () => 503;
  await assert.rejects(client(down).putObject('egypt/site/index.html', Buffer.from('home'), { contentType: 'text/html' }), /write egypt\/site\/index\.html failed on attempt 4 of 4: HTTP 503/);
});

test('an error message holds neither the endpoint nor a credential', async () => {
  const s3 = fakeS3();
  s3.failWhen = () => 'network';
  await assert.rejects(client(s3).getObject('egypt/_meta/manifest.json'), (error) => {
    assert.doesNotMatch(error.message, /0123456789abcdef|r2\.cloudflarestorage|test-access-key-id|test-secret-access-key/);
    assert.match(error.message, /read egypt\/_meta\/manifest\.json failed on attempt 4 of 4: the request did not complete \(ECONNRESET\)/);
    return true;
  });
});

test('a call that gets no answer in time is given up and tried again', async () => {
  let calls = 0;
  const slow = (request, { signal }) => new Promise((_, fail) => {
    calls += 1;
    signal.addEventListener('abort', () => fail(signal.reason));
  });
  const c = createS3({ endpoint: TEST_ENDPOINT, bucket: 'islam-museum-uat', accessKeyId: 'test-access-key-id', secretAccessKey: 'test-secret-access-key', fetch: slow, attempts: 2, backoffMs: 1, pause: async () => {}, timeoutMs: 20 });
  await assert.rejects(c.getObject('egypt/_meta/manifest.json'), /failed on attempt 2 of 2: no answer within 0 s/);
  assert.equal(calls, 2);
});

test('the store reads and writes JSON and counts the Class A operations', async () => {
  const s3 = fakeS3();
  const store = testStore(s3);
  assert.equal(await store.readJson('egypt/_meta/manifest.json'), null);
  await store.writeJson('egypt/_meta/manifest.json', { v: 1, files: {} });
  assert.deepEqual(await store.readJson('egypt/_meta/manifest.json'), { v: 1, files: {} });
  await store.remove('egypt/_meta/manifest.json');
  assert.equal(store.classA, 1);
  assert.equal(s3.classA, 1);
  s3.objects.set('islam-museum-uat/egypt/_meta/manifest.json', { bytes: Buffer.from('<html>'), etag: '"x"' });
  await assert.rejects(store.readJson('egypt/_meta/manifest.json'), /is not JSON/);
});

test('a file is checked against its size and its SHA-256 before it is sent', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'egypt-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'a.html');
  await writeFile(file, 'hello');
  const s3 = fakeS3();
  const store = testStore(s3);
  await assert.rejects(store.uploadFile('egypt/site/a.html', { file, size: 5, sha256: sha256('other') }, { contentType: 'text/html; charset=utf-8' }), /do not have the SHA-256/);
  await assert.rejects(store.uploadFile('egypt/site/a.html', { file, size: 4, sha256: sha256('hello') }, { contentType: 'text/html; charset=utf-8' }), /has 5 bytes, not the 4/);
  assert.deepEqual(s3.ops, []);
  await store.uploadFile('egypt/site/a.html', { file, size: 5, sha256: sha256('hello') }, { contentType: 'text/html; charset=utf-8' });
  assert.equal(s3.objects.get('islam-museum-uat/egypt/site/a.html').bytes.toString(), 'hello');
  assert.equal(s3.objects.get('islam-museum-uat/egypt/site/a.html').contentType, 'text/html; charset=utf-8');
});

test('a part of a file (a member of a pack) is uploaded from its offset', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'egypt-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'pack.tar');
  await writeFile(file, Buffer.concat([Buffer.alloc(512, 1), Buffer.from('member-bytes'), Buffer.alloc(500, 2)]));
  const s3 = fakeS3();
  const store = testStore(s3);
  await store.uploadFile('egypt/media/a.avif', { file, offset: 512, size: 12, sha256: sha256('member-bytes') }, { contentType: 'image/avif' });
  assert.equal(s3.objects.get('islam-museum-uat/egypt/media/a.avif').bytes.toString(), 'member-bytes');
});

test('a large file goes up in parts, and costs parts + 2 Class A operations', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'egypt-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bytes = bytesOf(2500, 9);
  const file = join(dir, 'egypt.pmtiles');
  await writeFile(file, Buffer.concat([Buffer.alloc(100), bytes]));
  const s3 = fakeS3();
  const store = testStore(s3, { multipartBytes: 1000, partBytes: 1000 });
  await store.uploadFile('egypt/tiles/egypt.pmtiles', { file, offset: 100, size: 2500, sha256: sha256(bytes) }, { contentType: 'application/vnd.pmtiles' });
  assert.deepEqual(s3.ops.map((op) => op.op), ['create', 'part', 'part', 'part', 'complete']);
  const kept = s3.objects.get('islam-museum-uat/egypt/tiles/egypt.pmtiles');
  assert.ok(kept.bytes.equals(bytes));
  assert.equal(kept.contentType, 'application/vnd.pmtiles');
  assert.equal(store.classA, 5);
  assert.equal(s3.classA, 5);
  assert.equal(classAOf(2500, { multipartBytes: 1000, partBytes: 1000 }), 5);
  assert.equal(s3.uploads.size, 0);
});

test('a multipart upload that fails is given up, so no part is kept', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'egypt-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bytes = bytesOf(2500, 9);
  const file = join(dir, 'egypt.pmtiles');
  await writeFile(file, bytes);
  const s3 = fakeS3();
  let parts = 0;
  s3.failWhen = (op) => (op.op === 'part' && ++parts >= 2 ? 403 : null);
  const store = testStore(s3, { multipartBytes: 1000, partBytes: 1000 });
  await assert.rejects(store.uploadFile('egypt/tiles/egypt.pmtiles', { file, size: 2500, sha256: sha256(bytes) }, { contentType: 'application/vnd.pmtiles' }), /write part 2 of egypt\/tiles\/egypt\.pmtiles: HTTP 403/);
  assert.equal(s3.ops.at(-1).op, 'abort');
  assert.equal(s3.uploads.size, 0);
  assert.equal(s3.objects.size, 0);
  // A large file with the wrong bytes is refused before the upload starts.
  const clean = fakeS3();
  await assert.rejects(testStore(clean, { multipartBytes: 1000, partBytes: 1000 }).uploadFile('egypt/tiles/egypt.pmtiles', { file, size: 2500, sha256: sha256('other') }, { contentType: 'application/vnd.pmtiles' }), /do not have the SHA-256/);
  assert.deepEqual(clean.ops, []);
});

test('the cost of an upload in Class A operations', () => {
  assert.equal(classAOf(0), 1);
  assert.equal(classAOf(MULTIPART_BYTES), 1);
  assert.equal(classAOf(MULTIPART_BYTES + 1), Math.ceil((MULTIPART_BYTES + 1) / PART_BYTES) + 2);
  assert.equal(classAOf(10 * PART_BYTES), 12);
});
