// The graph Worker without a Workers runtime: routing, validation, the statements, the answers, the cache, CORS,
// failures and the heartbeat. The database is the stand-in of graph-fake.ts, loaded by the real sync.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { Neo4jClient, splitStatements } from '../tools/graph/neo4j.ts';
import { project, schemaPredicates } from '../tools/graph/project.ts';
import { sync } from '../tools/graph/sync.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';
import { ENDPOINTS, FREE_TIER, NEIGHBOURS_DEFAULT, NEIGHBOURS_MAX, PATH_FETCH, PATH_LIMIT, SEARCH_LIMIT } from '../workers/graph/src/handlers.js';
import worker from '../workers/graph/src/index.js';
import { GraphUnavailable, connect, queryUrl } from '../workers/graph/src/neo4j.js';
import { BadRequest, ID, clamp, oneOf, recordId, searchText } from '../workers/graph/src/params.js';
import { PREFIX, cacheKey, cors, endpointOf } from '../workers/graph/src/route.js';
import { DEFAULT_CACHE_SECONDS, EDGE_SECONDS, REVISION_MS, forgetRevision, handleRequest, heartbeat } from '../workers/graph/src/service.js';
import * as S from '../workers/graph/src/statements.js';
import { FakeCache, FakeNeo4j } from './graph-fake.ts';
import { PREDICATES, QUESTIONS, fixture } from './graph-fixture.ts';

const SCHEMA = splitStatements(readFileSync(join(ROOT, 'tools', 'graph', 'schema.cypher'), 'utf8'));
const HOST = 'graph.example.test';
const SITE = 'https://uat-egypt.islam.museum';
const COMMIT = 'c0ffee0123456789c0ffee0123456789c0ffee01';
const squeeze = (text) => text.replace(/\s+/g, ' ').trim();
const KNOWN = new Set(Object.values(S.STATEMENTS).map(squeeze));

/** Loads records into a stand-in database with the real sync. */
async function load(fake, records, at = '2026-12-24T06:00:00Z') {
  const client = new Neo4jClient({ uri: `neo4j+s://${HOST}`, username: fake.username, password: fake.password, database: fake.database }, { fetch: fake.fetch, sleep: async () => {} });
  const want = project(records, { predicates: PREDICATES });
  await sync(client, want, {
    dryRun: false, allowLargeDelete: true, minNodes: 1, batch: 2000, page: 5000, commit: COMMIT, at: () => at, stamp: 'graph-test-fixture', schema: SCHEMA, log: () => {},
  });
  return want;
}

/** A database with the fixture in it, a Worker environment, a cache, a clock, and `get` to ask the Worker. */
async function world(options = {}) {
  forgetRevision();
  const fake = new FakeNeo4j({ statements: S.STATEMENTS, lists: S, ...(options.secret ?? {}) });
  const want = options.empty ? null : await load(fake, fixture());
  const env = {
    ENVIRONMENT: 'uat', MUSEUM: 'graph-test-fixture', ALLOWED_ORIGINS: 'https://egypt.islam.museum,https://uat-egypt.islam.museum,localhost', CACHE_SECONDS: '300',
    NEO4J_URI: `neo4j+s://${HOST}`, NEO4J_USERNAME: fake.username, NEO4J_PASSWORD: fake.password, NEO4J_DATABASE: fake.database,
  };
  const cache = new FakeCache();
  const clock = { now: 1_800_000_000_000 };
  const deps = { fetch: fake.fetch, cache, now: () => clock.now };
  const start = fake.calls.length;
  const get = (path, init = {}) => handleRequest(new Request(`${SITE}${path}`, init), env, {}, deps);
  const body = async (path, init) => (await get(path, init)).json();
  /** The statements that the Worker sent since the world began, or since the mark. */
  const sent = (from = start) => fake.calls.slice(from);
  return { fake, env, cache, clock, deps, get, body, sent, want, mark: () => fake.calls.length };
}

// ---------- the statements ----------

test('the relationship types of the Worker are the predicates of the schema, in its order', () => {
  assert.deepEqual([...S.REL_TYPES], schemaPredicates().map((p) => p.toUpperCase()));
  for (const list of [S.HUB_TYPES, S.KEPT_TYPES, S.LINEAGE_TYPES, S.PROVENANCE_TYPES, S.UPWARD_TYPES]) {
    for (const type of list) assert.ok(S.REL_TYPES.includes(type), type);
  }
});

test('every statement is a constant text: no function makes Cypher, and a value enters only as a parameter', () => {
  // The module exports texts, lists and numbers. It exports no function, so nothing outside it can build a statement.
  for (const [name, value] of Object.entries(S)) assert.notEqual(typeof value, 'function', name);
  assert.ok(Object.isFrozen(S.STATEMENTS));
  assert.deepEqual(Object.keys(S.STATEMENTS), ['REVISION', 'HEALTH', 'SEARCH', 'RECORDS', 'NEIGHBOURS', 'PATH_DIRECT', 'PATH_HOLDER', 'PATH_ANY', 'LINEAGE_BACK',
    'LINEAGE_FORWARD', 'LINEAGE_EDGES', 'PROVENANCE', 'HEARTBEAT']);
  const parameters = {
    REVISION: [], HEALTH: [], SEARCH: ['limit', 'q', 'word'], RECORDS: ['ids'], NEIGHBOURS: ['id', 'limit'], PATH_DIRECT: ['from', 'limit', 'to'], PATH_HOLDER: ['from', 'limit', 'to'],
    PATH_ANY: ['from', 'limit', 'to'], LINEAGE_BACK: ['id', 'limit'], LINEAGE_FORWARD: ['id', 'limit'], LINEAGE_EDGES: ['ids'], PROVENANCE: ['chain', 'id', 'limit'], HEARTBEAT: ['at'],
  };
  for (const [name, text] of Object.entries(S.STATEMENTS)) {
    assert.equal(typeof text, 'string', name);
    assert.deepEqual([...new Set([...text.matchAll(/\$([A-Za-z_]+)/g)].map((m) => m[1]))].sort(), parameters[name], `the parameters of ${name}`);
    // Every pattern of unknown length has an upper limit.
    for (const m of text.matchAll(/\*[^\]]*\]/g)) assert.match(m[0], /^\*(1)?\.\.\d{1,2}\]$/, `${name}: ${m[0]}`);
    assert.ok(!/\bCALL\b|\bLOAD\b|apoc\.|dbms\.|\bdb\./i.test(text), `${name} calls a procedure`);
  }
});

test('the Worker reads only: the heartbeat is its one write', () => {
  const writes = /\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|DROP|FOREACH)\b/;
  for (const [name, text] of Object.entries(S.STATEMENTS)) {
    if (name === 'HEARTBEAT') continue;
    assert.ok(!writes.test(text), `${name} writes`);
  }
  assert.equal(S.HEARTBEAT, "MERGE (m:Meta {id: 'heartbeat'}) SET m.at = $at RETURN m.at AS at");
  // The path statements differ only in the hub types and in the type that names the holder of an object.
  assert.ok(!/IN_PERIOD|ON_REACH|HELD_BY/.test(S.PATH_DIRECT));
  assert.ok(!/IN_PERIOD|ON_REACH/.test(S.PATH_HOLDER) && /\|HELD_BY\|/.test(S.PATH_HOLDER));
  assert.ok(/\|HELD_BY\|/.test(S.PATH_ANY));
  assert.equal(S.PATH_HOLDER.replace('HELD_BY|', ''), S.PATH_DIRECT);
  assert.ok(/\|IN_PERIOD\|/.test(S.PATH_ANY) && /\|ON_REACH\|/.test(S.PATH_ANY));
  assert.match(S.PATH_ANY, /allShortestPaths\(\(a\)-\[:[A-Z_|]+\*\.\.6\]-\(b\)\)/);
  assert.match(S.LINEAGE_BACK, /-\[:SUCCESSOR_OF\*1\.\.40\]->/);
  assert.match(S.LINEAGE_FORWARD, /<-\[:CHILD_OF\*1\.\.40\]-/);
});

test('every statement that the Worker sends is one of the named statements, whatever the visitor sends', async () => {
  const w = await world();
  const hostile = [
    '/search?q=%27%29%20MATCH%20%28n%29%20DETACH%20DELETE%20n%20%2F%2F',
    '/search?q=sen&cypher=MATCH%20(n)%20DETACH%20DELETE%20n&statement=RETURN%201&query=DROP%20DATABASE%20neo4j',
    '/neighbours?id=person/sened&limit=1%20UNION%20MATCH%20(n)%20RETURN%20n',
    '/lineage?id=person/sened&dir=both&type=SAME_AS*1..99',
    '/provenance?id=object/stela-of-sened&id=person/meret',
  ];
  const writes = w.fake.writes;
  for (const path of [...QUESTIONS, ...hostile, '/health', '/']) {
    for (const prefix of ['', PREFIX]) await w.get(prefix + path);
  }
  await heartbeat(w.env, w.deps);
  const sent = w.sent();
  assert.ok(sent.length > 30);
  // What a parameter may hold: a whole number, a record id, a folded search text, or the time of the heartbeat.
  const shapes = [ID, /^ ?[\p{L}\p{N}]+( [\p{L}\p{N}]+)*$/u, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/];
  for (const call of sent) {
    assert.ok(KNOWN.has(call.statement), `not a named statement: ${call.statement.slice(0, 80)}`);
    for (const value of Object.values(call.parameters).flat()) {
      assert.ok(Number.isInteger(value) || (typeof value === 'string' && shapes.some((shape) => shape.test(value))), JSON.stringify(value));
    }
    assert.equal(typeof call.maxExecutionTime, 'number', 'every statement has a time limit on the server');
  }
  // The text of a search reaches the database folded: letters, digits and single spaces only.
  const searches = sent.filter((c) => c.statement === squeeze(S.SEARCH));
  assert.ok(searches.length > 0);
  for (const c of searches) assert.match(c.parameters.q, /^[\p{L}\p{N}]+( [\p{L}\p{N}]+)*$/u);
  assert.equal(w.fake.writes, writes + 1, 'the heartbeat is the one write');
  assert.equal(w.fake.nodes.size, 22);
  assert.equal(w.fake.rels.length, 34);
});

test('the entry module of the Worker exports its handlers and nothing else', async () => {
  // The Workers runtime reads every export of the entry module as a handler. A number or a text among them stops
  // the Worker from starting ("Incorrect type for map entry"), so they live in service.js.
  const entry = await import('../workers/graph/src/index.js');
  assert.deepEqual(Object.keys(entry), ['default']);
  assert.deepEqual(Object.keys(entry.default).sort(), ['fetch', 'scheduled']);
  assert.equal(typeof entry.default.fetch, 'function');
  assert.equal(typeof entry.default.scheduled, 'function');
});

// ---------- routing ----------

test('a path names an endpoint with the prefix and without it', () => {
  assert.equal(PREFIX, '/api/graph');
  for (const [path, name] of [['/api/graph/search', 'search'], ['/search', 'search'], ['/api/graph/search/', 'search'], ['/api/graph', ''], ['/api/graph/', ''], ['/', ''],
    ['/health', 'health'], ['/api/graph/lineage', 'lineage']]) assert.equal(endpointOf(path), name, path);
  for (const path of ['/api/graph/search/extra', '/api/graphs', '/api/graph/Search', '/search.json', '/api/graph/../x', '/api/graph/a-b', '/api/v2/search']) {
    assert.equal(endpointOf(path), null, path);
  }
});

test('the same question gets the same answer under /api/graph and at the root', async () => {
  const w = await world();
  for (const path of ['/search?q=sen', '/neighbours?id=person/sened', '/provenance?id=object/stela-of-sened', '/health']) {
    const a = await w.get(PREFIX + path);
    const b = await w.get(path);
    assert.equal(a.status, 200, path);
    assert.deepEqual(await a.json(), await b.json(), path);
    assert.equal(a.headers.get('content-type'), 'application/json; charset=utf-8');
  }
});

test('the front door lists the endpoints with one example each, and asks the database nothing', async () => {
  const w = await world();
  const res = await w.get('/api/graph/');
  const index = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(index.endpoints), ['health', 'search', 'neighbours', 'path', 'lineage', 'provenance']);
  assert.equal(index.endpoints.search, `${SITE}/api/graph/search?q=hatshepsut`);
  assert.equal(index.environment, 'uat');
  assert.equal(w.sent().length, 0);
  // Each example is a question that its own endpoint accepts.
  for (const [name, endpoint] of Object.entries(ENDPOINTS)) {
    const url = new URL(`${SITE}/${endpoint.example}`);
    assert.equal(url.pathname, `/${name}`);
    assert.doesNotThrow(() => endpoint.parse(Object.fromEntries(url.searchParams)), name);
  }
});

test('an unknown path is a 404 and another method is a 405, both without a database call', async () => {
  const w = await world();
  for (const path of ['/api/graph/cypher', '/api/graph/query', '/api/graph/search/extra', '/admin', '/api/graph/statements']) {
    const res = await w.get(path);
    assert.equal(res.status, 404, path);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match((await res.json()).error.message, /no such endpoint/);
  }
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const res = await w.get('/api/graph/search?q=sen', { method, ...(method === 'DELETE' ? {} : { body: '{"statement":"MATCH (n) DETACH DELETE n"}' }) });
    assert.equal(res.status, 405, method);
    assert.equal(res.headers.get('allow'), 'GET, HEAD, OPTIONS');
  }
  assert.equal(w.sent().length, 0);
});

test('HEAD answers as GET does, without a body', async () => {
  const w = await world();
  const get = await w.get('/search?q=sen');
  const head = await w.get('/search?q=sen', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal(head.headers.get('cache-control'), get.headers.get('cache-control'));
});

// ---------- validation ----------

test('an id has one form; a number is moved into its range; a word comes from a closed list', () => {
  for (const good of ['person/hatshepsut', 'place/x', 'object/emc-je-12345', `topic/${'a'.repeat(96)}`]) assert.equal(recordId(good, 'id'), good);
  for (const bad of ['', undefined, null, 42, 'person', 'person/', '/x', 'Person/x', 'person/X', 'person/a b', 'person/a/b', 'person/a_b', "person/a'--", 'person/a\n', ' person/a',
    `topic/${'a'.repeat(97)}`, 'person/ä', 'person/%61', 'person/a}) DETACH DELETE (n', ['person/a']]) {
    assert.throws(() => recordId(bad, 'id'), BadRequest, JSON.stringify(bad));
  }
  assert.equal(String(ID), String(/^[a-z]+\/[a-z0-9-]{1,96}$/));
  assert.deepEqual(['5', '0', '-3', '1000', '', undefined, 'ten', '1e3', '2.5', '99999999999', ' 7 ', '0x10'].map((v) => clamp(v, 1, 100, 25)), [5, 1, 1, 100, 25, 25, 25, 25, 25, 25, 7, 25]);
  assert.equal(oneOf(undefined, 'dir', ['back', 'forward'], 'back'), 'back');
  assert.equal(oneOf('forward', 'dir', ['back', 'forward'], 'back'), 'forward');
  for (const bad of ['Back', 'up', 'back ', 'constructor', 7]) assert.throws(() => oneOf(bad, 'dir', ['back', 'forward'], 'back'), BadRequest);
  assert.equal(searchText('  Ḥor-AḤA  ', 'q'), 'hor aha');
  assert.equal(searchText("O'Connor & sons", 'q'), 'oconnor sons');
  assert.equal(searchText('x'.repeat(200), 'q').length, 80);
  for (const bad of ['', 'a', ' * ', '%', "'", 'x'.repeat(201), undefined, ['ab']]) assert.throws(() => searchText(bad, 'q'), BadRequest, JSON.stringify(bad));
});

test('a bad question is a 400 that names the parameter, and it never reaches the database', async () => {
  const w = await world();
  const bad = [
    ['/search', 'q'], ['/search?q=a', 'q'], ['/search?q=%25', 'q'], [`/search?q=${'x'.repeat(201)}`, 'q'],
    ['/neighbours', 'id'], ['/neighbours?id=hatshepsut', 'id'], ['/neighbours?id=person/Hatshepsut', 'id'], ['/neighbours?id=person/a%27%20OR%201=1', 'id'],
    ['/path?from=person/sened', 'to'], ['/path?to=person/sened', 'from'], ['/path?from=person/sened&to=person/sened', 'to'], ['/path?from=person/sened&to=x', 'to'],
    ['/lineage?id=person/sened&dir=sideways', 'dir'], ['/lineage?dir=back', 'id'],
    ['/provenance', 'id'], ['/provenance?id=object/', 'id'],
  ];
  for (const [path, param] of bad) {
    const res = await w.get(PREFIX + path);
    const { error } = await res.json();
    assert.equal(res.status, 400, path);
    assert.equal(error.param, param, path);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }
  assert.equal(w.sent().length, 0, 'no statement was sent, not even the one that reads the revision');
  assert.equal(w.cache.store.size, 0);
});

test('a number outside its range is moved to the nearest end of the range', async () => {
  const w = await world();
  const limits = [];
  for (const limit of ['0', '-5', '7', '100', '101', '99999', 'many', '']) limits.push((await w.body(`/neighbours?id=person/sened&limit=${limit}`)).query.limit);
  assert.deepEqual(limits, [1, 1, 7, NEIGHBOURS_MAX, NEIGHBOURS_MAX, NEIGHBOURS_MAX, NEIGHBOURS_DEFAULT, NEIGHBOURS_DEFAULT]);
  assert.deepEqual([NEIGHBOURS_DEFAULT, NEIGHBOURS_MAX, SEARCH_LIMIT, PATH_LIMIT, S.PATH_STEPS, S.LINEAGE_STEPS], [25, 100, 20, 3, 6, 40]);
  const sent = w.sent().filter((c) => c.statement === squeeze(S.NEIGHBOURS));
  assert.ok(sent.every((c) => Number.isInteger(c.parameters.limit) && c.parameters.limit >= 1 && c.parameters.limit <= 100));
});

// ---------- the answers ----------

test('search matches the start of a label or of a word of it, without case and without diacritics', async () => {
  const w = await world();
  const ids = async (q) => (await w.body(`/search?q=${encodeURIComponent(q)}`)).results.map((r) => r.id);
  // The label that starts with the text comes first; then the shorter label.
  assert.deepEqual(await ids('sen'), ['person/sened', 'monument/tomb-of-sened', 'object/stela-of-sened']);
  assert.deepEqual(await ids('SENED'), ['person/sened', 'monument/tomb-of-sened', 'object/stela-of-sened']);
  assert.deepEqual(await ids('Ḥor'), ['person/hor-aha']);
  assert.deepEqual(await ids('hor aha'), ['person/hor-aha']);
  assert.deepEqual(await ids('aziz'), ['person/al-aziz-scribe']);
  assert.deepEqual(await ids('KOM al-Ahmar'), ['place/kom-al-ahmar-east', 'place/kom-al-ahmar-west']);
  // The middle of a word does not match.
  assert.deepEqual(await ids('ened'), []);
  // The more important record comes first among equal matches.
  assert.deepEqual(await ids('the'), ['period/first-age', 'period/third-age', 'period/second-age', 'reach/upper-river', 'person/hor-aha', 'person/al-aziz-scribe',
    'topic/keeper-of-the-seal']);
  const answer = await w.body('/search?q=sen');
  assert.deepEqual(answer.results[0], { id: 'person/sened', cls: 'person', kind: 'person', label: 'Sened', imp: 2, start: -1870, end: -1820 });
  assert.deepEqual(answer.query, { q: 'sen' });
  assert.deepEqual(answer.graph, { rev: w.want.rev, commit: COMMIT, at: '2026-12-24T06:00:00Z' });
  assert.equal(answer.licence, 'https://egypt.islam.museum/about/licences/');
  assert.equal(w.sent().find((c) => c.statement === squeeze(S.SEARCH)).parameters.limit, 20);
});

test('neighbours groups the edges of a record by predicate and direction', async () => {
  const w = await world();
  const a = await w.body('/neighbours?id=person/sened&limit=1');
  assert.deepEqual(a.groups.map((g) => [g.dir, g.predicate, g.total, g.items.length]), [
    ['out', 'child_of', 2, 1], ['out', 'in_period', 1, 1], ['out', 'ruler_of', 1, 1], ['out', 'successor_of', 1, 1],
    ['in', 'child_of', 1, 1], ['in', 'commissioned_by', 1, 1], ['in', 'depicts', 1, 1], ['in', 'successor_of', 1, 1],
  ]);
  assert.deepEqual(a.counts, { groups: 8, edges: 9 });
  // The qualifiers of the edge travel with the record at its other end.
  assert.deepEqual(a.groups[2].items[0], { id: 'state/house-of-reeds', cls: 'state', kind: 'dynasty', label: 'House of Reeds', imp: 2, from: -1850, to: -1820 });
  assert.equal(a.groups[0].items[0].role, 'father');
  // Two terms of one office are two edges to one record.
  const office = await w.body('/neighbours?id=topic/keeper-of-the-seal');
  assert.deepEqual(office.groups.map((g) => [g.dir, g.predicate, g.total]), [['in', 'held_office', 2]]);
  assert.deepEqual(office.groups[0].items.map((i) => [i.id, i.from, i.to]).sort(), [['person/teti-ankh', -1821, -1820], ['person/teti-ankh', -1825, -1822]]);
  // A record with no edge is an answer with no group; a record that does not exist is a 404.
  const lonely = await load(w.fake, [...fixture(), { id: 'topic/alone', kind: 'term', label: 'Alone', src: [], prov: { by: 't', v: 1 } }]);
  assert.ok(lonely.nodes.some((n) => n.id === 'topic/alone'));
  assert.deepEqual((await w.body('/neighbours?id=topic/alone')).groups, []);
  const missing = await w.get('/neighbours?id=person/nobody');
  assert.equal(missing.status, 404);
  assert.match((await missing.json()).error.message, /no record "person\/nobody"/);
});

test('path prefers the edges that tie two records together, and says when it went through a chapter', async () => {
  const w = await world();
  const direct = await w.body('/path?from=person/meret&to=holder/reed-museum');
  assert.deepEqual([direct.found, direct.via, direct.length, direct.paths.length], [true, 'direct', 3, 1]);
  assert.deepEqual(direct.paths[0].nodes.map((n) => n.id), ['person/meret', 'person/sened', 'object/stela-of-sened', 'holder/reed-museum']);
  // Each step names the edge as git writes it (a to b) and says whether the path walks it forward.
  assert.deepEqual(direct.paths[0].steps, [
    { predicate: 'child_of', a: 'person/sened', b: 'person/meret', forward: false, role: 'mother' },
    { predicate: 'depicts', a: 'object/stela-of-sened', b: 'person/sened', forward: false },
    { predicate: 'held_by', a: 'object/stela-of-sened', b: 'holder/reed-museum', forward: true, from: 1905 },
  ]);
  // Two records that share only a chapter.
  const shared = await w.body('/path?from=person/al-aziz-scribe&to=object/loose-bead');
  assert.deepEqual([shared.found, shared.via, shared.length], [true, 'shared', 2]);
  assert.deepEqual(shared.paths[0].nodes.map((n) => n.id), ['person/al-aziz-scribe', 'period/third-age', 'object/loose-bead']);
  // Four shortest ways exist between these two; three are returned.
  const many = await w.body('/path?from=person/teti-ankh&to=person/hor-aha');
  assert.deepEqual([many.via, many.length, many.paths.length], ['direct', 2, 3]);
  assert.deepEqual(many.limits, { steps: 6, paths: 3 });
  assert.equal(new Set(many.paths.map((p) => p.steps.map((s) => s.predicate).join(' '))).size, 3, 'three ways that differ');
  assert.equal(w.sent().find((c) => c.statement === squeeze(S.PATH_DIRECT)).parameters.limit, PATH_FETCH);
  assert.ok(PATH_FETCH > PATH_LIMIT);
  // More than six steps apart: no path, and the answer says so.
  const far = await w.body('/path?from=reach/upper-river&to=person/al-aziz-scribe');
  assert.deepEqual([far.found, far.paths.length, 'via' in far], [false, 0, false]);
  assert.equal(far.from.id, 'reach/upper-river');
  assert.equal((await w.get('/path?from=person/meret&to=person/nobody')).status, 404);
});

test('a museum that keeps two objects does not tie them together, but a question about the museum finds its objects', async () => {
  const w = await world();
  // The loose bead goes to the same museum as the stela. Nothing else ties the two objects together.
  await load(w.fake, fixture().map((r) => (r.id === 'object/loose-bead' ? { ...r, rel: [...r.rel, ['held_by', 'holder/reed-museum']] } : r)));
  const mark = w.mark();
  const kept = await w.body('/path?from=object/stela-of-sened&to=object/loose-bead');
  // The way through the museum is found only by the second search, and the answer says that it is the weak kind.
  assert.deepEqual([kept.found, kept.via, kept.length], [true, 'shared', 2]);
  assert.deepEqual(kept.paths[0].nodes.map((n) => n.id), ['object/stela-of-sened', 'holder/reed-museum', 'object/loose-bead']);
  assert.deepEqual(w.sent(mark).map((c) => c.statement).filter((t) => /allShortestPaths/.test(t)), [squeeze(S.PATH_DIRECT), squeeze(S.PATH_ANY)]);
  // The museum itself is one end of the question: the edge to it is a tie like any other.
  const mark2 = w.mark();
  const own = await w.body('/path?from=object/loose-bead&to=holder/reed-museum');
  assert.deepEqual([own.found, own.via, own.length], [true, 'direct', 1]);
  assert.deepEqual(own.paths[0].steps.map((s) => s.predicate), ['held_by']);
  assert.deepEqual(w.sent(mark2).map((c) => c.statement).filter((t) => /allShortestPaths/.test(t)), [squeeze(S.PATH_HOLDER)]);
});

test('two edges that say the same thing between the same records are one path', async () => {
  const w = await world();
  // Each of the two names the other as spouse: two relationships, one connection.
  await load(w.fake, fixture().map((r) => (r.id === 'person/hor-aha' ? { ...r, rel: [...r.rel, ['spouse_of', 'person/meret']] } : r)));
  assert.equal(w.fake.rels.filter((r) => r.type === 'SPOUSE_OF').length, 2);
  const a = await w.body('/path?from=person/meret&to=person/hor-aha');
  assert.deepEqual([a.found, a.via, a.length, a.paths.length], [true, 'direct', 1, 1]);
  assert.deepEqual(a.paths[0].steps.map((s) => s.predicate), ['spouse_of']);
  // The same question the other way round finds the same connection.
  const b = await w.body('/path?from=person/hor-aha&to=person/meret');
  assert.deepEqual([b.length, b.paths.length, b.paths[0].steps[0].predicate], [1, 1, 'spouse_of']);
});

test('lineage follows succession, what came before, and descent', async () => {
  const w = await world();
  const both = await w.body('/lineage?id=person/sened');
  assert.equal(both.dir, 'both');
  assert.deepEqual(both.back.map((c) => [c.predicate, c.nodes.map((n) => `${n.id}@${n.depth}`)]), [
    ['successor_of', ['person/hor-aha@1']], ['child_of', ['person/hor-aha@1', 'person/meret@1']],
  ]);
  assert.deepEqual(both.forward.map((c) => [c.predicate, c.nodes.map((n) => `${n.id}@${n.depth}`)]), [
    ['successor_of', ['person/teti-ankh@1']], ['child_of', ['person/teti-ankh@1']],
  ]);
  assert.deepEqual(both.edges, [
    { predicate: 'child_of', a: 'person/sened', b: 'person/hor-aha', role: 'father' },
    { predicate: 'child_of', a: 'person/sened', b: 'person/meret', role: 'mother' },
    { predicate: 'child_of', a: 'person/teti-ankh', b: 'person/sened', role: 'father' },
    { predicate: 'successor_of', a: 'person/sened', b: 'person/hor-aha' },
    { predicate: 'successor_of', a: 'person/teti-ankh', b: 'person/sened' },
  ]);
  const back = await w.body('/lineage?id=period/third-age&dir=back');
  assert.deepEqual(back.back, [{ predicate: 'follows', truncated: false, nodes: [
    { id: 'period/second-age', cls: 'period', kind: 'chapter', label: 'The Second Age', imp: 1, start: -2000, end: -1000, depth: 1 },
    { id: 'period/first-age', cls: 'period', kind: 'chapter', label: 'The First Age', imp: 1, start: -3000, end: -2000, depth: 2 },
  ] }]);
  assert.equal('forward' in back, false);
  const forward = await w.body('/lineage?id=person/hor-aha&dir=forward');
  assert.deepEqual(forward.forward.find((c) => c.predicate === 'successor_of').nodes.map((n) => [n.id, n.depth]), [['person/sened', 1], ['person/teti-ankh', 2]]);
  assert.equal('back' in forward, false);
  // A record with no chain, and a record that does not exist.
  const none = await w.body('/lineage?id=object/loose-bead');
  assert.deepEqual([none.back, none.forward, none.edges], [[], [], []]);
  assert.equal((await w.get('/lineage?id=object/nothing')).status, 404);
});

test('provenance gives the findspot, the place of making and the holder, each with its way upward', async () => {
  const w = await world();
  const a = await w.body('/provenance?id=object/stela-of-sened');
  assert.deepEqual(a.links.map((l) => [l.predicate, l.target.id, l.chain.map((c) => `${c.id}@${c.depth}`)]), [
    ['found_at', 'monument/tomb-of-sened', ['monument/reed-necropolis@1', 'place/kom-al-ahmar-east@2', 'place/reed-district@3', 'place/reed-governorate@4']],
    ['made_in', 'place/kom-al-ahmar-east', ['place/reed-district@1', 'place/reed-governorate@2']],
    ['held_by', 'holder/reed-museum', ['place/reedtown@1', 'place/reed-district@2', 'place/reed-governorate@3']],
  ]);
  assert.equal(a.links[2].from, 1905);
  assert.deepEqual(a.links[2].chain[0], { id: 'place/reedtown', cls: 'place', kind: 'city', label: 'Reedtown', imp: 3, lat: 26.2, lon: 32.8, depth: 1 });
  assert.deepEqual(a.counts, { links: 3 });
  // A holder has its own place; a person has none of the four edges.
  assert.deepEqual((await w.body('/provenance?id=holder/reed-museum')).links.map((l) => [l.predicate, l.target.id]), [['located_in', 'place/reedtown']]);
  assert.deepEqual((await w.body('/provenance?id=person/meret')).links, []);
  assert.equal((await w.get('/provenance?id=object/nothing')).status, 404);
});

test('health reports the counts against the Free limits, the last sync and the last heartbeat', async () => {
  const w = await world();
  const res = await w.get('/api/graph/health');
  assert.equal(res.headers.get('cache-control'), 'public, max-age=60');
  assert.deepEqual(await res.json(), {
    endpoint: 'health', status: 'ok', environment: 'uat', counts: { nodes: 23, relationships: 34 },
    limits: { nodes: 200_000, relationships: 400_000, nodes_used_percent: 0, relationships_used_percent: 0 },
    graph: { rev: w.want.rev, commit: COMMIT, synced: '2026-12-24T06:00:00Z', records: 22, edges: 34 },
    heartbeat: { schedule: 'daily' },
  });
  assert.deepEqual(FREE_TIER, { nodes: 200_000, relationships: 400_000 });
  assert.equal(w.cache.store.size, 0, 'health is never stored: it must show the database as it is');
  // A database that no sync has filled: health still answers, and every question is a 503 that says why.
  const empty = await world({ empty: true });
  const body = await empty.body('/health');
  assert.deepEqual([body.status, body.counts, body.graph], ['not-synced', { nodes: 0, relationships: 0 }, {}]);
  const res2 = await empty.get('/search?q=sen');
  assert.equal(res2.status, 503);
  assert.match((await res2.json()).error.message, /no sync has run yet/);
});

// ---------- the cache ----------

test('an answer is stored under its revision and served again without a database call', async () => {
  const w = await world();
  const first = await w.get('/api/graph/neighbours?id=person/sened');
  assert.equal(first.headers.get('x-graph-cache'), 'miss');
  assert.equal(first.headers.get('cache-control'), 'public, max-age=300');
  const text = await first.text();
  // The revision is read again after the rows, before the answer is kept.
  assert.deepEqual(w.sent().map((c) => c.statement), [S.REVISION, S.NEIGHBOURS, S.REVISION].map(squeeze));
  // The key holds the environment, the revision, the endpoint and the question in its fixed form.
  assert.deepEqual([...w.cache.store.keys()], [`https://graph-cache.invalid/uat/${w.want.rev}/neighbours?id=person%2Fsened&limit=25`]);
  const mark = w.mark();
  const second = await w.get('/neighbours?limit=25&id=person/sened');
  assert.equal(second.headers.get('x-graph-cache'), 'hit');
  assert.equal(await second.text(), text);
  assert.equal(second.headers.get('cache-control'), 'public, max-age=300');
  assert.equal(w.sent(mark).length, 0, 'the revision is in memory and the answer is in the cache');
  // The stored copy may stay for a day, and it carries no origin.
  const stored = [...w.cache.store.values()][0];
  assert.equal(stored.headers.get('cache-control'), `public, max-age=${EDGE_SECONDS}`);
  assert.equal(stored.headers.get('access-control-allow-origin'), null);
  assert.equal(stored.headers.get('vary'), null);
  assert.equal(EDGE_SECONDS, 86_400);
});

test('while a sync runs, an answer is given and nobody keeps it', async () => {
  const w = await world();
  await w.get('/neighbours?id=person/sened');
  w.cache.store.clear();
  // The Worker still has the old revision in memory when the sync begins.
  w.fake.meta.get('sync').loading = 'next';
  const during = await w.get('/neighbours?id=person/sened');
  assert.equal(during.status, 200);
  assert.equal(during.headers.get('cache-control'), 'no-store');
  assert.equal(w.cache.store.size, 0);
  assert.equal((await w.body('/health')).loading, true);
  // The sync ended between the rows and the second look: the answer may hold both versions.
  delete w.fake.meta.get('sync').loading;
  w.fake.meta.get('sync').rev = 'next';
  assert.equal((await w.get('/neighbours?id=person/sened')).headers.get('cache-control'), 'no-store');
  assert.equal(w.cache.store.size, 0);
  w.clock.now += REVISION_MS;
  assert.equal((await w.get('/neighbours?id=person/sened')).headers.get('cache-control'), 'public, max-age=300');
  assert.equal(w.cache.store.size, 1);
});

test('the database of another museum gives no answer and gets no heartbeat', async () => {
  const w = await world();
  await w.get('/neighbours?id=person/sened');
  w.fake.meta.get('sync').stamp = 'another-museum';
  const writes = w.fake.writes;
  w.clock.now += REVISION_MS;
  for (const path of ['/health', '/neighbours?id=person/sened', '/neighbours?id=person/sened']) {
    const r = await w.get(path);
    assert.equal(r.status, 503);
    assert.match((await r.json()).error.message, /stamp of another museum/);
  }
  assert.match((await heartbeat(w.env, w.deps)).error, /stamp of another museum/);
  assert.equal(w.fake.writes, writes);
  // The stamp that the Worker expects is the name that the sync writes.
  const { name } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  for (const file of ['production', 'uat']) assert.match(readFileSync(join(ROOT, 'workers', 'graph', `wrangler.${file}.toml`), 'utf8'), new RegExp(`^MUSEUM = "${name}"$`, 'm'));
});

test('questions that mean the same share one stored answer', async () => {
  const w = await world();
  await w.get('/search?q=Sened');
  await w.get('/neighbours?id=person/sened&limit=100');
  await w.get('/lineage?id=person/sened');
  const mark = w.mark();
  for (const path of ['/api/graph/search?q=%20SENED%20', '/search?q=sened&utm_source=x', '/neighbours?id=person/sened&limit=5000', '/lineage?id=person/sened&dir=both']) {
    assert.equal((await w.get(path)).headers.get('x-graph-cache'), 'hit', path);
  }
  assert.equal(w.sent(mark).length, 0);
  assert.equal(w.cache.store.size, 3);
  assert.equal(cacheKey('production', 'r1', 'path', { to: 'person/b', from: 'person/a' }), 'https://graph-cache.invalid/production/r1/path?from=person%2Fa&to=person%2Fb');
  assert.notEqual(cacheKey('uat', 'r1', 'search', { q: 'sen' }), cacheKey('production', 'r1', 'search', { q: 'sen' }));
});

test('a sync changes the revision, and the Worker sees it within a minute', async () => {
  const w = await world();
  const before = await w.body('/search?q=meret');
  assert.deepEqual(before.results.map((r) => r.label), ['Meret']);
  // A sync writes a new label.
  const next = await load(w.fake, fixture().map((r) => (r.id === 'person/meret' ? { ...r, label: 'Meret the Younger' } : r)), '2026-12-25T06:00:00Z');
  assert.notEqual(next.rev, w.want.rev);
  // Inside the minute the Worker still stands on the old revision, and its stored answer.
  w.clock.now += REVISION_MS - 1;
  const stale = await w.get('/search?q=meret');
  assert.equal(stale.headers.get('x-graph-cache'), 'hit');
  assert.equal((await stale.json()).graph.rev, w.want.rev);
  // After the minute it reads the revision again and asks the database.
  w.clock.now += 2;
  const fresh = await w.get('/search?q=meret');
  assert.equal(fresh.headers.get('x-graph-cache'), 'miss');
  const body = await fresh.json();
  assert.deepEqual(body.results.map((r) => r.label), ['Meret the Younger']);
  assert.deepEqual(body.graph, { rev: next.rev, commit: COMMIT, at: '2026-12-25T06:00:00Z' });
  assert.equal(w.cache.store.size, 2, 'the old answer stays under the old revision until it ages out');
  assert.equal(REVISION_MS, 60_000);
});

test('when the database stops, a stored answer is still served and a new question is a 503', async () => {
  const w = await world();
  await w.get('/search?q=sen');
  w.clock.now += REVISION_MS + 1;
  for (let i = 0; i < 8; i++) w.fake.failures.push({ kind: 'status', status: 503 });
  const stored = await w.get('/search?q=sen');
  assert.equal(stored.status, 200);
  assert.equal(stored.headers.get('x-graph-cache'), 'hit');
  const fresh = await w.get('/search?q=meret');
  assert.equal(fresh.status, 503);
  assert.equal(fresh.headers.get('retry-after'), '120');
  assert.equal(fresh.headers.get('cache-control'), 'no-store');
  assert.equal(w.cache.store.size, 1, 'a failure is never stored');
});

test('the browser lifetime comes from CACHE_SECONDS; zero turns the cache off', async () => {
  const w = await world();
  w.env.CACHE_SECONDS = '45';
  assert.equal((await w.get('/search?q=sen')).headers.get('cache-control'), 'public, max-age=45');
  for (const [value, expected] of [[undefined, `public, max-age=${DEFAULT_CACHE_SECONDS}`], ['soon', 'public, max-age=300'], ['-1', 'public, max-age=300'], ['999999999', 'public, max-age=86400']]) {
    w.env.CACHE_SECONDS = value;
    assert.equal((await w.get('/search?q=sen')).headers.get('cache-control'), expected, String(value));
  }
  const off = await world();
  off.env.CACHE_SECONDS = '0';
  const res = await off.get('/search?q=sen');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(off.cache.store.size, 0);
  // With no cache at all (a local run), every answer is a miss.
  const none = await world();
  none.deps.cache = null;
  await none.get('/search?q=sen');
  assert.equal((await none.get('/search?q=sen')).headers.get('x-graph-cache'), 'miss');
});

// ---------- cross-origin requests ----------

test('only the pages of the museum, and this computer, may read an answer from another origin', async () => {
  const list = 'https://egypt.islam.museum, https://uat-egypt.islam.museum ,localhost';
  for (const origin of ['https://egypt.islam.museum', 'https://uat-egypt.islam.museum', 'http://localhost:4321', 'http://localhost', 'http://127.0.0.1:8787', 'http://[::1]:3000']) {
    const access = cors(origin, list);
    assert.equal(access.ok, true, origin);
    assert.equal(access.headers['access-control-allow-origin'], origin);
    assert.equal(access.headers['access-control-allow-methods'], 'GET, HEAD, OPTIONS');
  }
  for (const origin of ['https://example.com', 'http://egypt.islam.museum', 'https://egypt.islam.museum.example.com', 'https://evil-egypt.islam.museum', 'https://localhost:4321',
    'http://localhost.example.com', 'http://localhost:4321/x', 'null', 'https://islam.museum']) {
    assert.deepEqual(cors(origin, list), { ok: false, headers: {} }, origin);
  }
  // The live service is open to every site (decision D379).
  assert.equal(cors('https://example.com', '*').headers['access-control-allow-origin'], '*');
  assert.equal(endpointOf('/v1/graph/search'), 'search');
  // Without the word `localhost` in the variable, this computer is another origin like any other.
  assert.equal(cors('http://localhost:4321', 'https://egypt.islam.museum').ok, false);
  assert.equal(cors('https://egypt.islam.museum', undefined).ok, false);
  // A request with no Origin header is not a cross-origin request.
  assert.deepEqual(cors(null, list), { ok: true, headers: {} });
});

test('the Worker sets the CORS header for an allowed origin and refuses another before any database call', async () => {
  const w = await world();
  const allowed = await w.get('/api/graph/search?q=sen', { headers: { origin: 'https://egypt.islam.museum' } });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://egypt.islam.museum');
  assert.equal(allowed.headers.get('vary'), 'Origin');
  // The stored answer serves another allowed origin with that origin's own header.
  const local = await w.get('/api/graph/search?q=sen', { headers: { origin: 'http://localhost:4321' } });
  assert.equal(local.headers.get('x-graph-cache'), 'hit');
  assert.equal(local.headers.get('access-control-allow-origin'), 'http://localhost:4321');
  assert.equal(local.headers.get('vary'), 'Origin');
  // The same page, no Origin header: no CORS header.
  const same = await w.get('/api/graph/search?q=sen');
  assert.equal(same.headers.get('access-control-allow-origin'), null);
  assert.equal(same.headers.get('vary'), 'Origin');
  const mark = w.mark();
  for (const path of ['/api/graph/search?q=meret', '/api/graph/health', '/api/graph/']) {
    const refused = await w.get(path, { headers: { origin: 'https://example.com' } });
    assert.equal(refused.status, 403, path);
    assert.equal(refused.headers.get('access-control-allow-origin'), null);
  }
  assert.equal(w.sent(mark).length, 0);
  // The question that a browser asks first.
  const preflight = await w.get('/api/graph/search?q=sen', { method: 'OPTIONS', headers: { origin: 'https://uat-egypt.islam.museum', 'access-control-request-method': 'GET' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://uat-egypt.islam.museum');
  assert.equal(preflight.headers.get('access-control-allow-methods'), 'GET, HEAD, OPTIONS');
  assert.equal((await w.get('/api/graph/search?q=sen', { method: 'OPTIONS', headers: { origin: 'https://example.com' } })).status, 403);
  // Every answer asks search engines not to index it.
  for (const res of [allowed, local, same]) {
    assert.equal(res.headers.get('x-robots-tag'), 'noindex');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  }
});

// ---------- failures ----------

test('a failure of the database never shows what the database said', async () => {
  const secret = { username: 'aura-user-7f3a', password: 'S3cr3t-Pa55word!', database: 'instancedb' };
  const w = await world({ secret });
  const echo = `Failed for ${secret.username}:${secret.password} at ${HOST}; statement MATCH (n:Record {id: $id}); ${w.fake.authorization}`;
  const cases = [
    [{ kind: 'status', status: 500, body: echo }, 503, /not available/],
    [{ kind: 'status', status: 503, body: `<html>${echo}</html>` }, 503, /not available/],
    [{ kind: 'status', status: 200, body: echo }, 503, /not available/],
    [{ kind: 'neo4j', code: 'Neo.ClientError.Statement.SyntaxError', message: echo }, 503, /reported an error/],
    [{ kind: 'neo4j', code: 'Neo.DatabaseError.General.UnknownError', message: echo, status: 500 }, 503, /reported an error/],
    [{ kind: 'neo4j', code: 'Neo.ClientError.Security.Unauthorized', message: echo, status: 401 }, 503, /refused the connection/],
    [{ kind: 'neo4j', code: 'Neo.ClientError.Transaction.TransactionTimedOutClientConfiguration', message: echo }, 504, /took too long/],
    [{ kind: 'network' }, 503, /did not answer/],
    [{ kind: 'timeout' }, 503, /did not answer/],
  ];
  let seen = '';
  for (const [failure, status, message] of cases) {
    forgetRevision();
    w.fake.failures.push(failure);
    const res = await w.get('/api/graph/neighbours?id=person/meret', { headers: { origin: 'https://egypt.islam.museum' } });
    const text = await res.text();
    assert.equal(res.status, status, JSON.stringify(failure).slice(0, 60));
    assert.match(JSON.parse(text).error.message, message);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('retry-after'), status === 503 ? '120' : null);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://egypt.islam.museum', 'the page can read the error');
    seen += text + JSON.stringify([...res.headers]);
    // The same when the statement after the revision fails.
    w.fake.failures.length = 0;
    await w.get('/api/graph/search?q=sen');
    w.fake.failures.push(failure);
    const second = await w.get('/api/graph/lineage?id=person/meret');
    assert.equal(second.status, status);
    seen += await second.text();
    w.fake.failures.length = 0;
  }
  for (const hidden of [secret.password, secret.username, w.fake.authorization.slice(6), HOST, 'instancedb', 'MATCH', 'Neo.', 'html']) {
    assert.ok(!seen.includes(hidden), `an answer holds "${hidden}"`);
  }
  assert.equal(w.cache.store.size, 1, 'only the good answer was stored');
});

test('a Worker without its four secrets answers 503 and calls nothing', async () => {
  for (const name of ['NEO4J_URI', 'NEO4J_USERNAME', 'NEO4J_PASSWORD', 'NEO4J_DATABASE']) {
    const w = await world();
    delete w.env[name];
    const mark = w.mark();
    for (const path of ['/search?q=sen', '/health']) {
      const res = await w.get(path);
      assert.equal(res.status, 503, `${name} ${path}`);
      assert.deepEqual(await res.json(), { error: { status: 503, message: 'The graph database is not configured.' } });
    }
    assert.equal(w.sent(mark).length, 0);
    assert.deepEqual(await heartbeat(w.env, w.deps), { ok: false, error: 'The graph database is not configured.' });
  }
  assert.throws(() => connect({}, fetch), GraphUnavailable);
});

test('an unknown failure inside the Worker is a 500 with a fixed text', async () => {
  const w = await world();
  w.deps.cache = { match: async () => { throw new Error(`cache broke at ${HOST}`); }, put: async () => {} };
  const res = await w.get('/search?q=sen');
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: { status: 500, message: 'The graph service failed.' } });
});

test('the Worker calls the Query API of the host in the secret, with the database of the secret', async () => {
  const w = await world();
  await w.get('/search?q=sen');
  const call = w.sent()[0];
  assert.equal(call.url, `https://${HOST}/db/${w.fake.database}/query/v2`);
  assert.equal(call.authorization, w.fake.authorization);
  assert.equal(call.maxExecutionTime, 10);
  assert.equal(queryUrl('neo4j+s://9f3d2ca3.databases.neo4j.io', '9f3d2ca3'), 'https://9f3d2ca3.databases.neo4j.io/db/9f3d2ca3/query/v2');
  assert.equal(queryUrl('neo4j+s://user:pw@host.example:7687', 'db1'), 'https://host.example/db/db1/query/v2');
  assert.equal(queryUrl('http://127.0.0.1:7474', 'neo4j'), 'http://127.0.0.1:7474/db/neo4j/query/v2');
  for (const [uri, database] of [['', 'd'], ['host.example', 'd'], ['neo4j+s://host.example', ''], ['neo4j+s://host.example', 'a/b'], ['neo4j+s://ho st', 'd']]) {
    assert.throws(() => queryUrl(uri, database), GraphUnavailable, `${uri} ${database}`);
  }
});

// ---------- the heartbeat ----------

test('the heartbeat writes the time on its own Meta node and nothing else', async () => {
  const w = await world();
  const writes = w.fake.writes;
  w.clock.now = Date.UTC(2026, 11, 24, 4, 23, 0);
  assert.deepEqual(await heartbeat(w.env, w.deps), { ok: true, at: '2026-12-24T04:23:00.000Z' });
  assert.deepEqual(w.fake.meta.get('heartbeat'), { id: 'heartbeat', at: '2026-12-24T04:23:00.000Z' });
  assert.deepEqual(w.sent().map((c) => [c.statement, c.parameters]), [[squeeze(S.REVISION), {}], [S.HEARTBEAT, { at: '2026-12-24T04:23:00.000Z' }]]);
  assert.equal(w.fake.writes, writes + 1);
  assert.equal(w.fake.nodes.size, 22, 'no record was touched');
  assert.equal(w.fake.meta.get('sync').rev, w.want.rev, 'the sync record was not touched');
  assert.equal((await w.body('/health')).heartbeat.at, '2026-12-24T04:23:00.000Z');
  // A heartbeat that fails says so and does not throw: the next day tries again.
  w.fake.failures.push({ kind: 'status', status: 503, body: 'paused' });
  assert.deepEqual(await heartbeat(w.env, w.deps), { ok: false, error: 'The graph database is not available. It may be paused or starting.' });
});

test('the scheduled handler runs the heartbeat and writes one log line with no connection value in it', async () => {
  const w = await world();
  const lines = [];
  const waited = [];
  const realFetch = globalThis.fetch;
  const realLog = console.log;
  globalThis.fetch = w.fake.fetch;
  console.log = (line) => lines.push(String(line));
  try {
    await worker.scheduled({ cron: '23 4 * * *' }, w.env, { waitUntil: (p) => waited.push(p) });
    w.fake.failures.push({ kind: 'network' });
    await worker.scheduled({ cron: '23 4 * * *' }, w.env, { waitUntil: (p) => waited.push(p) });
    // The default export answers a request as handleRequest does.
    forgetRevision();
    const res = await worker.fetch(new Request(`${SITE}/api/graph/search?q=sen`), w.env, { waitUntil: (p) => waited.push(p) });
    assert.equal(res.status, 200);
  } finally {
    globalThis.fetch = realFetch;
    console.log = realLog;
  }
  assert.equal(lines.length, 2);
  assert.equal(waited.length, 2);
  const [good, bad] = lines.map((l) => JSON.parse(l));
  assert.deepEqual(Object.keys(good), ['event', 'environment', 'ok', 'at']);
  assert.deepEqual([good.event, good.environment, good.ok], ['graph-heartbeat', 'uat', true]);
  assert.deepEqual(bad, { event: 'graph-heartbeat', environment: 'uat', ok: false, error: 'The graph database did not answer.' });
  assert.ok(!lines.join('\n').includes(HOST) && !lines.join('\n').includes(w.fake.password));
  assert.match(String(w.fake.meta.get('heartbeat').at), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
});

// ---------- the optional rate limit ----------

test('with a rate limit binding, only requests that reach the database are counted', async () => {
  const w = await world();
  const keys = [];
  w.env.RATE_LIMITER = { limit: async ({ key }) => { keys.push(key); return { success: keys.length <= 2 }; } };
  const from = (path) => w.get(path, { headers: { 'cf-connecting-ip': '203.0.113.7' } });
  assert.equal((await from('/search?q=sen')).status, 200);
  assert.equal((await from('/search?q=meret')).status, 200);
  // A stored answer is not counted.
  assert.equal((await from('/search?q=sen')).headers.get('x-graph-cache'), 'hit');
  assert.equal(keys.length, 2);
  const mark = w.mark();
  const refused = await from('/search?q=reed');
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get('retry-after'), '60');
  assert.equal(refused.headers.get('cache-control'), 'no-store');
  assert.equal((await from('/health')).status, 429);
  assert.equal(w.sent(mark).length, 0, 'a refused request does not reach the database');
  assert.deepEqual([...new Set(keys)], ['203.0.113.7']);
  // A stored answer is still served to a visitor over the limit, and a bad question is still a 400.
  assert.equal((await from('/search?q=meret')).status, 200);
  assert.equal((await from('/search?q=')).status, 400);
  // A request with no address (a local run) is not counted, and a limiter that fails does not stop the answer.
  assert.equal((await w.get('/search?q=reed')).status, 200);
  w.env.RATE_LIMITER = { limit: async () => { throw new Error('binding failed'); } };
  assert.equal((await from('/search?q=tomb')).status, 200);
});
