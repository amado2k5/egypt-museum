// The graph query service of the museum: a Cloudflare Worker in front of the Neo4j projection of the graph.
// See docs/engineering/09-graph-service.md.
//
//   GET /api/graph/                 what is here
//   GET /api/graph/health           counts against the Free limits, what was synced, the last heartbeat
//   GET /api/graph/search?q=        records by the start of their name
//   GET /api/graph/neighbours?id=   the edges of a record, grouped by predicate and direction
//   GET /api/graph/path?from=&to=   how two records are connected
//   GET /api/graph/lineage?id=      succession and descent chains
//   GET /api/graph/provenance?id=   from findspot to holder
//
// The same paths answer without the prefix `/api/graph`. The Worker has no route of its own: the site Worker
// passes `/api/graph/…` to it through a service binding. Every page of the museum is complete without it.
// It never accepts Cypher. It reads only; its one write is the daily heartbeat (`scheduled`).
// It keeps no log of a request, sets no cookie and stores no address.
import { handleRequest, heartbeat } from './service.js';

// This module exports the handlers and nothing else. The Workers runtime reads every export of the entry module as
// a handler and does not start the Worker when one is a number or a text. tests/graph-worker.test.js checks it.
export default {
  fetch: (request, env, ctx) => handleRequest(request, env, ctx),
  async scheduled(event, env, ctx) {
    // One line for each day, with no visitor data in it: a scheduled event has no request.
    const run = heartbeat(env).then((result) => console.log(JSON.stringify({ event: 'graph-heartbeat', environment: env.ENVIRONMENT ?? 'production', ...result })));
    ctx.waitUntil(run);
    await run;
  },
};
