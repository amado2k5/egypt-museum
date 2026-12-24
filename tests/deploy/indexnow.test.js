// The IndexNow tool: batches, the request body, and the promise that the key is never printed.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BATCH, ENDPOINT, MAX_ATTEMPTS, addressesOf, batchesOf, main, requestBody, submit } from '../../tools/deploy/indexnow.mjs';

const KEY = 'abcdef0123456789abcdef0123456789';
const ORIGIN = 'https://egypt.islam.museum';

/** A stand-in for fetch: it records every request and answers with the statuses given, then 200. */
function fakeFetch(statuses = []) {
  const requests = [];
  const send = async (url, init) => {
    requests.push({ url, method: init.method, type: init.headers['content-type'], body: JSON.parse(init.body) });
    const status = statuses.shift() ?? 200;
    if (status === 'network') throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
    return new Response(status >= 400 ? `refused for key ${KEY}` : '', { status });
  };
  return { send, requests };
}

test('page addresses become full addresses of the production host', () => {
  assert.deepEqual(addressesOf('/\n/place/aswan/\n\n/place/luxor/\n/place/aswan/\n'), [`${ORIGIN}/`, `${ORIGIN}/place/aswan/`, `${ORIGIN}/place/luxor/`]);
  // What is not a safe path of this host is left out: it can never name another host.
  assert.deepEqual(addressesOf('https://evil.example/\n//evil.example/\n/a b/\nplace/aswan/\n/ok/\n'), [`${ORIGIN}/ok/`]);
  assert.deepEqual(addressesOf(''), []);
});

test('at most 10,000 addresses go in one request', () => {
  assert.equal(BATCH, 10000);
  const list = Array.from({ length: 25000 }, (_, i) => `${ORIGIN}/p${i}/`);
  const batches = batchesOf(list);
  assert.deepEqual(batches.map((b) => b.length), [10000, 10000, 5000]);
  assert.deepEqual(batches.flat(), list);
  assert.deepEqual(batchesOf([]), []);
  assert.deepEqual(batchesOf(list.slice(0, 10000)).map((b) => b.length), [10000]);
  assert.deepEqual(batchesOf(list.slice(0, 10001)).map((b) => b.length), [10000, 1]);
});

test('the request body names the host, the key, the key file and the addresses', () => {
  assert.deepEqual(requestBody({ key: KEY, urlList: [`${ORIGIN}/`, `${ORIGIN}/place/aswan/`] }), {
    host: 'egypt.islam.museum',
    key: KEY,
    keyLocation: `${ORIGIN}/${KEY}.txt`,
    urlList: [`${ORIGIN}/`, `${ORIGIN}/place/aswan/`],
  });
});

test('every batch is one POST of JSON to IndexNow', async () => {
  const { send, requests } = fakeFetch([200, 202, 200]);
  const addresses = Array.from({ length: 20001 }, (_, i) => `${ORIGIN}/p${i}/`);
  const result = await submit({ key: KEY, addresses, fetch: send, pause: async () => {} });
  assert.deepEqual(result, { sent: 20001, failed: 0, batches: [{ size: 10000, status: 200, ok: true }, { size: 10000, status: 202, ok: true }, { size: 1, status: 200, ok: true }] });
  assert.equal(requests.length, 3);
  for (const request of requests) {
    assert.equal(request.url, ENDPOINT);
    assert.equal(request.url, 'https://api.indexnow.org/indexnow');
    assert.equal(request.method, 'POST');
    assert.equal(request.type, 'application/json; charset=utf-8');
    assert.equal(request.body.host, 'egypt.islam.museum');
    assert.equal(request.body.key, KEY);
    assert.equal(request.body.keyLocation, `${ORIGIN}/${KEY}.txt`);
    assert.ok(request.body.urlList.length <= 10000);
  }
  assert.deepEqual(requests.map((r) => r.body.urlList).flat(), addresses);
});

test('an answer that may pass is asked again; an answer that will not is not', async () => {
  const waits = [];
  const first = fakeFetch([403, 429, 503, 'network', 200]);
  const result = await submit({ key: KEY, addresses: [`${ORIGIN}/`], fetch: first.send, pause: async (ms) => waits.push(ms) });
  assert.equal(result.sent, 1);
  assert.equal(first.requests.length, 5);
  assert.equal(waits.length, 4);
  const bad = fakeFetch([422]);
  const refused = await submit({ key: KEY, addresses: [`${ORIGIN}/`], fetch: bad.send, pause: async () => {} });
  assert.deepEqual(refused, { sent: 0, failed: 1, batches: [{ size: 1, status: 422, ok: false }] });
  assert.equal(bad.requests.length, 1);
  const down = fakeFetch(Array(20).fill(503));
  const never = await submit({ key: KEY, addresses: [`${ORIGIN}/`], fetch: down.send, pause: async () => {} });
  assert.equal(never.failed, 1);
  assert.equal(down.requests.length, MAX_ATTEMPTS);
});

test('one failed batch does not stop the batches after it', async () => {
  const { send, requests } = fakeFetch([400, 200]);
  const addresses = Array.from({ length: 10001 }, (_, i) => `${ORIGIN}/p${i}/`);
  const result = await submit({ key: KEY, addresses, fetch: send, pause: async () => {} });
  assert.equal(result.failed, 10000);
  assert.equal(result.sent, 1);
  assert.equal(requests.length, 2);
});

test('only the production host is ever announced, and only with a key', async () => {
  const { send, requests } = fakeFetch();
  await assert.rejects(submit({ key: KEY, addresses: ['https://uat-egypt.islam.museum/'], origin: 'https://uat-egypt.islam.museum', fetch: send }), /IndexNow is for https:\/\/egypt\.islam\.museum only/);
  for (const key of [undefined, '', 'short', 'has space in the key', 'a/b/c/d/e/f/g/h']) {
    await assert.rejects(submit({ key, addresses: [`${ORIGIN}/`], fetch: send }), (error) => /INDEXNOW_KEY is not set, or is not an IndexNow key/.test(error.message) && (!key || !error.message.includes(key)));
  }
  assert.equal(requests.length, 0);
});

test('the key is never printed, whatever IndexNow answers', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'egypt-indexnow-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const paths = join(dir, 'changed.txt');
  await writeFile(paths, '/\n/place/aswan/\n');
  for (const statuses of [[200], [202], [422], [403, 403, 403, 403, 403, 403], ['network', 'network', 'network', 'network', 'network', 'network'], [500, 200]]) {
    const lines = [];
    const { send } = fakeFetch([...statuses]);
    const code = await main(['--paths', paths], { env: { INDEXNOW_KEY: KEY }, log: (line) => lines.push(line), fetch: send, pause: async () => {} });
    // A failure of IndexNow never fails the deploy.
    assert.equal(code, 0, String(statuses));
    const text = lines.join('\n');
    assert.ok(text.length > 0);
    assert.doesNotMatch(text, new RegExp(KEY), `the key is in the output for ${statuses}`);
    if (statuses.at(-1) === 200 || statuses.at(-1) === 202) assert.match(text, /IndexNow received 2 addresses/);
    else assert.match(text, /::warning::IndexNow received 0 of 2 addresses/);
  }
});

test('the command reports and passes when there is nothing to send or no key', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'egypt-indexnow-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { send, requests } = fakeFetch();
  const run = async (argv, env = { INDEXNOW_KEY: KEY }) => {
    const lines = [];
    const code = await main(argv, { env, log: (line) => lines.push(line), fetch: send, pause: async () => {} });
    return { code, text: lines.join('\n') };
  };
  await writeFile(join(dir, 'empty.txt'), '');
  assert.deepEqual(await run(['--paths', join(dir, 'empty.txt')]), { code: 0, text: 'IndexNow: no page address changed, so nothing is announced.' });
  assert.match((await run(['--paths', join(dir, 'none.txt')])).text, /::warning::IndexNow: .*none\.txt is not there/);
  await writeFile(join(dir, 'two.txt'), '/\n/place/aswan/\n');
  const noKey = await run(['--paths', join(dir, 'two.txt')], {});
  assert.equal(noKey.code, 0);
  assert.match(noKey.text, /::warning::IndexNow: INDEXNOW_KEY is not set/);
  const dry = await run(['--paths', join(dir, 'two.txt'), '--dry-run']);
  assert.match(dry.text, /dry run\): 2 addresses of https:\/\/egypt\.islam\.museum would be sent in 1 request/);
  assert.equal(requests.length, 0);
  await assert.rejects(main([], { env: {}, log: () => {} }), (error) => error.usage === true);
  await assert.rejects(main(['--paths', join(dir, 'two.txt'), '--origin', 'https://example.org'], { env: {}, log: () => {} }), (error) => error.usage === true);
});
