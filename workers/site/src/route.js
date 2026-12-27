// The pure rules of the host of egypt.islam.museum: which R2 object answers a path, and with which headers.
// Nothing here reads the bucket, the clock or the network, so every rule is unit-tested without a Workers runtime
// (tests/workers/site-route.test.js). The fetch handler is in handler.js. The local server (tools/dev/serve.mjs) and
// the deploy tools (tools/deploy/) import these same functions, so the three can never disagree.
//
// Layout in the bucket (the same in production and in UAT, each in its own bucket):
//   egypt/site/...                 the built pages, styles, scripts, fonts and data; the keys mirror dist/
//   egypt/media/...                image derivatives, sound and 3D models (a name never means other bytes)
//   egypt/tiles/...                map tile archives (PMTiles), read in parts
//   egypt/_meta/...                the manifests, the redirect table and the deploy records; never served

/** Every object this museum reads or writes is under this prefix. It is the one fact about Egypt in this Worker. */
export const PREFIX = 'egypt/';
export const SITE_PREFIX = `${PREFIX}site/`;
export const MEDIA_PREFIX = `${PREFIX}media/`;
export const TILES_PREFIX = `${PREFIX}tiles/`;
export const META_PREFIX = `${PREFIX}_meta/`;
export const REDIRECTS_KEY = `${META_PREFIX}redirects.json`;
export const NOT_FOUND_KEY = `${SITE_PREFIX}404.html`;

// ---------------------------------------------------------------------------------------------------------------
// Paths

/** Longest path this host looks at. R2 allows keys of 1,024 bytes; a longer path cannot name an object. */
export const MAX_PATH = 900;
// Letters, digits, dot, dash, underscore, tilde and slash only: the characters that need no percent-encoding in an
// address. Anything else (a space, a percent sign, a backslash, a colon) is refused before it can become part of a key.
const SAFE_PATH = /^\/[A-Za-z0-9._~\/-]*$/;

/**
 * The segments of a path this host may look at, or null. No empty segment ("//") except the last, no way up
 * (".."), and no hidden file (".env"). The one allowed dot folder is "/.well-known/".
 */
export function safeSegments(pathname) {
  if (typeof pathname !== 'string' || pathname.length > MAX_PATH || !SAFE_PATH.test(pathname)) return null;
  const segments = pathname.split('/').slice(1);
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (s === '' && i !== segments.length - 1) return null;
    if (s.startsWith('.') && !(i === 0 && s === '.well-known')) return null;
  }
  return segments;
}

/**
 * True when `path` (relative, no leading slash) can be the name of a file that this host serves. The publisher and
 * the manifest tool use it, so a file with a name that cannot be served stops a build, not a visitor.
 */
export function isServableFile(path) {
  if (typeof path !== 'string' || path === '' || path.endsWith('/')) return false;
  return safeSegments(`/${path}`) !== null;
}

/** First folders of an address that never come from egypt/site/. The build must not write files under them. */
export const RESERVED_ROOTS = Object.freeze(['_meta', 'media', 'tiles']);
/** True when a file of the build would be hidden by a reserved address (the build must not make one). */
export function isShadowed(path) {
  const [first, second] = path.split('/');
  return RESERVED_ROOTS.includes(first) || (second === 'graph' && (first === 'api' || first === 'v1')) || recordAsked(`/${path}`) !== null;
}

// ---------------------------------------------------------------------------------------------------------------
// The open API (docs/engineering/21-open-api.md)

export const API_ROOT = '/api/v1/';
export const API_INDEX = `${API_ROOT}index.json`;
export const OPENAPI = '/openapi/v1.json';
export const API_CATALOG = '/.well-known/api-catalog';
export const API_PAGE = '/about/api/';
export const MCP_PATH = '/v1/graph/mcp';
/** The classes whose records have an address in the API. tests/api.test.ts holds the list to the data. */
export const API_CLASSES = Object.freeze(['period', 'state', 'person', 'place', 'monument', 'object', 'event', 'work', 'topic', 'deity', 'group', 'sign', 'holder', 'source', 'story', 'media', 'reach']);

/** The record id that an address of the API names (`/api/v1/person/hatshepsut.json`), or null. */
export function recordAsked(pathname) {
  const m = /^\/api\/v1\/([a-z]+)\/([a-z0-9-]{1,96})\.json$/.exec(pathname);
  return m && m[2] !== 'index' && API_CLASSES.includes(m[1]) ? `${m[1]}/${m[2]}` : null;
}

/**
 * The records lie in 4,096 packs, not in one file each: 159,000 small files would make every build and every deploy
 * twice as long. A pack is text: a line end, and then for each record its id, a tab, its JSON and a line end. The
 * pack of a record follows from its id alone (FNV-1a, 12 bits), so the build and this Worker always agree.
 */
export const PACKS = 4096;
export function packOf(id) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  h ^= h >>> 15;
  return `api/v1/packs/${((h >>> 0) % PACKS).toString(16).padStart(3, '0')}.txt`;
}
/** The JSON of one record out of the text of its pack, or null. */
export function fromPack(text, id) {
  const at = text.indexOf(`\n${id}\t`);
  if (at < 0) return null;
  const from = at + id.length + 2;
  const to = text.indexOf('\n', from);
  return text.slice(from, to < 0 ? undefined : to);
}

/** The open data: any page of any site may read it from a browser, and it has a CORS header for that. */
export const isOpenData = (path) => /^\/(api|v1|data|openapi|\.well-known)\//.test(path) || path === '/llms.txt' || path === '/openapi.json';
export const OPEN_CORS = Object.freeze({
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-session-id',
  'access-control-max-age': '86400',
});
/** How long a reader may keep the answer about one record. */
export const API_CACHE = 'public, max-age=300, stale-while-revalidate=86400';

/**
 * The Link header of a page: where a program finds the API (RFC 8288, RFC 9727). A page of a record also names the
 * same record as JSON. It is a header, so a change of it rewrites no page.
 */
export function pageLinks(pathname) {
  const m = /^\/([a-z]+)\/([a-z0-9-]{1,96})\/$/.exec(pathname);
  return [
    ...(m && API_CLASSES.includes(m[1]) ? [`<${API_ROOT}${m[1]}/${m[2]}.json>; rel="alternate"; type="application/json"`] : []),
    `<${API_CATALOG}>; rel="api-catalog"`,
    `<${OPENAPI}>; rel="service-desc"; type="application/vnd.oai.openapi+json"`,
    `<${API_PAGE}>; rel="service-doc"; type="text/html"`,
    '</llms.txt>; rel="describedby"; type="text/plain"',
  ].join(', ');
}

/**
 * The kind of a file of the site, from its path relative to egypt/site/. The kind decides the cache policy here,
 * and the upload order in the publisher.
 *   page   an HTML page                            asset  the stylesheet and the scripts (stable names, decision D17)
 *   font   a file under assets/fonts/              feed   robots.txt, llms.txt, the sitemap index and the sitemaps
 *   data   everything else (JSON data, the search index)
 */
export function kindOf(path) {
  if (path.endsWith('.html')) return 'page';
  if (path.startsWith('assets/fonts/')) return 'font';
  if (path.startsWith('assets/')) return 'asset';
  if (path.startsWith('sitemaps/') || (!path.includes('/') && /\.(xml|txt)$/.test(path))) return 'feed';
  return 'data';
}

const MISSING = Object.freeze({ type: 'missing' });

/**
 * What a path asks for.
 *   { type: 'object', key, kind }       one object: kind is page, asset, font, feed, data, media or tiles
 *   { type: 'folder', key, location }   a name with no dot and no final slash: a page only if `key` exists, and
 *                                       then the answer is a redirect to `location`
 *   { type: 'redirect', location }      an address with one right form: ".../index.html" is ".../"
 *   { type: 'graph' }                   the graph service (a second Worker)
 *   { type: 'mcp' }                     the MCP server for AI assistants (mcp.js)
 *   { type: 'record', id }              one record of the API, out of its pack
 *   { type: 'missing' }                 nothing this host will ever serve
 * A location is always a path, never a full address, so a cached redirect cannot send a visitor to another host.
 */
export function resolve(pathname) {
  const segments = safeSegments(pathname);
  if (!segments) return MISSING;
  const rest = pathname.slice(1);
  const first = segments[0];
  const last = segments[segments.length - 1];
  // The manifests, the redirect table and the deploy records are for the tools, not for visitors.
  if (first === '_meta') return MISSING;
  if (pathname === MCP_PATH) return { type: 'mcp' };
  // The graph service has two addresses: its first one, and the one that islam.museum uses.
  if ((first === 'api' || first === 'v1') && segments[1] === 'graph') return { type: 'graph' };
  const id = recordAsked(pathname);
  if (id) return { type: 'record', id };
  // A folder of the API is its index.json, not a page.
  if (pathname === '/api' || pathname === '/api/' || pathname === '/api/v1') return { type: 'redirect', location: API_INDEX };
  if (pathname.startsWith(API_ROOT) && last === '') return { type: 'redirect', location: `${pathname}index.json` };
  // A name with no dot that is a file all the same: RFC 9727 fixes it.
  if (pathname === API_CATALOG) return { type: 'object', key: `${SITE_PREFIX}${rest}`, kind: 'data' };
  if (first === 'media' || first === 'tiles') {
    // Only a file: "/media/" and "/media/met/" list nothing.
    if (segments.length < 2 || last === '') return MISSING;
    return { type: 'object', key: `${PREFIX}${rest}`, kind: first };
  }
  // A folder is its index.html: "/place/aswan/" is egypt/site/place/aswan/index.html.
  if (last === '') return { type: 'object', key: `${SITE_PREFIX}${rest}index.html`, kind: 'page' };
  // One address per page: the file name is never part of it.
  if (last === 'index.html') return { type: 'redirect', location: pathname.slice(0, -'index.html'.length) };
  // The page for an address that is not there is never an address that is there.
  if (rest === '404.html') return MISSING;
  // A last segment with no dot may be a page asked for without its slash. Whether it is one is the bucket's to say.
  if (!last.includes('.')) return { type: 'folder', key: `${SITE_PREFIX}${rest}/index.html`, location: `${pathname}/` };
  return { type: 'object', key: `${SITE_PREFIX}${rest}`, kind: kindOf(rest) };
}

// ---------------------------------------------------------------------------------------------------------------
// Content types

export const CONTENT_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.jsonl': 'application/x-ndjson; charset=utf-8',
  '.ndjson': 'application/x-ndjson; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.tsv': 'text/tab-separated-values; charset=utf-8',
  '.vtt': 'text/vtt; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.pmtiles': 'application/vnd.pmtiles',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.zst': 'application/zstd',
});
export const OCTET_STREAM = 'application/octet-stream';
/** The type is decided from the name, never from what the upload said. An unknown kind is never served as a page. */
export function contentType(path) {
  if (path.endsWith(API_CATALOG)) return 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"';
  const slash = path.lastIndexOf('/');
  const dot = path.lastIndexOf('.');
  return (dot > slash && CONTENT_TYPES[path.slice(dot).toLowerCase()]) || OCTET_STREAM;
}

// ---------------------------------------------------------------------------------------------------------------
// Cache policy

export const IMMUTABLE = 'public, max-age=31536000, immutable';
export const NO_CACHE = 'no-cache';
export const NO_STORE = 'no-store';
/** How long a redirect may be kept. */
export const REDIRECT_CACHE = 'public, max-age=300';
/** How long the edge may answer a page, a style, a script or a data file without asking the bucket. */
export const EDGE_SECONDS = 300;
export const YEAR_SECONDS = 31536000;

/**
 * The cache rules of a kind of object.
 *   cacheControl   what the browser is told
 *   edgeSeconds    how long Cloudflare's edge may keep a copy (0: it keeps none)
 *   ranges         whether a part of the file may be asked for (Range)
 * Pages, the stylesheet, the scripts and the data are checked with the host on every view ("no-cache"); the check
 * is cheap because of the ETag, and the edge answers it for five minutes. Fonts, media and tiles have names that
 * never mean other bytes, so they are kept for a year. The feeds are always read fresh from the bucket.
 */
export function cachePolicy(kind) {
  switch (kind) {
    case 'font':
      return { cacheControl: IMMUTABLE, edgeSeconds: YEAR_SECONDS, ranges: false };
    case 'media':
    case 'tiles':
      return { cacheControl: IMMUTABLE, edgeSeconds: YEAR_SECONDS, ranges: true };
    case 'feed':
      return { cacheControl: NO_CACHE, edgeSeconds: 0, ranges: false };
    default:
      return { cacheControl: NO_CACHE, edgeSeconds: EDGE_SECONDS, ranges: false };
  }
}

/** True when an If-None-Match (or If-Range) header names this ETag. A cache in between may have marked it weak (W/). */
export function etagMatches(header, etag) {
  if (typeof header !== 'string' || !etag) return false;
  const strong = (value) => value.trim().replace(/^W\//, '');
  return header.split(',').some((candidate) => candidate.trim() === '*' || strong(candidate) === strong(etag));
}

/**
 * A Range header for one part of a file of `size` bytes: { offset, length }, null when there is no usable range
 * (the whole file is sent), or 'invalid' when the range lies outside the file. Several ranges at once are not
 * offered: the whole file is sent instead, which the standard allows.
 */
export function parseRange(header, size) {
  if (typeof header !== 'string') return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  if (m[1] === '') {
    const tail = Number(m[2]);
    if (!Number.isSafeInteger(tail) || tail === 0 || size === 0) return 'invalid';
    const length = Math.min(tail, size);
    return { offset: size - length, length };
  }
  const start = Number(m[1]);
  const end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (!Number.isSafeInteger(start) || start >= size || !(end >= start)) return 'invalid';
  return { offset: start, length: end - start + 1 };
}

// ---------------------------------------------------------------------------------------------------------------
// Redirects of former addresses

/**
 * Reads the redirect table that the build writes: {"v":1,"map":{"/old/path/":"/new/path/"}}. Returns a Map, or
 * null for anything that is not a well-formed table. An entry is kept only when both sides are safe paths of this
 * host, so a damaged file can never send a visitor to another site.
 */
export function parseRedirects(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || data.v !== 1 || typeof data.map !== 'object' || data.map === null || Array.isArray(data.map)) return null;
  const map = new Map();
  for (const [from, to] of Object.entries(data.map)) {
    if (typeof to === 'string' && from !== to && safeSegments(from) && safeSegments(to)) map.set(from, to);
  }
  return map;
}

/** Where a former address went, or null. "/old/path" and "/old/path/" are the same former address. */
export function redirectFor(map, pathname) {
  if (!map || typeof pathname !== 'string') return null;
  const other = pathname.endsWith('/') ? pathname.slice(0, -1) : `${pathname}/`;
  return map.get(pathname) ?? map.get(other) ?? null;
}

// ---------------------------------------------------------------------------------------------------------------
// Headers that the host decides. Nothing uploaded can loosen them.

/**
 * The policy of a page. Scripts, styles, fonts, media and connections come from this host only. There is no inline
 * script, no inline style, no WebAssembly and no worker. One addition (docs/engineering/06, decision H6):
 *   img-src blob:        the atlas (the PMTiles layer of Leaflet) draws each map tile from a blob address
 */
export const PAGE_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self'",
  "manifest-src 'self'",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
/**
 * The policy of every other answer. A picture, a data file or a font needs nothing. It matters for an SVG file
 * opened as a document: no script runs. Its own styles still apply, because the browser holds an SVG picture to the
 * policy sent with the file.
 */
export const FILE_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'";

/**
 * Every feature a page could ask the browser for, switched off. The museum uses none of them. The list holds only
 * names that today's browsers know: Chromium writes a console warning on every page for a name it does not know
 * (checked in Chromium 161, Firefox 162 and WebKit 27.2 in December 2026; docs/engineering/06, Decisions).
 */
export const PERMISSIONS_POLICY = [
  'accelerometer', 'autoplay', 'bluetooth', 'camera', 'compute-pressure', 'display-capture', 'encrypted-media',
  'gamepad', 'geolocation', 'gyroscope', 'hid', 'idle-detection', 'local-fonts', 'magnetometer', 'microphone', 'midi',
  'otp-credentials', 'payment', 'publickey-credentials-create', 'publickey-credentials-get', 'screen-wake-lock',
  'serial', 'storage-access', 'usb', 'window-management', 'xr-spatial-tracking',
].map((feature) => `${feature}=()`).join(', ');

export const ROBOTS_ALL = 'all';
export const ROBOTS_NOINDEX = 'noindex, nofollow';
/**
 * What a machine may do with the pages, in words that AI crawlers read (contentsignals.org): train on them, search
 * them, and use them in an answer. The same line stands in robots.txt, as on islam.museum (D376).
 */
export const CONTENT_SIGNAL = 'ai-train=yes, search=yes, ai-input=yes';
export const ROBOTS_DISALLOW_TEXT = 'User-agent: *\nDisallow: /\n';

/**
 * Search engines are let in only when the environment says exactly "allow". A typing mistake, an empty value or a
 * missing variable keeps them out. Production says "allow"; UAT never does.
 */
export const indexingAllowed = (env) => env?.ROBOTS === 'allow';

/** The headers every answer carries. `html` chooses the policy of a page; `open` says whether indexing is allowed. */
export function securityHeaders({ open = false, html = false } = {}) {
  return {
    'content-security-policy': html ? PAGE_CSP : FILE_CSP,
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-content-type-options': 'nosniff',
    'permissions-policy': PERMISSIONS_POLICY,
    'x-robots-tag': open ? ROBOTS_ALL : ROBOTS_NOINDEX,
    ...(open ? { 'content-signal': CONTENT_SIGNAL } : {}),
  };
}

const INDEXNOW_KEY = /^[A-Za-z0-9-]{8,128}$/;
/** The IndexNow key this host proves it holds, or null when none is set (or the value is not a key at all). */
export const indexNowKey = (env) => (typeof env?.INDEXNOW_KEY === 'string' && INDEXNOW_KEY.test(env.INDEXNOW_KEY) ? env.INDEXNOW_KEY : null);
