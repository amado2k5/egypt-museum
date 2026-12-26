// The sync against a stand-in for Neo4j's Query API: the difference, the guards, the batches, the retries, and
// the rule that no connection value is ever printed. No test here uses a network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { Neo4jClient, Neo4jError, configFrom, networkCause, queryUrl, retryDelayMs, splitStatements } from '../tools/graph/neo4j.ts';
import { project, type Projection } from '../tools/graph/project.ts';
import {
  SyncRefused, SyncSkipped, largeDelete, lostRels, parseArgs, commitOf, plan, readStored, summary, sync, READ_PAGE, WRITE_META, type SyncOptions, type SyncResult,
} from '../tools/graph/sync.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';
import { FakeNeo4j } from './graph-fake.ts';
import { PREDICATES, fixture } from './graph-fixture.ts';

const SCHEMA = splitStatements(readFileSync(join(ROOT, 'tools', 'graph', 'schema.cypher'), 'utf8'));
const HOST = 'abc12345.databases.example.test';
const want = (records: Rec[] = fixture(), limits: { maxNodes?: number; maxRels?: number } = {}): Projection =>
  project(records, { predicates: PREDICATES, ...limits });

function setup(fake = new FakeNeo4j()) {
  const waits: number[] = [];
  const client = new Neo4jClient(
    { uri: `neo4j+s://${HOST}`, username: fake.username, password: fake.password, database: fake.database },
    { fetch: fake.fetch, sleep: async (ms) => { waits.push(ms); } },
  );
  const log: string[] = [];
  let clock = 0;
  const options = (over: Partial<SyncOptions> = {}): SyncOptions => ({
    dryRun: false, allowLargeDelete: false, minNodes: 1, batch: 2000, page: 5000, commit: 'c0ffee0123456789c0ffee0123456789c0ffee01',
    at: () => { clock++; return '2026-12-24T06:00:00Z'; }, stamp: 'test-museum', schema: SCHEMA, log: (line) => log.push(line), ...over,
  });
  return { fake, client, log, waits, options, clockReads: () => clock };
}
const rejects = async (run: Promise<unknown>): Promise<Error> => {
  try { await run; } catch (e) { return e as Error; }
  throw new Error('the call did not fail');
};

test('the first sync writes every node and relationship, and the Meta node', async () => {
  const { fake, client, options } = setup();
  const p = want();
  const r = await sync(client, p, options());
  assert.equal(fake.nodes.size, p.nodes.length);
  assert.equal(fake.rels.length, p.rels.length);
  assert.deepEqual(r.plan, { nodeNew: 22, nodeChanged: 0, nodeRemove: 0, relAdd: 34, relRemove: 0, relWithNode: 0 });
  assert.deepEqual(r.written, { nodes: 22, rels: 34, nodesRemoved: 0, relsRemoved: 0, statements: r.written.statements });
  assert.deepEqual(r.after, { nodes: 23, rels: 34 });
  // Each node has the label of its class and exactly the projected properties.
  const sened = fake.nodes.get('person/sened')!;
  assert.deepEqual([...sened.labels].sort(), ['Person', 'Record']);
  assert.deepEqual(sened.props, p.nodes.find((n) => n.id === 'person/sened')!.props);
  assert.deepEqual(fake.meta.get('sync'), {
    id: 'sync', stamp: 'test-museum', commit: 'c0ffee0123456789c0ffee0123456789c0ffee01', rev: p.rev, at: '2026-12-24T06:00:00Z', nodes: 22, rels: 34, v: 1,
  });
  // The constraints and indexes come first, from schema.cypher.
  assert.equal(fake.schema.length, 4);
  assert.ok(fake.calls.findIndex((c) => c.statement.startsWith('CREATE CONSTRAINT')) < fake.calls.findIndex((c) => c.statement.startsWith('UNWIND')));
  assert.ok(SCHEMA.every((s) => /IF NOT EXISTS/.test(s)), 'every schema statement can run again');
  assert.match(SCHEMA[0], /^CREATE CONSTRAINT record_id IF NOT EXISTS FOR \(n:Record\) REQUIRE n\.id IS UNIQUE$/);
});

test('a second sync of the same graph writes no node and no relationship', async () => {
  const { fake, client, options } = setup();
  await sync(client, want(), options());
  const before = fake.calls.length;
  const r = await sync(client, want(), options());
  assert.deepEqual(r.plan, { nodeNew: 0, nodeChanged: 0, nodeRemove: 0, relAdd: 0, relRemove: 0, relWithNode: 0 });
  assert.deepEqual(r.stored, { nodes: 22, rels: 34 });
  const sent = fake.calls.slice(before).map((c) => c.statement);
  assert.ok(sent.every((s) => !s.startsWith('UNWIND $rows') && !s.startsWith('UNWIND $ids')), 'no row was written');
  assert.equal(sent.filter((s) => s === WRITE_META).length, 1);
});

test('only what is new, changed or removed is written', async () => {
  const { fake, client, options } = setup();
  await sync(client, want(), options());
  const next = fixture()
    .filter((r) => r.id !== 'object/loose-bead')                                                  // a record leaves git
    .map((r) => (r.id === 'person/meret' ? { ...r, label: 'Meret the Younger' } : r))               // a label changes
    .map((r) => (r.id === 'object/stela-of-sened' ? { ...r, rel: r.rel!.map((e) => (e[0] === 'held_by' ? ['held_by', e[1], { from: 1906 }] as typeof e : e)) } : r))
    .concat([{ id: 'person/new-scribe', kind: 'person', label: 'New Scribe', src: [{ id: 'source/test-notes' }], prov: { by: 'test', v: 1 }, imp: 3, rel: [['child_of', 'person/meret']] }]);
  const before = fake.calls.length;
  const p = want(next);
  const r = await sync(client, p, options({ allowLargeDelete: true }));
  // The bead's one edge leaves with its node. The held_by edge with a new year is one removal and one addition.
  assert.deepEqual(r.plan, { nodeNew: 1, nodeChanged: 1, nodeRemove: 1, relAdd: 2, relRemove: 1, relWithNode: 1 });
  assert.deepEqual(r.written, { nodes: 2, rels: 2, nodesRemoved: 1, relsRemoved: 1, statements: r.written.statements });
  const writes = fake.calls.slice(before).filter((c) => /^UNWIND/.test(c.statement));
  assert.deepEqual(writes.map((c) => (c.parameters.rows ?? c.parameters.ids).length), [1, 1, 2, 1, 1]);
  assert.match(writes[0].statement, /-\[r:HELD_BY\]->.* DELETE r$/);
  assert.match(writes[1].statement, /DETACH DELETE n$/);
  assert.deepEqual(writes[1].parameters.ids, ['object/loose-bead']);
  // The store now equals the new projection, row for row.
  assert.equal(fake.nodes.get('person/meret')!.props.label, 'Meret the Younger');
  assert.ok(!fake.nodes.has('object/loose-bead'));
  assert.deepEqual([...fake.nodes.keys()].sort(), p.nodes.map((n) => n.id));
  assert.deepEqual(fake.rels.map((x) => `${x.a}|${x.type}|${x.b}|${x.props.h}`).sort(), p.rels.map((x) => x.key));
  assert.equal(fake.rels.find((x) => x.type === 'HELD_BY')!.props.from, 1906);
  assert.equal(fake.meta.get('sync')!.rev, p.rev);
});

test('a run that stopped half way is finished by the next run', async () => {
  const { fake, client, options } = setup();
  // The third write statement fails for good: some nodes are stored, no relationship, no Meta node.
  let writes = 0;
  const failing = new Neo4jClient({ uri: `neo4j+s://${HOST}`, username: fake.username, password: fake.password, database: fake.database }, {
    fetch: (url, init) => {
      if (/"statement":"UNWIND/.test(String(init.body)) && ++writes === 3) return Promise.resolve(new Response('{"errors":[{"code":"Neo.ClientError.General.Stop","message":"stop"}]}', { status: 400 }));
      return fake.fetch(url, init);
    },
  });
  await assert.rejects(sync(failing, want(), options({ batch: 3 })), /Neo\.ClientError\.General\.Stop/);
  assert.ok(fake.nodes.size > 0 && fake.nodes.size < 22);
  // The mark of the load is there, and no revision: the graph Worker does not take the database for a whole one, and the
  // schedule leaves an unfinished first load to a person.
  assert.deepEqual(fake.meta.get('sync'), { id: 'sync', stamp: 'test-museum', loading: want().rev });
  await assert.rejects(sync(client, want(), options({ firstLoad: false })), SyncSkipped);
  const r = await sync(client, want(), options());
  assert.equal(fake.meta.get('sync')?.loading, undefined);
  assert.equal(fake.meta.get('sync')?.rev, want().rev);
  assert.equal(r.plan.nodeNew, 22 - r.stored.nodes);
  assert.equal(fake.nodes.size, 22);
  assert.equal(fake.rels.length, 34);
});

test('rows travel in batches, and the stored hashes are read in pages', async () => {
  const { fake, client, options } = setup();
  await sync(client, want(), options({ batch: 4, page: 5 }));
  const rows = fake.calls.filter((c) => c.statement.startsWith('UNWIND $rows'));
  assert.ok(rows.every((c) => c.parameters.rows.length <= 4));
  assert.equal(rows.filter((c) => /SET n:Person$/.test(c.statement)).map((c) => c.parameters.rows.length).join(','), '4,1');
  // Reading back: 22 records in pages of 5 is five pages, each after the last id of the page before.
  const before = fake.calls.length;
  const stored = await readStored(client, 5);
  const pages = fake.calls.slice(before);
  assert.equal(pages.length, 5);
  assert.ok(pages.every((c) => c.statement === READ_PAGE && c.parameters.limit === 5));
  assert.equal(pages[0].parameters.after, '');
  assert.equal(pages[1].parameters.after, [...fake.nodes.keys()].sort()[4]);
  assert.equal(stored.nodes.size, 22);
  assert.equal(stored.rels.size, 34);
});

test('a value reaches a statement only as a parameter', async () => {
  const { fake, client, options } = setup();
  await sync(client, want(), options());
  const texts = [...new Set(fake.calls.map((c) => c.statement))];
  for (const text of texts) {
    assert.ok(!/person\/|place\/|Reed|Sened|c0ffee|test-museum|2026-12-24/.test(text), `a value is written into: ${text}`);
  }
  // The only names in a write statement are a class label or a relationship type.
  const written = texts.filter((t) => t.startsWith('UNWIND $rows'));
  assert.ok(written.every((t) => /SET n:[A-Z][a-z]+$/.test(t) || /-\[r:[A-Z_]+[ \]]/.test(t)));
});

test('a dry run reads and writes nothing; an offline dry run needs no database at all', async () => {
  const { fake, client, options, log, clockReads } = setup();
  const r = await sync(client, want(), options({ dryRun: true }));
  assert.equal(fake.writes, 0);
  assert.equal(fake.nodes.size, 0);
  assert.equal(fake.schema.length, 0);
  assert.equal(fake.meta.size, 0);
  assert.deepEqual(r.plan, { nodeNew: 22, nodeChanged: 0, nodeRemove: 0, relAdd: 34, relRemove: 0, relWithNode: 0 });
  assert.deepEqual(r.written, { nodes: 0, rels: 0, nodesRemoved: 0, relsRemoved: 0, statements: 0 });
  assert.equal(r.after, null);
  assert.ok(fake.calls.length > 0, 'a dry run with a database reads the stored hashes');
  assert.match(log.join('\n'), /plan: nodes 22 new, 0 changed, 0 to remove; relationships 34 to add, 0 to remove/);
  assert.match(log.join('\n'), /dry run: nothing was written/);

  const offline = await sync(null, want(), options({ dryRun: true }));
  assert.equal(offline.offline, true);
  assert.deepEqual(offline.plan, r.plan);
  assert.equal(clockReads(), 0, 'a dry run never asks for the time');
  await assert.rejects(sync(null, want(), options({ dryRun: false })), /needs a database/);
});

test('the sync refuses a large delete unless it is allowed', async () => {
  assert.equal(largeDelete(0, 0), false);
  assert.equal(largeDelete(20, 1000), false, '2% exactly is allowed');
  assert.equal(largeDelete(21, 1000), true, 'more than 2%');
  assert.equal(largeDelete(500, 180_000), false);
  assert.equal(largeDelete(501, 180_000), true, 'more than 500, though under 2%');

  const { fake, client, options } = setup();
  await sync(client, want(), options());
  const fewer = fixture().filter((r) => r.id !== 'object/loose-bead');
  const writes = fake.writes;
  const e = await rejects(sync(client, want(fewer), options()));
  assert.ok(e instanceof SyncRefused);
  assert.match(e.message, /removes 1 of 22 stored nodes/);
  assert.match(e.message, /--allow-large-delete/);
  assert.ok(!e.message.includes('loose-bead'), 'the message has counts only');
  assert.match(e.detail, /object\/loose-bead/);
  assert.equal(e.result?.plan.nodeRemove, 1);
  assert.equal(fake.writes, writes, 'a refused run writes nothing, not even the schema');
  assert.ok(fake.nodes.has('object/loose-bead'));
  // A dry run reports the same refusal.
  await assert.rejects(sync(client, want(fewer), options({ dryRun: true })), SyncRefused);
  // With the argument, the node goes.
  await sync(client, want(fewer), options({ allowLargeDelete: true }));
  assert.ok(!fake.nodes.has('object/loose-bead'));
});

test('the sync refuses to take away many relationships, and one that only changed is not lost', async () => {
  const { fake, client, options } = setup();
  await sync(client, want(), options());
  const less = want();
  const writes = fake.writes;
  const e = await rejects(sync(client, { ...less, rev: 'other', rels: less.rels.slice(3) }, options()));
  assert.ok(e instanceof SyncRefused);
  assert.match(e.message, /takes away 3 of 34 stored relationships/);
  assert.equal(fake.writes, writes);
  const rel = { a: 'person/a', type: 'CHILD_OF', b: 'person/b' };
  const old = { ...rel, h: 'old' };
  const now = { ...rel, key: 'k', props: { h: 'new' } };
  assert.equal(lostRels({ relAdd: [now], relRemove: [old], relWithNode: 0 }), 0);
  assert.equal(lostRels({ relAdd: [now], relRemove: [old, { ...rel, h: 'second' }], relWithNode: 2 }), 3);
});

test('the sync refuses a projection that is too small, before it reads anything', async () => {
  const { fake, client, options } = setup();
  const e = await rejects(sync(client, want(), options({ minNodes: 23 })));
  assert.ok(e instanceof SyncRefused);
  assert.match(e.message, /22 nodes, fewer than --min-nodes 23/);
  assert.equal(fake.calls.length, 0);
  await sync(client, want(), options({ minNodes: 22 }));
});

test('the sync refuses a database that it does not own', async () => {
  // Another museum's database: nodes with labels that this sync never writes.
  const other = setup();
  other.fake.foreign = 97_000;
  const e = await rejects(sync(other.client, want(), other.options()));
  assert.ok(e instanceof SyncRefused);
  assert.match(e.message, /97000 nodes that this sync did not write/);
  assert.equal(other.fake.writes, 0);
  // A database with a sync record under another name.
  const stamped = setup();
  stamped.fake.meta.set('sync', { id: 'sync', commit: 'abc', rev: 'r1' });
  assert.match((await rejects(sync(stamped.client, want(), stamped.options()))).message, /carries the stamp "none", not "test-museum"/);
  stamped.fake.meta.set('sync', { id: 'sync', stamp: 'another-museum' });
  assert.match((await rejects(sync(stamped.client, want(), stamped.options({ dryRun: true })))).message, /carries the stamp "another-museum"/);
  assert.equal(stamped.fake.writes, 0);
  // The heartbeat node of the Worker is not foreign: a first sync after a first deploy goes on.
  const fresh = setup();
  fresh.fake.meta.set('heartbeat', { id: 'heartbeat', at: '2026-12-24T04:23:00Z' });
  await sync(fresh.client, want(), fresh.options());
  assert.equal(fresh.fake.nodes.size, 22);
});

test('a scheduled run keeps a synced database current and never does the first load', async () => {
  const { fake, client, options } = setup();
  // The heartbeat of the Worker may be there before any sync: the database is still not synced.
  fake.meta.set('heartbeat', { id: 'heartbeat', at: '2026-12-24T04:23:00Z' });
  const e = await rejects(sync(client, want(), options({ firstLoad: false })));
  // Not a refusal: nothing is wrong, the run only has nothing to keep current yet.
  assert.ok(e instanceof SyncSkipped && !(e instanceof SyncRefused));
  assert.match(e.message, /never been synced, and a scheduled run does not do the first load/);
  assert.equal(fake.writes, 0);
  assert.equal(fake.nodes.size, 0);
  // The other guards still come first: a database that is another museum's is refused, not skipped.
  const other = setup();
  other.fake.foreign = 5;
  assert.ok(await rejects(sync(other.client, want(), other.options({ firstLoad: false }))) instanceof SyncRefused);
  // A dry run of the same shows the plan: it writes nothing anyway.
  assert.equal((await sync(client, want(), options({ firstLoad: false, dryRun: true }))).plan.nodeNew, 22);
  // After a sync that a person started, the scheduled run does its work.
  await sync(client, want(), options());
  const next = fixture().map((r) => (r.id === 'person/meret' ? { ...r, label: 'Meret the Younger' } : r));
  const r = await sync(client, want(next), options({ firstLoad: false }));
  assert.equal(r.written.nodes, 1);
  assert.equal(fake.nodes.get('person/meret')!.props.label, 'Meret the Younger');
});

test('a relationship that the store holds without a hash is removed', async () => {
  const { fake, client, options } = setup();
  await sync(client, want(), options());
  fake.rels.push({ a: 'person/meret', type: 'CHILD_OF', b: 'person/hor-aha', props: {} });
  const r = await sync(client, want(), options({ allowLargeDelete: true }));
  assert.equal(r.plan.relRemove, 1);
  assert.equal(fake.rels.length, 34);
});

test('a request is tried again three times after a failure that may pass', async () => {
  for (const failure of [{ kind: 'status', status: 503 }, { kind: 'status', status: 429 }, { kind: 'network' }, { kind: 'timeout' },
    { kind: 'neo4j', code: 'Neo.TransientError.Transaction.DeadlockDetected', message: 'deadlock' }] as const) {
    const { fake, client, waits } = setup();
    fake.failures.push(failure, failure, failure);
    const result = await client.run('MATCH (n:Record) RETURN count(n) AS n');
    assert.deepEqual(result.rows, [{ n: 0 }], failure.kind);
    assert.equal(fake.calls.length, 4);
    assert.equal(client.requests, 4);
    assert.deepEqual(waits, [1000, 2000, 4000]);
  }
  assert.deepEqual([1, 2, 3].map(retryDelayMs), [1000, 2000, 4000]);
});

test('after the third retry the run fails, with a message that is safe to print', async () => {
  const { fake, client } = setup();
  fake.failures.push({ kind: 'network', code: 'ENOTFOUND' }, { kind: 'network', code: 'ENOTFOUND' }, { kind: 'network', code: 'ENOTFOUND' }, { kind: 'network', code: 'ENOTFOUND' });
  const e = await rejects(client.run('MATCH (n:Record) RETURN count(n) AS n'));
  assert.ok(e instanceof Neo4jError);
  assert.match(e.message, /did not answer \(ENOTFOUND\), after 4 tries/);
  assert.equal(fake.calls.length, 4);
  assert.equal(networkCause(new DOMException('timed out', 'TimeoutError')), 'TimeoutError');
});

test('a refused login and an error in a statement are not tried again', async () => {
  const wrong = new FakeNeo4j();
  const client = new Neo4jClient({ uri: `neo4j+s://${HOST}`, username: 'reader', password: 'another-password', database: wrong.database }, { fetch: wrong.fetch, sleep: async () => {} });
  const refused = await rejects(client.run('MATCH (n:Record) RETURN count(n) AS n'));
  assert.match(refused.message, /refused the credentials/);
  assert.equal(wrong.calls.length, 1);

  const { fake, client: good } = setup();
  const syntax = await rejects(good.run('MATCH (n) RETURN nonsense('));
  assert.ok(syntax instanceof Neo4jError);
  assert.equal(syntax.code, 'Neo.ClientError.Statement.SyntaxError');
  assert.equal(fake.calls.length, 1);
  fake.failures.push({ kind: 'status', status: 200, body: 'not json' });
  assert.match((await rejects(good.run('MATCH (n:Record) RETURN count(n) AS n'))).message, /HTTP 200 without a result/);
});

test('no log line and no error ever holds the password, the Authorization header, the user or the host', async () => {
  const secret = { username: 'aura-user-7f3a', password: 'S3cr3t-Pa55word!', database: 'instancedb' };
  const fake = new FakeNeo4j(secret);
  const lines: string[] = [];
  const uri = `neo4j+s://${secret.username}:${secret.password}@${HOST}:7687`;
  const client = new Neo4jClient({ uri, ...secret }, { fetch: fake.fetch, sleep: async () => {} });
  const options: SyncOptions = {
    dryRun: false, allowLargeDelete: false, minNodes: 1, batch: 2000, page: 5000, commit: 'c0ffee0', at: () => '2026-12-24T06:00:00Z', stamp: 'test-museum',
    schema: SCHEMA, log: (line) => lines.push(line),
  };
  const result = await sync(client, want(), options);
  lines.push(summary(want(), result, null));
  // The address that was called has no user part and no Bolt port.
  assert.ok(fake.calls.every((c) => c.url === `https://${HOST}/db/instancedb/query/v2`));
  // Failures of every kind, each with the server echoing the connection values in its own words.
  const auth = fake.authorization;
  const echo = `failed for ${secret.username} with ${secret.password} at ${HOST} using ${auth}`;
  const kinds = [
    [{ kind: 'neo4j', code: 'Neo.ClientError.Statement.SyntaxError', message: echo }],
    [{ kind: 'neo4j', code: 'Neo.ClientError.Security.Unauthorized', message: echo, status: 401 }],
    Array(4).fill({ kind: 'status', status: 503, body: echo }),
    Array(4).fill({ kind: 'network' }),
    Array(4).fill({ kind: 'neo4j', code: 'Neo.TransientError.General.OutOfMemory', message: echo }),
    [{ kind: 'status', status: 200, body: echo }],
  ] as const;
  for (const failures of kinds) {
    fake.failures.push(...failures);
    const e = await rejects(sync(client, want(), options));
    lines.push(e.message, String(e), e.stack ?? '');
  }
  const refusal = await rejects(sync(client, want(), { ...options, minNodes: 99 }));
  lines.push(refusal.message, summary(want(), null, refusal.message));
  const all = lines.join('\n');
  for (const hidden of [secret.password, secret.username, auth, auth.slice(6), HOST, 'instancedb/query']) {
    assert.ok(!all.includes(hidden), `the output holds "${hidden}"`);
  }
  assert.match(all, /<hidden>/, "the server's words are kept, with the values taken out");
  assert.ok(all.length > 1000);
});

test('the Query API address comes from the Bolt address, and the database name is never guessed', () => {
  assert.equal(queryUrl('neo4j+s://9f3d2ca3.databases.neo4j.io', '9f3d2ca3'), 'https://9f3d2ca3.databases.neo4j.io/db/9f3d2ca3/query/v2');
  assert.equal(queryUrl(' neo4j+s://host.example:7687 ', 'db1'), 'https://host.example/db/db1/query/v2');
  assert.equal(queryUrl('bolt+s://user:pw@host.example', 'db1'), 'https://host.example/db/db1/query/v2');
  assert.equal(queryUrl('http://127.0.0.1:7474', 'neo4j'), 'http://127.0.0.1:7474/db/neo4j/query/v2');
  for (const bad of ['', 'host.example', 'neo4j+s://', 'neo4j+s://ho st']) assert.throws(() => queryUrl(bad, 'db1'), Neo4jError, bad);
  for (const bad of ['', 'a/b', 'a b', '../x', 'a?b']) assert.throws(() => queryUrl('neo4j+s://host.example', bad), /not a database name/, bad);
  const env = { NEO4J_URI: 'neo4j+s://h.example', NEO4J_USERNAME: 'u', NEO4J_PASSWORD: 'p', NEO4J_DATABASE: 'd' };
  assert.deepEqual(configFrom(env), { uri: 'neo4j+s://h.example', username: 'u', password: 'p', database: 'd' });
  for (const name of Object.keys(env)) {
    const e = (() => { try { configFrom({ ...env, [name]: '' }); } catch (x) { return x as Error; } return null; })();
    assert.match(e?.message ?? '', new RegExp(`not set: ${name}`));
    assert.ok(!e!.message.includes('h.example'));
  }
});

test('the plan is a pure difference of the projection and the stored hashes', () => {
  const p = want();
  const empty = plan(p, { nodes: new Map(), rels: new Map() });
  assert.equal(empty.nodeNew.length, 22);
  assert.equal(empty.relAdd.length, 34);
  const same = plan(p, {
    nodes: new Map(p.nodes.map((n) => [n.id, n.props.h])),
    rels: new Map(p.rels.map((r) => [r.key, { a: r.a, type: r.type, b: r.b, h: r.props.h }])),
  });
  assert.deepEqual([same.nodeNew.length, same.nodeChanged.length, same.nodeRemove.length, same.relAdd.length, same.relRemove.length], [0, 0, 0, 0, 0]);
  const drift = plan(p, { nodes: new Map<string, string | null>([['person/sened', 'ffffffffffff'], ['person/meret', null], ['person/gone', 'aaaaaaaaaaaa']]), rels: new Map([
    ['person/gone|CHILD_OF|person/sened|x', { a: 'person/gone', type: 'CHILD_OF', b: 'person/sened', h: 'x' }],
    ['person/sened|CHILD_OF|person/meret|y', { a: 'person/sened', type: 'CHILD_OF', b: 'person/meret', h: 'y' }],
  ]) });
  assert.deepEqual(drift.nodeChanged.map((n) => n.id), ['person/meret', 'person/sened']);
  assert.deepEqual(drift.nodeRemove, ['person/gone']);
  assert.equal(drift.relWithNode, 1);
  assert.deepEqual(drift.relRemove, [{ a: 'person/sened', type: 'CHILD_OF', b: 'person/meret', h: 'y' }]);
});

test('the node limit of the projection becomes removals in the next sync', async () => {
  const { fake, client, options } = setup();
  await sync(client, want(), options());
  // The same records under a lower limit: the last two of the load order leave the store.
  const cut = want(fixture(), { maxNodes: 20 });
  const r = await sync(client, cut, options({ allowLargeDelete: true }));
  assert.deepEqual(r.plan.nodeRemove, 2);
  assert.deepEqual([...fake.nodes.keys()].sort(), cut.nodes.map((n) => n.id));
  assert.equal(fake.rels.length, cut.rels.length);
  // A projection above the Free limits is never sent.
  const big = { ...cut, nodes: Array.from({ length: 200_001 }, () => cut.nodes[0]) };
  await assert.rejects(sync(client, big, options()), /above the Free limits/);
});

test('the job summary has counts only', async () => {
  const { client, options } = setup();
  const p = want();
  const r: SyncResult = await sync(client, p, options());
  const text = summary(p, r, null);
  assert.match(text, /^### Neo4j sync \(written\)/);
  assert.match(text, /\| In the projection \| 22 \| 34 \|/);
  assert.match(text, /\| New \| 22 \| 34 \|/);
  assert.match(text, /\| In the database after the run \(bookkeeping nodes included\) \| 23 \| 34 \|/);
  assert.match(text, /Commit `c0ffee012345`, projection revision `[0-9a-f]{16}`/);
  assert.ok(!/person\/|place\/|object\/|Reed|Sened/.test(text), 'no record id and no label');
  assert.match(summary(p, await sync(null, p, options({ dryRun: true })), null), /^### Neo4j sync \(dry run, offline\)[\s\S]*Nothing was written\./);
  assert.match(summary(p, null, 'the plan removes 900 of 1000 stored nodes', 'c0ffee0123'), /\*\*Refused:\*\* the plan removes 900/);
});

test('the arguments are checked', () => {
  const a = parseArgs(['--dry-run', '--offline', '--min-nodes', '15000', '--batch', '500']);
  assert.deepEqual([a.dryRun, a.offline, a.allowLargeDelete, a.minNodes, a.batch, a.page], [true, true, false, 15000, 500, 5000]);
  assert.equal(a.firstLoad, true);
  assert.equal(parseArgs(['--no-first-load']).firstLoad, false);
  assert.equal(parseArgs([]).batch, 2000, '2,000 rows a statement unless told otherwise');
  assert.equal(parseArgs([]).minNodes, 10_000);
  assert.equal(parseArgs(['--allow-large-delete']).allowLargeDelete, true);
  for (const bad of [['--offline'], ['--force'], ['dry-run'], ['--batch', '0'], ['--batch', '20000'], ['--min-nodes', 'many'], ['--commit', 'HEAD; rm'],
    ['--at', 'yesterday'], ['--stamp', 'Not A Name'], ['--page', '0']]) {
    assert.throws(() => parseArgs(bad), /sync: |needs a whole number/, bad.join(' '));
  }
  assert.equal(commitOf(parseArgs(['--commit', 'abcdef1']), {}), 'abcdef1');
  assert.equal(commitOf(parseArgs([]), { GITHUB_SHA: 'a'.repeat(40) }), 'a'.repeat(40));
});
