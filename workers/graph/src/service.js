// The graph query service without its entry point: how a request is answered and how the heartbeat is written.
// index.js is the entry module of the Worker and exports the handlers only, because the Workers runtime refuses an
// entry module that exports anything else (a number, a text). Everything that a test needs to import is here.
// See docs/engineering/09-graph-service.md.
import { ENDPOINTS, health } from './handlers.js';
import { GraphUnavailable, SAYS, assertOwn, connect } from './neo4j.js';
import { BadRequest, NotFound } from './params.js';
import { PREFIX, cacheKey, cors, endpointOf } from './route.js';
import { HEARTBEAT, REVISION } from './statements.js';

/** How long the synced revision is kept in memory, and how long an answer stays in the Workers cache. */
export const REVISION_MS = 60_000;
export const EDGE_SECONDS = 86_400;
/** How long a browser may keep an answer when the variable CACHE_SECONDS does not say. */
export const DEFAULT_CACHE_SECONDS = 300;
const HEALTH_SECONDS = 60;
// The terms of the records depend on their sources: the answer points to the page that states them.
const LICENCE = 'https://egypt.islam.museum/about/licences/';

/** The headers of a stored answer. It carries no origin, so one stored copy serves every allowed origin. */
const storedHeaders = (extra) => ({
  'content-type': 'application/json; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex',
  'referrer-policy': 'no-referrer',
  ...extra,
});
/** The headers of an answer on its way out: the answer differs by origin, because the CORS header does. */
const baseHeaders = (extra) => storedHeaders({ vary: 'Origin', ...extra });
const json = (status, body, headers) => new Response(JSON.stringify(body), { status, headers: baseHeaders(headers) });

function failure(e, corsHeaders) {
  const known = e instanceof BadRequest || e instanceof NotFound || e instanceof GraphUnavailable;
  const status = known ? e.status : 500;
  // An unknown failure gets a fixed text. What the database said never goes on to a visitor.
  const error = { status, message: known ? e.message : 'The graph service failed.', ...(e?.param && known ? { param: e.param } : {}) };
  return json(status, { error }, { ...corsHeaders, 'cache-control': 'no-store', ...(status === 503 ? { 'retry-after': '120' } : {}) });
}

function cacheSeconds(env) {
  const n = Number(env.CACHE_SECONDS ?? DEFAULT_CACHE_SECONDS);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), EDGE_SECONDS) : DEFAULT_CACHE_SECONDS;
}

// ---------- the synced revision, kept in memory for a minute ----------

let memo = { at: 0, key: '', graph: null };
/** For tests: forget the revision. */
export function forgetRevision() {
  memo = { at: 0, key: '', graph: null };
}

/** Reads what the database stands for, and whether a sync is changing its rows now. It refuses the database of another museum. */
async function readRevision(env, deps) {
  const [row] = await connect(env, deps.fetch).run(REVISION, {});
  assertOwn(row, env);
  if (!row?.rev) throw new GraphUnavailable('The graph database is empty: no sync has run yet.');
  return { loading: Boolean(row.loading), graph: { rev: String(row.rev), commit: row.commit ?? null, at: row.at ?? null } };
}

/**
 * What the database stands for: `{rev, commit, at}` of the last sync, read from the Meta node at most once a
 * minute in one isolate. If the database does not answer and an older value is known, the older value is used for
 * one more minute, so answers that are already cached are still served.
 */
async function graphOf(env, deps) {
  const now = deps.now();
  const key = `${env.ENVIRONMENT ?? ''}|${env.NEO4J_DATABASE ?? ''}`;
  if (memo.graph && memo.key === key && now - memo.at < REVISION_MS) return memo.graph;
  try {
    memo = { at: now, key, ...(await readRevision(env, deps)) };
  } catch (e) {
    // The database of another museum is no outage: nothing that is kept may hide it.
    if (e?.message === SAYS.otherStamp) forgetRevision();
    if (!(memo.graph && memo.key === key)) throw e;
    memo = { ...memo, at: now };
  }
  return memo.graph;
}

// ---------- the front door ----------

function index(env, origin) {
  const base = `${origin}${PREFIX}`;
  return {
    service: 'graph',
    environment: env.ENVIRONMENT ?? 'production',
    about: 'Fixed questions over the graph of the museum. Every answer is JSON. The records are in git; this is a read copy.',
    endpoints: {
      health: `${base}/health`,
      ...Object.fromEntries(Object.entries(ENDPOINTS).map(([name, e]) => [name, `${base}/${e.example}`])),
    },
    records: `${origin}/api/v1/<class>/<slug>.json`,
    openapi: `${origin}/openapi/v1.json`,
    mcp: `${origin}/v1/graph/mcp`,
    documentation: `${origin}/about/api/`,
    licence: LICENCE,
  };
}

/** The optional guard: requests that were not answered from the cache, counted for each address by Cloudflare. */
async function limited(request, env) {
  if (!env.RATE_LIMITER?.limit) return false;
  const address = request.headers.get('cf-connecting-ip');
  if (!address) return false;
  try { return !(await env.RATE_LIMITER.limit({ key: address })).success; } catch { return false; }
}

/**
 * @param {Request} request
 * @param {Record<string, any>} env
 * @param {{waitUntil?: (p: Promise<unknown>) => void}} [ctx]
 * @param {{fetch?: typeof fetch, now?: () => number, cache?: {match: Function, put: Function} | null}} [deps]
 */
export async function handleRequest(request, env, ctx, deps = {}) {
  const d = {
    fetch: deps.fetch ?? ((url, init) => fetch(url, init)),
    now: deps.now ?? Date.now,
    cache: deps.cache !== undefined ? deps.cache : (typeof caches !== 'undefined' && caches.default ? caches.default : null),
  };
  const url = new URL(request.url);
  const access = cors(request.headers.get('origin'), env.ALLOWED_ORIGINS);
  if (!access.ok) return json(403, { error: { status: 403, message: 'This service answers the pages of the museum only.' } }, { 'cache-control': 'no-store' });
  const name = endpointOf(url.pathname);
  if (name === null || (name !== '' && name !== 'health' && !Object.hasOwn(ENDPOINTS, name))) {
    return json(404, { error: { status: 404, message: `There is no such endpoint. See ${PREFIX}/.` } }, { ...access.headers, 'cache-control': 'no-store' });
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...access.headers, vary: 'Origin' } });
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return json(405, { error: { status: 405, message: 'Use GET.' } }, { ...access.headers, allow: 'GET, HEAD, OPTIONS', 'cache-control': 'no-store' });
  }
  const finish = (res) => (request.method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res);
  const seconds = cacheSeconds(env);
  const browser = seconds ? `public, max-age=${seconds}` : 'no-store';

  const tooMany = () => json(429, { error: { status: 429, message: 'Too many requests. Wait a minute.' } }, { ...access.headers, 'retry-after': '60', 'cache-control': 'no-store' });

  try {
    if (name === '') return finish(json(200, index(env, url.origin), { ...access.headers, 'cache-control': 'public, max-age=3600' }));
    if (name === 'health') {
      if (await limited(request, env)) return tooMany();
      return finish(json(200, await health(connect(env, d.fetch), env), { ...access.headers, 'cache-control': `public, max-age=${HEALTH_SECONDS}` }));
    }

    // 1. Check the question. A bad one stops here and never reaches the database.
    const endpoint = ENDPOINTS[name];
    const query = endpoint.parse(Object.fromEntries(url.searchParams));

    // 2. An answer to the same question about the same revision may be in the cache.
    const graph = await graphOf(env, d);
    const key = new Request(cacheKey(env.ENVIRONMENT ?? 'production', graph.rev, name, query));
    if (d.cache) {
      const hit = await d.cache.match(key);
      if (hit) {
        const headers = new Headers(hit.headers);
        for (const [k, v] of Object.entries({ ...access.headers, vary: 'Origin', 'cache-control': browser, 'x-graph-cache': 'hit' })) headers.set(k, v);
        return finish(new Response(hit.body, { status: 200, headers }));
      }
    }
    if (await limited(request, env)) return tooMany();

    // 3. Ask the database, with constant statements.
    const body = { endpoint: name, query, graph, ...(await endpoint.run(query, { db: connect(env, d.fetch) })), licence: LICENCE };
    const text = JSON.stringify(body);
    // While a sync runs, the rows are a mixture of two versions. The visitor still gets the answer, and nobody keeps it: the
    // revision is read once more after the rows, because the one in memory can be a minute old.
    const settled = seconds > 0 && await readRevision(env, d).then((r) => !r.loading && r.graph.rev === graph.rev, () => false);
    // The stored copy carries no origin, and it may stay for a day: its key holds the revision.
    if (d.cache && settled) {
      const stored = new Response(text, { status: 200, headers: storedHeaders({ 'cache-control': `public, max-age=${EDGE_SECONDS}` }) });
      const put = Promise.resolve(d.cache.put(key, stored)).catch(() => {});
      if (ctx?.waitUntil) ctx.waitUntil(put); else await put;
    }
    return finish(new Response(text, { status: 200, headers: baseHeaders({ ...access.headers, 'cache-control': settled ? browser : 'no-store', 'x-graph-cache': 'miss' }) }));
  } catch (e) {
    return failure(e, access.headers);
  }
}

/** The daily write that keeps the instance active. It writes into this museum's database only. Returns what happened; it never throws. */
export async function heartbeat(env, deps = {}) {
  try {
    const at = new Date((deps.now ?? Date.now)()).toISOString();
    const db = connect(env, deps.fetch ?? ((url, init) => fetch(url, init)));
    const [meta] = await db.run(REVISION, {});
    assertOwn(meta, env);
    const [row] = await db.run(HEARTBEAT, { at });
    return { ok: true, at: row?.at ?? null };
  } catch (e) {
    return { ok: false, error: e instanceof GraphUnavailable ? e.message : 'The heartbeat failed.' };
  }
}
