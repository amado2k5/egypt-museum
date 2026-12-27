// The open API and the MCP server in the site Worker (docs/engineering/21-open-api.md).
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { memoryBucket } from '../../tools/dev/bucket.mjs';
import { CLASSES } from '../../tools/ingest/lib/types.ts';
import { forget } from '../../workers/site/src/handler.js';
import worker from '../../workers/site/src/index.js';
import { MAX_BODY, MAX_CONNECTIONS, TOOLS, wrongArguments } from '../../workers/site/src/mcp.js';
import { API_CLASSES, PACKS, fromPack, isShadowed, packOf, pageLinks, recordAsked, resolve } from '../../workers/site/src/route.js';

const ORIGIN = 'https://egypt.islam.museum';
const record = (id, extra = {}) => ({ id, label: id, api: `${ORIGIN}/api/v1/${id}.json`, connections: [], ...extra });
const RECORDS = [record('place/aswan'), record('person/a', { connections: Array.from({ length: 200 }, (_, i) => ({ to: `object/o-${i}` })) }), record('person/ab')];

function site(records = RECORDS) {
  const packs = {};
  for (const r of records) packs[`egypt/site/${packOf(r.id)}`] = `${packs[`egypt/site/${packOf(r.id)}`] ?? '\n'}${r.id}\t${JSON.stringify(r)}\n`;
  return memoryBucket({
    ...packs,
    'egypt/site/index.html': '<!doctype html><title>Home</title>', 'egypt/site/404.html': '<!doctype html><title>Not here</title>',
    'egypt/site/place/aswan/index.html': '<!doctype html><title>Aswan</title>',
    'egypt/site/api/v1/index.json': '{"v":1}', 'egypt/site/.well-known/api-catalog': '{"linkset":[]}', 'egypt/site/llms.txt': '# x', 'egypt/site/data/index.json': '{}',
    'egypt/_meta/redirects.json': '{"v":1,"map":{"/place/syene/":"/place/aswan/","/openapi.json":"/openapi/v1.json"}}',
  });
}
const env = (extra = {}) => ({ SITE_BUCKET: site(), ROBOTS: 'allow', ...extra });
const ask = (e, path, init = {}) => worker.fetch(new Request(`${ORIGIN}${path}`, init), e, { waitUntil() {} });
beforeEach(() => forget());

test('every class of the data has an address in the API, and no other', () => {
  assert.deepEqual([...API_CLASSES].sort(), [...CLASSES].sort());
});

test('the pack of a record follows from its id, and a pack gives exactly the record asked for', () => {
  assert.match(packOf('person/hatshepsut'), /^api\/v1\/packs\/[0-9a-f]{3}\.txt$/);
  // The build of today and the Worker of tomorrow must agree: these two values never change.
  assert.deepEqual([packOf('person/hatshepsut'), packOf('object/rosetta-stone')], ['api/v1/packs/c7d.txt', 'api/v1/packs/a62.txt']);
  const used = new Set(Array.from({ length: 40000 }, (_, i) => packOf(`object/met-${i}`)));
  assert.ok(used.size > PACKS * 0.99, 'the records are spread over all packs');
  const text = '\nperson/a\t{"id":"person/a"}\nperson/ab\t{"id":"person/ab"}\n';
  assert.equal(fromPack(text, 'person/a'), '{"id":"person/a"}');
  assert.equal(fromPack(text, 'person/ab'), '{"id":"person/ab"}');
  assert.equal(fromPack(text, 'person/b'), null);
  assert.equal(fromPack('\n', 'person/a'), null);
});

test('the addresses of the API', () => {
  assert.equal(recordAsked('/api/v1/person/hatshepsut.json'), 'person/hatshepsut');
  for (const path of ['/api/v1/person/index.json', '/api/v1/meta/coverage.json', '/api/v1/packs/0aa.txt', '/api/v1/nothing/x.json', '/api/v1/person/A.json', '/person/x.json']) assert.equal(recordAsked(path), null, path);
  assert.deepEqual(resolve('/api/v1/'), { type: 'redirect', location: '/api/v1/index.json' });
  assert.deepEqual(resolve('/api/v1/person/'), { type: 'redirect', location: '/api/v1/person/index.json' });
  assert.deepEqual(resolve('/v1/graph/mcp'), { type: 'mcp' });
  assert.deepEqual(resolve('/v1/graph/search'), { type: 'graph' });
  assert.equal(resolve('/.well-known/api-catalog').key, 'egypt/site/.well-known/api-catalog');
  // A file that the Worker would never serve must stop the build.
  for (const path of ['api/v1/person/x.json', 'v1/graph/x.json']) assert.equal(isShadowed(path), true, path);
  for (const path of ['api/v1/index.json', 'api/v1/person/index.json', 'api/v1/packs/000.txt', 'api/v1/meta/words.json']) assert.equal(isShadowed(path), false, path);
});

test('one record: JSON for every site, a short answer for a known copy, 404 as JSON, and the way from an old id', async () => {
  const found = await ask(env(), '/api/v1/place/aswan.json');
  assert.equal(found.status, 200);
  assert.equal(found.headers.get('access-control-allow-origin'), '*');
  assert.equal(found.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal((await found.json()).id, 'place/aswan');
  assert.equal((await ask(env(), '/api/v1/place/aswan.json', { headers: { 'if-none-match': found.headers.get('etag') } })).status, 304);
  const head = await ask(env(), '/api/v1/place/aswan.json', { method: 'HEAD' });
  assert.deepEqual([head.status, await head.text()], [200, '']);
  const missing = await ask(env(), '/api/v1/place/nowhere.json');
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error.status, 404);
  const moved = await ask(env(), '/api/v1/place/syene.json');
  assert.deepEqual([moved.status, moved.headers.get('location')], [301, '/api/v1/place/aswan.json']);
  assert.equal((await ask(env(), '/openapi.json')).headers.get('location'), '/openapi/v1.json');
});

test('the open data has the CORS header, a page has none', async () => {
  for (const path of ['/api/v1/index.json', '/.well-known/api-catalog', '/llms.txt', '/data/index.json']) assert.equal((await ask(env(), path)).headers.get('access-control-allow-origin'), '*', path);
  assert.match((await ask(env(), '/.well-known/api-catalog')).headers.get('content-type'), /^application\/linkset\+json/);
  assert.equal((await ask(env(), '/place/aswan/')).headers.get('access-control-allow-origin'), null);
  const before = await ask(env(), '/api/v1/index.json', { method: 'OPTIONS' });
  assert.deepEqual([before.status, before.headers.get('access-control-allow-origin')], [204, '*']);
  assert.equal((await ask(env(), '/v1/graph/search', { method: 'OPTIONS' })).status, 204);
  assert.equal((await ask(env(), '/place/aswan/', { method: 'OPTIONS' })).status, 405);
  assert.equal((await ask(env(), '/api/v1/index.json', { method: 'POST' })).status, 405);
});

test('a page names the API in its Link header, and the page of a record names the record', async () => {
  const page = (await ask(env(), '/place/aswan/')).headers.get('link');
  assert.match(page, /<\/api\/v1\/place\/aswan\.json>; rel="alternate"/);
  for (const part of ['</.well-known/api-catalog>; rel="api-catalog"', '</openapi/v1.json>; rel="service-desc"', '</llms.txt>; rel="describedby"']) assert.ok(page.includes(part), part);
  assert.doesNotMatch((await ask(env(), '/')).headers.get('link'), /alternate/);
  assert.doesNotMatch(pageLinks('/year/1000/'), /alternate/);
  assert.equal((await ask(env(), '/nothing/')).headers.get('link'), null);
});

// ---------- MCP ----------

const rpc = async (e, message, init = {}) => {
  const response = await ask(e, '/v1/graph/mcp', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1', origin: 'https://example.com' }, body: typeof message === 'string' ? message : JSON.stringify(message), ...init });
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
};
const call = (name, args) => ({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name, arguments: args } });

test('MCP: the greeting, the list of tools, and messages that want no answer', async () => {
  const hello = await rpc(env(), { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  assert.equal(hello.status, 200);
  assert.equal(hello.headers.get('access-control-allow-origin'), '*');
  assert.equal(hello.headers.get('cache-control'), 'no-store');
  assert.equal(hello.body.result.protocolVersion, '2025-06-18');
  assert.ok(hello.body.result.capabilities.tools);
  assert.equal((await rpc(env(), { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } })).body.result.protocolVersion, '2025-11-25');
  const { tools } = (await rpc(env(), { jsonrpc: '2.0', id: 'x', method: 'tools/list' })).body.result;
  assert.deepEqual(tools.map((t) => t.name), TOOLS.map((t) => t.name));
  for (const t of tools) {
    assert.equal(t.annotations.readOnlyHint, true, t.name);
    for (const name of t.inputSchema.required) assert.ok(t.inputSchema.properties[name], `${t.name}: ${name}`);
  }
  assert.deepEqual((await rpc(env(), { jsonrpc: '2.0', id: 0, method: 'ping' })).body, { jsonrpc: '2.0', id: 0, result: {} });
  const quiet = await rpc(env(), { jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.deepEqual([quiet.status, quiet.body], [202, null]);
  const two = await rpc(env(), [{ jsonrpc: '2.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/x' }]);
  assert.equal(two.body.length, 1);
});

test('MCP: a record comes from its pack, also when the graph service is not there', async () => {
  const answer = (await rpc(env(), call('get_record', { slug: 'person/a' }))).body.result;
  assert.equal(answer.isError, undefined);
  const r = JSON.parse(answer.content[0].text);
  assert.equal(r.id, 'person/a');
  assert.equal(r.connections.length, MAX_CONNECTIONS);
  assert.match(r.connections_note, /connection_counts/);
  assert.equal((await rpc(env(), call('get_record', { slug: 'person/nobody' }))).body.result.isError, true);
  assert.equal((await rpc(env(), call('find_entity', { query: 'aswan' }))).body.result.isError, true);
});

test('MCP: the other tools ask the graph service, each its own question', async () => {
  const seen = [];
  let status = 200;
  const GRAPH = { async fetch(request) {
    const url = new URL(request.url);
    seen.push({ method: request.method, path: url.pathname + url.search, address: request.headers.get('cf-connecting-ip'), origin: request.headers.get('origin') });
    return Response.json(status === 200 ? { results: [{ id: 'place/aswan' }, { id: 'place/b' }] } : { error: { status, message: 'It rests.' } }, { status });
  } };
  const e = env({ GRAPH });
  const found = JSON.parse((await rpc(e, call('find_entity', { query: 'Aswan & more', limit: 1 }))).body.result.content[0].text);
  assert.equal(found.results.length, 1);
  assert.equal(found.results[0].record, `${ORIGIN}/api/v1/place/aswan.json`);
  await rpc(e, call('get_entity_neighborhood', { slug: 'place/aswan' }));
  await rpc(e, call('find_historical_connection', { from: 'place/aswan', to: 'place/b' }));
  await rpc(e, call('trace_succession', { slug: 'person/a', direction: 'back' }));
  await rpc(e, call('trace_provenance', { slug: 'object/o' }));
  assert.deepEqual(seen.map((s) => s.path), ['/v1/graph/search?q=Aswan+%26+more', '/v1/graph/neighbours?id=place%2Faswan&limit=25', '/v1/graph/path?from=place%2Faswan&to=place%2Fb', '/v1/graph/lineage?id=person%2Fa&dir=back', '/v1/graph/provenance?id=object%2Fo']);
  // The graph service counts questions for each address, so the address goes with the question.
  for (const s of seen) assert.deepEqual([s.method, s.address, s.origin], ['GET', '192.0.2.1', null]);
  status = 503;
  const rests = (await rpc(e, call('find_entity', { query: 'aswan' }))).body.result;
  assert.equal(rests.isError, true);
  assert.match(rests.content[0].text, /It rests\..*get_record/);
});

test('MCP: what is wrong is refused before anything is read', async () => {
  const bucket = site();
  const e = env({ SITE_BUCKET: bucket });
  for (const args of [{}, { slug: 'x' }, { slug: '../secret/x' }, { slug: 5 }, { slug: 'person/a', more: 1 }]) assert.equal((await rpc(e, call('get_record', args))).body.result.isError, true, JSON.stringify(args));
  assert.equal((await rpc(e, call('delete_record', {}))).body.error.code, -32602);
  assert.equal((await rpc(e, { jsonrpc: '2.0', id: 1, method: 'resources/list' })).body.error.code, -32601);
  assert.equal((await rpc(e, { id: 1, method: 'ping' })).body.error.code, -32600);
  assert.deepEqual([(await rpc(e, '{')).status, (await rpc(e, '{')).body.error.code], [400, -32700]);
  assert.equal((await rpc(e, [])).status, 400);
  assert.equal((await rpc(e, Array.from({ length: 11 }, () => ({ jsonrpc: '2.0', id: 1, method: 'ping' })))).status, 400);
  assert.equal((await rpc(e, `"${'x'.repeat(MAX_BODY)}"`)).status, 413);
  const got = await ask(e, '/v1/graph/mcp');
  assert.deepEqual([got.status, got.headers.get('allow')], [405, 'POST, OPTIONS']);
  assert.equal((await ask(e, '/v1/graph/mcp', { method: 'OPTIONS' })).status, 204);
  assert.deepEqual(bucket.reads, []);
  const find = TOOLS[0].inputSchema;
  assert.equal(wrongArguments(find, { query: 'ab', limit: 20 }), null);
  for (const args of [null, [], { query: 'a' }, { query: 'x'.repeat(81) }, { query: 'ab', limit: 21 }, { query: 'ab', limit: 1.5 }, { query: 'ab', toString: 1 }]) assert.ok(wrongArguments(find, args), JSON.stringify(args));
});

test('a closed environment is closed for the API too', async () => {
  const closed = { SITE_BUCKET: site(), ROBOTS: 'noindex' };
  for (const path of ['/api/v1/place/aswan.json', '/api/v1/index.json', '/v1/graph/mcp']) assert.equal((await ask(closed, path)).headers.get('x-robots-tag'), 'noindex, nofollow', path);
});
