// The two small tools for the AuraDB instance: `check` reads and never writes, `awake` writes the one heartbeat that
// the graph Worker writes too. Both say in plain words what to do when the instance does not answer, and no line of
// them holds a connection value.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { main } from '../tools/graph/instance.mjs';
import * as S from '../workers/graph/src/statements.js';
import { FakeNeo4j } from './graph-fake.ts';

const env = { NEO4J_URI: 'neo4j+s://hidden-host.databases.example', NEO4J_USERNAME: 'reader', NEO4J_PASSWORD: 'not-a-real-password', NEO4J_DATABASE: 'testdb' };
const fake = () => new FakeNeo4j({ statements: S.STATEMENTS, lists: S });
async function run(argv, db, over = {}) {
  const lines = [];
  const code = await main(argv, { env: { ...env, ...over }, log: (line) => lines.push(line), fetch: db.fetch, sleep: async () => {} });
  const out = lines.join('\n');
  for (const secret of ['hidden-host', env.NEO4J_PASSWORD, db.authorization, db.authorization.slice(6)]) assert.ok(!out.includes(secret), 'a connection value is printed');
  return { code, out };
}

test('check reads an empty database, says what is missing, and writes nothing', async () => {
  const db = fake();
  const { code, out } = await run(['check'], db);
  assert.equal(code, 0, out);
  assert.match(out, /^Connected: the instance answers/);
  assert.match(out, /Nodes: 0 \(0\.0 % of the Free limit\)\. Relationships: 0 \(0\.0 %\)\./);
  assert.match(out, /Last sync: none\. The database is empty: start the workflow "Neo4j sync" on main with "Dry run" off\./);
  assert.match(out, /Last heartbeat: none yet\./);
  assert.equal(db.calls.length, 1);
  assert.equal(db.writes, 0);
  assert.doesNotMatch(db.calls[0].statement, /\b(MERGE|CREATE|SET|DELETE|REMOVE)\b/);
});

test('awake writes the heartbeat of the graph Worker, and check then shows it', async () => {
  const db = fake();
  const { code, out } = await run(['awake'], db);
  assert.equal(code, 0, out);
  assert.match(out, /^The heartbeat is written: \d{4}-\d\d-\d\dT[\d:.]+Z\. The 72 hours/);
  assert.equal(db.writes, 1);
  // It asks whose database this is, and writes after that.
  assert.deepEqual(db.calls.map((c) => c.statement.replace(/\s+/g, ' ')), [S.REVISION, S.HEARTBEAT].map((t) => t.replace(/\s+/g, ' ')));
  // A second day changes the same node: the database does not grow.
  await run(['awake'], db);
  assert.deepEqual([...db.meta.keys()], ['heartbeat']);
  assert.equal(db.nodes.size, 0);
  assert.match((await run(['check'], db)).out, /Last heartbeat: \d{4}-/);
});

test('the database of another museum is refused, and nothing is written there', async () => {
  for (const command of ['awake', 'check']) {
    const db = fake();
    db.meta.set('sync', { id: 'sync', stamp: 'another-museum', rev: 'x' });
    const { code, out } = await run([command], db);
    assert.equal(code, 1);
    assert.match(out, /carries the stamp of another museum/);
    assert.equal(db.writes, 0);
  }
});

test('an instance that does not answer makes the run red, and the message says how to wake it', async () => {
  for (const command of ['check', 'awake']) {
    const db = fake();
    for (let i = 0; i < 4; i++) db.failures.push({ kind: 'network', code: 'ENOTFOUND' });
    const { code, out } = await run([command], db);
    assert.equal(code, 1);
    assert.match(out, /^::error::neo4j: the instance did not answer \(ENOTFOUND\), after 4 tries\. .*open the Aura console \(console\.neo4j\.io\)/);
    assert.equal(out.split('\n').length, 1, 'one line, so GitHub shows all of it');
    assert.equal(db.writes, 0);
  }
});

test('a refused login and a missing secret are not called a pause', async () => {
  const refused = await run(['awake'], fake(), { NEO4J_USERNAME: 'another' });
  assert.equal(refused.code, 1);
  assert.match(refused.out, /^::error::neo4j: the instance refused the credentials$/);
  const missing = await run(['check'], fake(), { NEO4J_DATABASE: '' });
  assert.equal(missing.code, 1);
  assert.match(missing.out, /^::error::neo4j: not set: NEO4J_DATABASE\./);
  assert.doesNotMatch(missing.out, /paused/);
});

test('the summary of the run holds the same lines, and a wrong command is refused', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'graph-instance-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'summary.md');
  await run(['check', '--summary', file], fake());
  assert.match(readFileSync(file, 'utf8'), /^### Neo4j: check\n\n- Connected: /);
  await assert.rejects(run(['delete'], fake()), /the command is "check" or "awake"/);
  await assert.rejects(run([], fake()), /the command is/);
  await assert.rejects(run(['check', '--force'], fake()), /unknown option --force/);
});
