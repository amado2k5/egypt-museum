// A graph service on this machine, without a database: the real Worker code answers from the stand-in database of
// the tests, loaded with the real records of data/ by the real sync. It is for building and testing the Connections
// explorer. Nothing here touches Cloudflare or the Aura instance.
//
// The stand-in was written for small test sets: it adds a relationship in a time that grows with the number of
// relationships. So this tool loads the most important records only (--nodes, 25,000 without the option), in the
// order of the projection: the same order in which the real sync leaves records out when the graph is too large.
//
//   node tools/dev/graph-local.mjs [--port 8787] [--nodes 25000]
//   node tools/dev/serve.mjs --dist dist --graph http://127.0.0.1:8787
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Neo4jClient, splitStatements } from '../graph/neo4j.ts';
import { projectData } from '../graph/project.ts';
import { sync } from '../graph/sync.ts';
import { ROOT } from '../ingest/lib/paths.ts';
import { handleRequest } from '../../workers/graph/src/service.js';
import * as S from '../../workers/graph/src/statements.js';
import { FakeCache, FakeNeo4j } from '../../tests/graph-fake.ts';

const HOST = 'graph.local.test';

function portOf(argv) {
  const i = argv.indexOf('--port');
  const n = i >= 0 ? Number(argv[i + 1]) : 8787;
  if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new Error('--port must be a number from 1024 to 65535');
  return n;
}

function nodesOf(argv) {
  const i = argv.indexOf('--nodes');
  const n = i >= 0 ? Number(argv[i + 1]) : 25_000;
  if (!Number.isInteger(n) || n < 100) throw new Error('--nodes must be a whole number of at least 100');
  return n;
}

const port = portOf(process.argv.slice(2));
const fake = new FakeNeo4j({ statements: S.STATEMENTS, lists: S });
const client = new Neo4jClient({ uri: `neo4j+s://${HOST}`, username: fake.username, password: fake.password, database: fake.database },
  { fetch: fake.fetch, sleep: async () => {} });
const want = projectData({ maxNodes: nodesOf(process.argv.slice(2)) });
const schema = splitStatements(readFileSync(join(ROOT, 'tools', 'graph', 'schema.cypher'), 'utf8'));
const began = Date.now();
await sync(client, want, {
  dryRun: false, allowLargeDelete: true, minNodes: 1, batch: 2000, page: 5000, commit: '0'.repeat(40), at: () => new Date().toISOString(),
  stamp: 'graph-local', schema, log: () => {},
});
console.log(`Loaded ${want.nodes.length} nodes and ${want.rels.length} relationships in ${((Date.now() - began) / 1000).toFixed(1)} s.`);

const env = {
  ENVIRONMENT: 'local', ALLOWED_ORIGINS: 'localhost', CACHE_SECONDS: '0',
  NEO4J_URI: `neo4j+s://${HOST}`, NEO4J_USERNAME: fake.username, NEO4J_PASSWORD: fake.password, NEO4J_DATABASE: fake.database,
};
const deps = { fetch: fake.fetch, cache: new FakeCache(), now: () => Date.now() };

createServer(async (req, res) => {
  try {
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const answer = await handleRequest(new Request(`http://127.0.0.1:${port}${req.url ?? '/'}`, { method: req.method, headers }), env, {}, deps);
    res.writeHead(answer.status, Object.fromEntries(answer.headers));
    res.end(Buffer.from(await answer.arrayBuffer()));
  } catch (error) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(String(error instanceof Error ? error.message : error));
  }
}).listen(port, '127.0.0.1', () => console.log(`The graph service of this machine answers at http://127.0.0.1:${port}/api/graph/health`));
