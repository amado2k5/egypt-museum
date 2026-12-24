// The stand-in database of the graph tests (graph-fake.ts) held against a real Neo4j.
//
// The other graph tests trust the stand-in to answer as Neo4j answers. This test checks that trust: it loads the
// same invented records into the stand-in and into a real Neo4j with the real sync, asks the Worker every question
// of the fixture against both, and compares the answers.
//
// It is skipped unless a Neo4j on this computer is named. It writes to that database and removes nodes from it, so
// it accepts a loopback address only, and the sync refuses a database that holds anything but this fixture. It
// never runs in CI and it can never reach the museum's instance. To run it against a throwaway local Neo4j:
//
//   GRAPH_TEST_NEO4J_URI=http://127.0.0.1:7474 GRAPH_TEST_NEO4J_USERNAME=neo4j GRAPH_TEST_NEO4J_PASSWORD=<local password> \
//   GRAPH_TEST_NEO4J_DATABASE=neo4j node --test tests/graph-live.test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { Neo4jClient, splitStatements } from '../tools/graph/neo4j.ts';
import { project } from '../tools/graph/project.ts';
import { sync } from '../tools/graph/sync.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';
import { forgetRevision, handleRequest, heartbeat } from '../workers/graph/src/service.js';
import * as S from '../workers/graph/src/statements.js';
import { FakeNeo4j } from './graph-fake.ts';
import { PREDICATES, QUESTIONS, fixture } from './graph-fixture.ts';

const uri = process.env.GRAPH_TEST_NEO4J_URI ?? '';
const skip = uri ? false : 'no local Neo4j was named (GRAPH_TEST_NEO4J_URI)';
const SCHEMA = splitStatements(readFileSync(join(ROOT, 'tools', 'graph', 'schema.cypher'), 'utf8'));
const STAMP = 'graph-test-fixture';

/** One database, real or stand-in: how to sync into it and how to ask the Worker about it. */
function side(config, fetchImpl) {
  const client = new Neo4jClient(config, { fetch: fetchImpl, sleep: async () => {} });
  const env = { ENVIRONMENT: 'test', NEO4J_URI: config.uri, NEO4J_USERNAME: config.username, NEO4J_PASSWORD: config.password, NEO4J_DATABASE: config.database };
  return {
    load: (records, at) => sync(client, project(records, { predicates: PREDICATES }), {
      dryRun: false, allowLargeDelete: true, minNodes: 1, batch: 7, page: 5, commit: 'c0ffee0123456789c0ffee0123456789c0ffee01', at: () => at, stamp: STAMP, schema: SCHEMA, log: () => {},
    }),
    async ask(path) {
      forgetRevision();
      const res = await handleRequest(new Request(`http://localhost${path}`), env, {}, { fetch: fetchImpl, cache: null });
      return { status: res.status, body: await res.json() };
    },
    beat: (now) => heartbeat(env, { fetch: fetchImpl, now: () => now }),
  };
}

/**
 * An answer in a form that two databases must agree on. When more shortest paths exist than the answer holds,
 * the database chooses which ones it returns, so a path answer is compared by its ways through the records.
 */
function comparable(answer) {
  if (answer.body.endpoint !== 'path' || !answer.body.paths) return answer;
  const ways = [...new Set(answer.body.paths.map((p) => p.nodes.map((n) => n.id).join(' > ')))].sort();
  return { status: answer.status, body: { ...answer.body, paths: answer.body.paths.length, ways } };
}

test('the stand-in database and a real Neo4j give the same answers', { skip }, async () => {
  assert.match(uri, /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/, 'this test writes: it accepts only a Neo4j on this computer');
  const config = { uri, username: process.env.GRAPH_TEST_NEO4J_USERNAME ?? '', password: process.env.GRAPH_TEST_NEO4J_PASSWORD ?? '', database: process.env.GRAPH_TEST_NEO4J_DATABASE ?? '' };
  const fake = new FakeNeo4j({ statements: S.STATEMENTS, lists: S, username: config.username, password: config.password, database: config.database });
  const real = side(config, (url, init) => fetch(url, init));
  const standIn = side(config, fake.fetch);

  const compare = async (label) => {
    for (const path of [...QUESTIONS, '/health']) {
      assert.deepEqual(comparable(await real.ask(path)), comparable(await standIn.ask(path)), `${label}: ${path}`);
    }
  };

  // 1. A heartbeat, then the same records into both. The plan of the stand-in is the plan of a first sync.
  assert.deepEqual(await real.beat(Date.UTC(2026, 11, 24, 4, 23)), await standIn.beat(Date.UTC(2026, 11, 24, 4, 23)));
  const first = { real: await real.load(fixture(), '2026-12-24T06:00:00Z'), standIn: await standIn.load(fixture(), '2026-12-24T06:00:00Z') };
  assert.deepEqual(first.standIn.plan, { nodeNew: 22, nodeChanged: 0, nodeRemove: 0, relAdd: 34, relRemove: 0, relWithNode: 0 });
  assert.deepEqual(first.standIn.after, { nodes: 24, rels: 34 });
  assert.deepEqual(first.real.after, first.standIn.after, 'both hold the same number of nodes and relationships');
  await compare('after the first sync');

  // 2. A second sync reads the stored hashes back from the real database and finds nothing to do.
  const again = await real.load(fixture(), '2026-12-24T07:00:00Z');
  assert.deepEqual(again.plan, { nodeNew: 0, nodeChanged: 0, nodeRemove: 0, relAdd: 0, relRemove: 0, relWithNode: 0 });
  assert.deepEqual(again.stored, { nodes: 22, rels: 34 });
  await standIn.load(fixture(), '2026-12-24T07:00:00Z');

  // 3. A record leaves, a label changes, a qualifier changes, a record arrives: both databases plan the same.
  const next = fixture()
    .filter((r) => r.id !== 'object/loose-bead')
    .map((r) => (r.id === 'person/meret' ? { ...r, label: 'Meret the Younger' } : r))
    .map((r) => (r.id === 'object/stela-of-sened' ? { ...r, rel: r.rel.map((e) => (e[0] === 'held_by' ? ['held_by', e[1], { from: 1906 }] : e)) } : r))
    .concat([{ id: 'person/new-scribe', kind: 'person', label: 'New Scribe', src: [{ id: 'source/test-notes' }], prov: { by: 'test', v: 1 }, imp: 3, rel: [['child_of', 'person/meret']] }]);
  const changed = { real: await real.load(next, '2026-12-25T06:00:00Z'), standIn: await standIn.load(next, '2026-12-25T06:00:00Z') };
  assert.deepEqual(changed.real.plan, changed.standIn.plan);
  assert.deepEqual(changed.real.plan, { nodeNew: 1, nodeChanged: 1, nodeRemove: 1, relAdd: 2, relRemove: 1, relWithNode: 1 });
  assert.deepEqual(changed.real.after, changed.standIn.after);
  await compare('after the second sync');

  // 4. Back to the fixture, so that the test can run again on the same database.
  const back = await real.load(fixture(), '2026-12-26T06:00:00Z');
  assert.deepEqual(back.after, first.real.after);
});
