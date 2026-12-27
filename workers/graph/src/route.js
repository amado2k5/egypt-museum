// Pure functions of the request: which endpoint a path names, which origin may read an answer, and the cache key
// of a question. None of them reads the network, the clock or the environment.

/** The path prefix under which the site Worker passes requests through its service binding. */
export const PREFIX = '/api/graph';
/** The same service at the address that islam.museum uses. */
export const SECOND_PREFIX = '/v1/graph';

/**
 * The endpoint that a path names: `/api/graph/search` and `/search` both give `search`. The front door (`/api/graph/`
 * or `/`) gives the empty string. A path with more than one part gives null.
 * @param {string} pathname
 * @returns {string | null}
 */
export function endpointOf(pathname) {
  let rest = pathname;
  for (const prefix of [PREFIX, SECOND_PREFIX]) {
    if (rest === prefix || rest.startsWith(prefix + '/')) { rest = rest.slice(prefix.length); break; }
  }
  const name = rest.replace(/^\/+|\/+$/g, '');
  return /^[a-z]*$/.test(name) ? name : null;
}

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/;

/**
 * Whether an origin may read answers. `allowed` is the variable ALLOWED_ORIGINS: exact origins separated by commas,
 * the word `localhost` for any port of this computer over http, and `*` for everyone (the open API, D379). A request with no Origin header (a page of the
 * same origin, a command-line tool) is not a cross-origin request and passes.
 * @param {string | null} origin
 * @param {string | undefined} allowed
 * @returns {{ok: boolean, headers: Record<string, string>}}
 */
export function cors(origin, allowed) {
  if (!origin) return { ok: true, headers: {} };
  const list = String(allowed ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (list.includes('*')) return { ok: true, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, OPTIONS', 'access-control-max-age': '86400' } };
  const ok = list.includes(origin) || (list.includes('localhost') && LOCAL.test(origin));
  return ok
    ? { ok, headers: { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, HEAD, OPTIONS', 'access-control-max-age': '86400' } }
    : { ok, headers: {} };
}

/**
 * The cache key of one question: the environment, the synced revision, the endpoint and the question in its fixed
 * form, with the keys in order. A sync changes the revision, so every cached answer of the old graph is left behind
 * without a purge.
 * @param {string} environment
 * @param {string} rev
 * @param {string} name
 * @param {Record<string, string | number>} query
 */
export function cacheKey(environment, rev, name, query) {
  const params = new URLSearchParams(Object.entries(query).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => [k, String(v)]));
  return `https://graph-cache.invalid/${encodeURIComponent(environment)}/${encodeURIComponent(rev)}/${name}?${params.toString()}`;
}
