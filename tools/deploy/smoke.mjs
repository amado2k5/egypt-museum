#!/usr/bin/env node
// The smoke test: plain GET and HEAD requests to a live host of the museum, asking whether it answers the way the
// host's rules say. It reads public pages and writes nothing. The deploy workflows run it after a deploy; the tests
// run it against the local server (tools/dev/serve.mjs), which runs the same Worker code.
//
//   node tools/deploy/smoke.mjs --origin <https://egypt.islam.museum | https://uat-egypt.islam.museum | http://127.0.0.1:PORT>
//        [--robots allow|noindex] [--dist dist] [--sample 20] [--changed <file>] [--media-index derived/media]
//        [--parts atlas,media,search,texts,graph] [--tiles derived/tiles/tiles.json] [--marker <text>] [--wait-seconds 0]
//   Environment variable (optional): INDEXNOW_KEY. When it is set, the key file /<key>.txt is checked too.
//
//   --robots        the ROBOTS setting the Worker runs with: "allow" (production, the default) or "noindex" (UAT)
//   --dist          the build that was published. With it, the pages to test are a sample of its manifest, and each
//                   is compared with the built file, so the test proves that the new build is the one being served
//   --changed       the list of changed page addresses that the publisher wrote; a few of them are tested too
//   --media-index   the media index (derived/media). With it, a few media files and a range request are tested
//   --parts         the parts of the museum that must be there, separated by commas (smoke-parts.mjs). The deploy
//                   workflows name all five, so a deploy cannot end green with one of them missing. "media" reads
//                   the index of --media-index, "atlas" the list of --tiles
//   --marker        a text that the home page must contain
//   --wait-seconds  how long to keep asking before a failure is final. A new Custom Domain's DNS record and
//                   certificate take a few minutes on the first deploy, and the edge keeps a page for five minutes
//
// It asks only the museum's two hosts or a server on this machine, never any other address.
//
// One fact about the islam.museum zone is built in, because it was measured and the test cannot pass without it
// (docs/engineering/06, "What the zone does to a page"): Cloudflare's edge adds one script tag to the <head> of
// every page of the zone, and a page changed this way leaves the edge without its ETag. So a live page counts as
// the page of the build when it is the built file plus exactly that one tag, and a page may lack an ETag only when
// that tag is in it. Every such page is counted, and the count is printed as a note.
import { createHash } from 'node:crypto';
import { appendFileSync, createReadStream, existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { CONTENT_SIGNAL, FILE_CSP, IMMUTABLE, NO_CACHE, PAGE_CSP, PERMISSIONS_POLICY, ROBOTS_ALL, ROBOTS_DISALLOW_TEXT, ROBOTS_NOINDEX, contentType, safeSegments } from '../../workers/site/src/route.js';
import { isMain, parseArgs, wholeNumber } from './lib/args.mjs';
import { ENVIRONMENTS, USER_AGENT } from './lib/environments.mjs';
import { sleep } from './lib/pool.mjs';
import { MANIFEST_PATH, byCodeUnit, parseManifest } from './manifest.mjs';
import { MEDIA_INDEX } from './publish-media.mjs';
import { TILES_LIST } from './publish-tiles.mjs';
import { REDIRECTS_PATH, pageAddress } from './publish.mjs';
import { PARTS, loadParts, partChecks } from './smoke-parts.mjs';

const ORIGINS = Object.values(ENVIRONMENTS).map((e) => e.origin);
const isLoopback = (url) => url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);

/** Refuses any origin but the museum's two hosts and a server on this machine. */
export function assertOrigin(origin) {
  let url;
  try {
    url = new URL(origin);
  } catch {
    throw Object.assign(new Error(`"${origin}" is not an origin`), { usage: true });
  }
  if (url.origin !== origin || (!ORIGINS.includes(origin) && !isLoopback(url))) {
    throw Object.assign(new Error(`refusing to test ${origin}: only ${ORIGINS.join(', ')}, or a server on this machine`), { usage: true });
  }
  return origin;
}

/** `n` items spread evenly over a sorted list: always the same items for the same list. */
export function sampleOf(items, n) {
  if (items.length <= n) return [...items];
  const picked = new Set();
  for (let i = 0; i < n; i++) picked.add(items[Math.floor((i * items.length) / n)]);
  return [...picked];
}

/** The addresses in a sitemap or a sitemap index: the text of every <loc>. */
export function locsOf(xml) {
  const unescape = (value) => value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  return [...xml.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)].map((m) => unescape(m[1]));
}

/** What kind of sitemap file this is: 'index', 'urlset', or null when it is neither or is not closed. */
export function sitemapKind(xml) {
  const body = xml.replace(/^\uFEFF?\s*<\?xml[^>]*\?>\s*/, '').replace(/<!--[\s\S]*?-->/g, '').trim();
  if (/^<sitemapindex[\s>]/.test(body) && /<\/sitemapindex>$/.test(body)) return 'index';
  if (/^<urlset[\s>]/.test(body) && /<\/urlset>$/.test(body)) return 'urlset';
  return null;
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The address the zone's edge serves its script from, on every host of the zone. */
export const EDGE_SCRIPT_PATH = '/.webmcp/bridge.js';

/**
 * A page as the bucket holds it, from the page as the edge sent it: the bytes without the one script tag that the
 * edge of the zone adds, and how many such tags there were. The tag must name this host's own copy of the script,
 * and nothing else is removed, so any other difference from the built file is still a difference.
 */
export function withoutEdgeScript(bytes, origin) {
  const tag = new RegExp(`<script\\b[^<>]*\\bsrc="(?:${escapeRegExp(origin)})?${escapeRegExp(EDGE_SCRIPT_PATH)}"[^<>]*></script>`, 'g');
  // Latin-1 keeps every byte as one character, so what is not removed comes back unchanged.
  let count = 0;
  const text = Buffer.from(bytes).toString('latin1').replace(tag, () => {
    count += 1;
    return '';
  });
  return { bytes: count ? new Uint8Array(Buffer.from(text, 'latin1')) : bytes, count };
}

const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const bareEtag = (etag) => (etag ?? '').trim().replace(/^W\//, '').replace(/^"|"$/g, '');
const looksLikePage = (html) => /^\uFEFF?\s*<!doctype html/i.test(html) && /<html[\s>]/i.test(html) && /<title[\s>]/i.test(html) && /<\/html>\s*$/i.test(html);

/** A few files of the media index, spread over it: [{ k, n }], where the file is served at /media/<k>. */
async function mediaSample(dir, n) {
  if (!dir || !existsSync(dir)) return [];
  const names = (await readdir(dir)).filter((name) => /^files-[A-Za-z0-9]+\.jsonl$/.test(name)).sort(byCodeUnit);
  const found = [];
  for (const name of names) {
    for await (const line of createInterface({ input: createReadStream(join(dir, name)), crlfDelay: Infinity })) {
      if (line.trim() === '') continue;
      const entry = JSON.parse(line);
      // Only a path that is an address of this host is asked for.
      if (typeof entry.k === 'string' && safeSegments(`/media/${entry.k}`)) found.push({ k: entry.k, n: entry.n });
    }
  }
  found.sort((a, b) => byCodeUnit(a.k, b.k));
  return sampleOf(found, n);
}

/**
 * Runs every check once and returns [{ name, ok, detail }]. `get(path, init)` asks the host.
 */
async function hostChecks({ origin, get, robots, build, dist, sample, changed, media, marker, indexNowKey }) {
  const checks = [];
  const check = (name, ok, detail = '') => checks.push({ name, ok: Boolean(ok), detail: ok ? '' : String(detail) });
  const open = robots === 'allow';
  const wantRobots = open ? ROBOTS_ALL : ROBOTS_NOINDEX;
  const header = (response, name) => response.headers.get(name);
  const describe = (response) => `HTTP ${response.status}${header(response, 'cf-mitigated') ? ` (Cloudflare answered with a ${header(response, 'cf-mitigated')}: a bot check is in front of the site)` : ''}`;
  // Pages that the edge of the zone changed on the way out: its one script tag is in them.
  const rewritten = new Set();
  const edgeChanged = (address, bytes) => {
    const changed = withoutEdgeScript(bytes, origin).count === 1;
    if (changed) rewritten.add(address);
    return changed;
  };
  const NO_ETAG = 'no ETag header, and the page does not hold the script tag of the zone\'s edge: something else removed the ETag';

  // The home page, with every header the host decides.
  const home = await get('/');
  const homeBytes = home.status === 200 ? new Uint8Array(await home.arrayBuffer()) : new Uint8Array();
  const homeHtml = Buffer.from(homeBytes).toString('utf8');
  check('/ answers 200 with a page', home.status === 200 && (header(home, 'content-type') ?? '').startsWith('text/html') && looksLikePage(homeHtml), `${describe(home)}, ${header(home, 'content-type')}`);
  check('pages are checked with the host on every view (Cache-Control: no-cache)', header(home, 'cache-control') === NO_CACHE, `cache-control: ${header(home, 'cache-control')}`);
  check('pages carry an ETag, or the zone\'s edge changed the page', Boolean(header(home, 'etag')) || edgeChanged('/', homeBytes), NO_ETAG);
  check(`X-Robots-Tag is "${wantRobots}"`, header(home, 'x-robots-tag') === wantRobots, `x-robots-tag: ${header(home, 'x-robots-tag')}`);
  if (open) check('Content-Signal lets AI in', header(home, 'content-signal') === CONTENT_SIGNAL, `content-signal: ${header(home, 'content-signal')}`);
  check('Content-Security-Policy of a page', header(home, 'content-security-policy') === PAGE_CSP, `got: ${header(home, 'content-security-policy')}`);
  check('X-Content-Type-Options: nosniff', header(home, 'x-content-type-options') === 'nosniff', `got: ${header(home, 'x-content-type-options')}`);
  check('Referrer-Policy: strict-origin-when-cross-origin', header(home, 'referrer-policy') === 'strict-origin-when-cross-origin', `got: ${header(home, 'referrer-policy')}`);
  check('Permissions-Policy switches every feature off', header(home, 'permissions-policy') === PERMISSIONS_POLICY, `got: ${header(home, 'permissions-policy')}`);
  check('no cookie is set', header(home, 'set-cookie') === null, 'the answer sets a cookie');
  if (marker) check(`the home page contains "${marker}"`, homeHtml.includes(marker), 'the text is not in the page');

  if (header(home, 'etag')) {
    const again = await get('/', { headers: { 'if-none-match': header(home, 'etag') } });
    check('a page that did not change answers 304 to If-None-Match', again.status === 304, describe(again));
    await again.body?.cancel();
  }
  const headOnly = await get('/', { method: 'HEAD' });
  check('HEAD / answers 200', headOnly.status === 200, describe(headOnly));
  const post = await get('/', { method: 'POST' });
  check('POST / answers 405', post.status === 405, describe(post));
  await post.body?.cancel();

  // A sample of pages. With the build at hand they come from its manifest; without it, from the live sitemap.
  const robotsFile = await get('/robots.txt');
  const robotsText = robotsFile.status === 200 ? await robotsFile.text() : '';
  check('/robots.txt answers 200 as text', robotsFile.status === 200 && (header(robotsFile, 'content-type') ?? '').startsWith('text/plain'), `${describe(robotsFile)}, ${header(robotsFile, 'content-type')}`);
  let sitemapPath = '/sitemap.xml';
  if (open) {
    check('/robots.txt allows every crawler', /^User-agent:\s*\*\s*$/mi.test(robotsText) && !/^Disallow:\s*\/\s*$/mi.test(robotsText), robotsText.slice(0, 200));
    const named = /^Sitemap:\s*(\S+)\s*$/mi.exec(robotsText)?.[1] ?? null;
    check('/robots.txt says yes to AI', robotsText.split('\n').includes(`Content-Signal: ${CONTENT_SIGNAL}`), robotsText.slice(0, 200));
    check('/robots.txt names the sitemap', Boolean(named), 'no "Sitemap:" line');
    try {
      if (named) sitemapPath = new URL(named, origin).pathname;
    } catch { /* the check above has reported it */ }
  } else {
    check('/robots.txt closes the whole site', robotsText === ROBOTS_DISALLOW_TEXT, robotsText.slice(0, 200));
  }

  const sitemap = await get(sitemapPath);
  const sitemapXml = sitemap.status === 200 ? await sitemap.text() : '';
  const kind = sitemapKind(sitemapXml);
  const sitemapLocs = locsOf(sitemapXml);
  check(`${sitemapPath} answers 200 as XML and parses`, sitemap.status === 200 && /xml/.test(header(sitemap, 'content-type') ?? '') && kind !== null && sitemapLocs.length > 0, `${describe(sitemap)}, ${header(sitemap, 'content-type')}, ${kind ?? 'neither a sitemap index nor a sitemap'}, ${sitemapLocs.length} addresses`);
  let sitemapPages = kind === 'urlset' ? sitemapLocs : [];
  if (kind === 'index') {
    if (build) {
      const built = Object.keys(build.files).filter((path) => path.startsWith('sitemaps/') && path.endsWith('.xml')).length;
      if (built > 0) check(`the sitemap index lists the ${built} sitemap(s) of the build`, sitemapLocs.length === built, `it lists ${sitemapLocs.length}`);
    }
    for (const loc of sitemapLocs) {
      let path;
      try {
        path = new URL(loc).pathname;
      } catch {
        check(`sitemap ${loc} is an address`, false, 'not an address');
        continue;
      }
      const child = await get(path);
      const xml = child.status === 200 ? await child.text() : '';
      const locs = locsOf(xml);
      check(`${path} answers 200 and parses`, child.status === 200 && sitemapKind(xml) === 'urlset' && locs.length > 0 && locs.length <= 50000, `${describe(child)}, ${locs.length} addresses`);
      if (sitemapPages.length < 2000) sitemapPages = sitemapPages.concat(locs.slice(0, 2000));
    }
  }

  const llms = await get('/llms.txt');
  const llmsText = llms.status === 200 ? await llms.text() : '';
  check('/llms.txt answers 200 as text and is not empty', llms.status === 200 && (header(llms, 'content-type') ?? '').startsWith('text/plain') && llmsText.trim().length > 0, `${describe(llms)}, ${header(llms, 'content-type')}`);

  let addresses;
  if (build) addresses = Object.keys(build.files).map(pageAddress).filter((a) => a !== null && a !== '/').sort(byCodeUnit);
  else {
    addresses = [];
    for (const loc of sitemapPages) {
      try {
        const path = new URL(loc).pathname;
        if (path !== '/' && path.endsWith('/')) addresses.push(path);
      } catch { /* not an address: left out */ }
    }
    addresses.sort(byCodeUnit);
  }
  const pages = sampleOf(addresses, sample);
  // A few of the pages that this deploy changed: they are the ones that prove the new build is live.
  for (const address of sampleOf(changed.filter((a) => a !== '/' && (!build || Object.hasOwn(build.files, `${a.slice(1)}index.html`))), 5)) {
    if (!pages.includes(address)) pages.push(address);
  }
  check('there are pages to test besides the home page', pages.length > 0, build ? 'the build has only a home page' : 'the sitemap names no page');

  /** Compares the live bytes of a file with the built file. True when the live file is the built one. */
  const sameAsBuilt = async (path, response, bytes) => {
    const entry = build.files[path];
    if (sha256(bytes) === entry.h) return true;
    // The edge of the zone adds one script tag to a page. Without that tag the bytes must be the built file's.
    const bare = withoutEdgeScript(bytes, origin);
    if (bare.count === 1 && sha256(bare.bytes) === entry.h) return true;
    // Any other rewriting of a page on the way out is accepted only when the ETag still names the stored object,
    // which for an object written in one request is the MD5 of the built file.
    const built = await readFile(join(dist, path));
    return sha256(built) === entry.h && bareEtag(header(response, 'etag')) === md5(built);
  };
  if (build && Object.hasOwn(build.files, 'index.html') && home.status === 200) {
    check('/ is the page of this build', await sameAsBuilt('index.html', home, homeBytes), 'the live page differs from dist/index.html (an older copy at the edge, or the publish did not reach the bucket)');
  }
  // The preview cards that the pages name: a chat asks for them, and nobody in the museum sees when one is missing.
  const cards = new Set();
  const cardIn = (html) => { const m = /<meta property="og:image" content="https?:\/\/[^/"]+(\/[^"]+)"/.exec(html); if (m && safeSegments(m[1])) cards.add(m[1]); };
  cardIn(homeHtml);
  for (const address of pages) {
    const page = await get(address);
    const bytes = page.status === 200 ? new Uint8Array(await page.arrayBuffer()) : new Uint8Array();
    const html = Buffer.from(bytes).toString('utf8');
    cardIn(html);
    const good = page.status === 200 && (header(page, 'content-type') ?? '').startsWith('text/html') && looksLikePage(html)
      && (Boolean(header(page, 'etag')) || edgeChanged(address, bytes)) && header(page, 'x-robots-tag') === wantRobots && header(page, 'cache-control') === NO_CACHE;
    check(`${address} answers 200 with a page and the page headers`, good, `${describe(page)}, ${header(page, 'content-type')}, etag ${header(page, 'etag')}, x-robots-tag ${header(page, 'x-robots-tag')}, cache-control ${header(page, 'cache-control')}`);
    if (build && page.status === 200) check(`${address} is the page of this build`, await sameAsBuilt(`${address.slice(1)}index.html`, page, bytes), 'the live page differs from the built file (an older copy at the edge, or the publish did not reach the bucket)');
  }

  for (const path of [...cards].slice(0, 5)) {
    const card = await get(path);
    check(`the preview card ${path} answers 200 as a JPEG`, card.status === 200 && header(card, 'content-type') === 'image/jpeg', `${describe(card)}, ${header(card, 'content-type')}`);
  }

  // Addresses that are not pages.
  const missing = await get('/no-such-page-smoke-test/');
  check('an unknown address answers 404, not 200', missing.status === 404, describe(missing));
  const missingBytes = new Uint8Array(await missing.arrayBuffer());
  if (build) {
    // The 404 answer has no ETag, so its bytes are compared: as they are, or without the one tag of the zone's edge.
    const bare = withoutEdgeScript(missingBytes, origin);
    const same = [missingBytes, ...(bare.count === 1 ? [bare.bytes] : [])].some((bytes) => sha256(bytes) === build.files['404.html']?.h);
    check('the 404 answer is the 404 page of this build', (header(missing, 'content-type') ?? '').startsWith('text/html') && same, build.files['404.html'] ? `content-type: ${header(missing, 'content-type')}; the bytes ${same ? 'agree' : 'differ from the built page'}` : 'the build has no 404.html');
  }
  const hidden = await get(`/${MANIFEST_PATH}`);
  check(`/${MANIFEST_PATH} is not served`, hidden.status === 404, describe(hidden));
  await hidden.body?.cancel();
  if (pages.length) {
    const address = pages[0];
    const bare = await get(address.slice(0, -1));
    check(`${address.slice(0, -1)} redirects (301) to ${address}`, bare.status === 301 && header(bare, 'location') === address, `${describe(bare)}, location: ${header(bare, 'location')}`);
    await bare.body?.cancel();
  }

  // A former address of a record goes to the record's address of today.
  if (dist && existsSync(join(dist, REDIRECTS_PATH))) {
    const table = JSON.parse(await readFile(join(dist, REDIRECTS_PATH), 'utf8'));
    const first = Object.entries(table?.map ?? {}).sort(([a], [b]) => byCodeUnit(a, b))[0];
    if (first) {
      const [from, to] = first;
      const moved = await get(from);
      check(`the former address ${from} redirects (301) to ${to}`, moved.status === 301 && header(moved, 'location') === to, `${describe(moved)}, location: ${header(moved, 'location')}`);
      await moved.body?.cancel();
    }
  }

  // A file whose bytes are not those of the build: is the bucket old, or only the copy that the edge gives? HEAD is
  // answered from the bucket (workers/site/src/handler.js), so its ETag names the file that is really there.
  const whoIsOld = async (path, etag) => {
    const label = await get(path, { method: 'HEAD' });
    if (label.status !== 200 || !header(label, 'etag') || !etag) return 'the live file differs from the built one';
    return bareEtag(header(label, 'etag')) === bareEtag(etag) ? 'the file in the bucket differs from the built one' : 'the edge still gives an old copy; the bucket holds another file';
  };

  // The stylesheet: a file with a stable name, served like a page.
  if (build && Object.hasOwn(build.files, 'assets/site.css')) {
    const css = await get('/assets/site.css');
    check('/assets/site.css answers 200 as a stylesheet, checked on every view', css.status === 200 && (header(css, 'content-type') ?? '').startsWith('text/css') && header(css, 'cache-control') === NO_CACHE && header(css, 'content-security-policy') === FILE_CSP, `${describe(css)}, ${header(css, 'content-type')}, cache-control ${header(css, 'cache-control')}`);
    const cssBytes = css.status === 200 ? new Uint8Array(await css.arrayBuffer()) : new Uint8Array();
    if (css.status !== 200) await css.body?.cancel();
    // The edge does not change a stylesheet, so here the ETag and the short answer "not changed" are always asked for.
    const cssIsNew = sha256(cssBytes) === build.files['assets/site.css'].h;
    check('/assets/site.css is the stylesheet of this build', cssIsNew, cssIsNew ? '' : await whoIsOld('/assets/site.css', header(css, 'etag')));
    check('/assets/site.css carries an ETag', Boolean(header(css, 'etag')), 'no ETag header');
    if (header(css, 'etag')) {
      const again = await get('/assets/site.css', { headers: { 'if-none-match': header(css, 'etag') } });
      check('a stylesheet that did not change answers 304 to If-None-Match', again.status === 304, describe(again));
      await again.body?.cancel();
    }
  }
  // Every other stylesheet and script. New pages with an old script are a broken page, and no page shows it: on
  // 25 December 2026 seven of these files were old at the edge, and the test, which read site.css alone, named none.
  const code = build ? Object.keys(build.files).filter((path) => /\.(css|js|mjs)$/.test(path) && path !== 'assets/site.css').sort(byCodeUnit) : [];
  if (code.length) {
    const wrong = [];
    for (const path of code) {
      const file = await get(`/${path}`);
      const bytes = file.status === 200 ? new Uint8Array(await file.arrayBuffer()) : null;
      if (!bytes) {
        await file.body?.cancel();
        wrong.push(`/${path}: ${describe(file)}`);
      } else if (sha256(bytes) !== build.files[path].h) wrong.push(`/${path}: ${await whoIsOld(`/${path}`, header(file, 'etag'))}`);
    }
    check(`the other stylesheets and scripts (${code.length}) are those of this build`, wrong.length === 0, wrong.join('; '));
  }
  const font = build ? Object.keys(build.files).filter((path) => path.startsWith('assets/fonts/')).sort(byCodeUnit)[0] : null;
  if (font) {
    const file = await get(`/${font}`);
    check(`/${font} answers 200 and is kept for a year`, file.status === 200 && header(file, 'cache-control') === IMMUTABLE && header(file, 'content-type') === contentType(font), `${describe(file)}, ${header(file, 'content-type')}, cache-control ${header(file, 'cache-control')}`);
    await file.body?.cancel();
  }

  // The open API, and the MCP server for AI assistants.
  if (build && Object.hasOwn(build.files, 'api/v1/index.json')) {
    const front = await get('/api/v1/index.json');
    const index = front.status === 200 ? await front.json().catch(() => null) : null;
    check('/api/v1/index.json answers 200 as JSON for every site', Boolean(index) && header(front, 'access-control-allow-origin') === '*' && (header(front, 'content-type') ?? '').startsWith('application/json'), `${describe(front)}, ${header(front, 'content-type')}, access-control-allow-origin ${header(front, 'access-control-allow-origin')}`);
    const id = index ? new URL(index.example).pathname.slice('/api/v1/'.length, -'.json'.length) : '';
    if (id) {
      const one = await get(`/api/v1/${id}.json`);
      const record = one.status === 200 ? await one.json().catch(() => null) : null;
      check(`/api/v1/${id}.json is the record`, record?.id === id && Array.isArray(record.sources) && Boolean(record.licence), describe(one));
    }
    const catalog = await get('/.well-known/api-catalog');
    check('/.well-known/api-catalog answers 200 as a link set', catalog.status === 200 && (header(catalog, 'content-type') ?? '').startsWith('application/linkset+json'), `${describe(catalog)}, ${header(catalog, 'content-type')}`);
    await catalog.body?.cancel();
    check('a page names the API in its Link header', (header(home, 'link') ?? '').includes('rel="api-catalog"'), `link: ${header(home, 'link')}`);
    const mcp = await get('/v1/graph/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' });
    const tools = mcp.status === 200 ? (await mcp.json().catch(() => null))?.result?.tools : null;
    check('the MCP server lists its tools', Array.isArray(tools) && tools.length > 0, describe(mcp));
  }

  // Media: a whole file, and a part of one.
  for (const [i, file] of media.entries()) {
    const path = `/media/${file.k}`;
    const whole = await get(path);
    check(`${path} answers 200 and is kept for a year`, whole.status === 200 && header(whole, 'cache-control') === IMMUTABLE && header(whole, 'content-type') === contentType(file.k), `${describe(whole)}${whole.status === 404 ? ' (the media are not in the bucket: run the Media workflow)' : ''}, ${header(whole, 'content-type')}, cache-control ${header(whole, 'cache-control')}`);
    await whole.body?.cancel();
    if (i === 0 && file.n > 0) {
      const length = Math.min(16, file.n);
      const part = await get(path, { headers: { range: `bytes=0-${length - 1}` } });
      const bytes = part.status === 206 ? new Uint8Array(await part.arrayBuffer()) : new Uint8Array();
      check(`a range request for ${path} answers 206 with the part`, part.status === 206 && header(part, 'content-range') === `bytes 0-${length - 1}/${file.n}` && bytes.length === length, `${describe(part)}, content-range: ${header(part, 'content-range')}, ${bytes.length} bytes`);
      if (part.status !== 206) await part.body?.cancel();
    }
  }

  // The IndexNow key file. The key is never printed, and neither is its address.
  if (indexNowKey) {
    const keyFile = await get(`/${indexNowKey}.txt`);
    const body = keyFile.status === 200 ? await keyFile.text() : '';
    check('the IndexNow key file answers with the key', keyFile.status === 200 && body.trim() === indexNowKey, `${describe(keyFile)} (the Worker secret INDEXNOW_KEY is not set, or is another key)`);
  }
  const notes = [];
  if (rewritten.size) {
    notes.push(`the edge of the zone added its script tag (${EDGE_SCRIPT_PATH}) to ${rewritten.size} of the pages tested, and those pages have no ETag: a browser cannot ask "changed?" for them and reads the page again on each view. This is a setting of the zone, not of this museum (docs/engineering/06-hosting-and-deploy.md).`);
  }
  return { checks, notes };
}

/**
 * Runs the checks until they all pass or the wait is over. Returns { ok, checks, notes, warnings, rounds }: a warning
 * is a state that the founder must know and that does not make the deploy fail (smoke-parts.mjs). `fetch`, `pause` and `now` are replaced in tests.
 */
export async function smoke({ origin, robots = 'allow', dist = null, sample = 20, changedFile = null, mediaIndex = null, parts = [], tilesList = TILES_LIST, marker = null, waitSeconds = 0, indexNowKey = null, fetch: ask = fetch, pause = sleep, now = Date.now, log = () => {} }) {
  assertOrigin(origin);
  const build = dist ? parseManifest(await readFile(join(dist, MANIFEST_PATH), 'utf8'), join(dist, MANIFEST_PATH)) : null;
  const changed = changedFile && existsSync(changedFile) ? (await readFile(changedFile, 'utf8')).split('\n').map((line) => line.trim()).filter((line) => line.startsWith('/')) : [];
  const media = await mediaSample(mediaIndex, 3);
  const needed = await loadParts({ parts, tilesList, mediaIndex: mediaIndex ?? MEDIA_INDEX });
  const get = (path, init = {}) => ask(`${origin}${path}`, { redirect: 'manual', ...init, headers: { 'user-agent': USER_AGENT, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(30_000) });
  const deadline = now() + waitSeconds * 1000;
  for (let round = 1; ; round++) {
    let checks;
    let notes = [];
    let warnings = [];
    try {
      ({ checks, notes } = await hostChecks({ origin, get, robots, build, dist, sample, changed, media, marker, indexNowKey }));
      const more = await partChecks({ parts, get, build, ...needed });
      checks = checks.concat(more.checks);
      warnings = more.warnings;
    } catch (error) {
      // No answer at all: the name does not resolve yet, the certificate is not ready, or the host is down.
      checks = [{ name: 'the host answers', ok: false, detail: `no answer (${error.cause?.code ?? error.name}: ${error.message})` }];
    }
    const failures = checks.filter((c) => !c.ok);
    if (failures.length === 0 || now() >= deadline) return { ok: failures.length === 0, checks, notes, warnings, rounds: round };
    log(`round ${round}: ${failures.length} of ${checks.length} checks failed (first: ${failures[0].name}); asking again in 15 s`);
    await pause(15_000);
  }
}

const USAGE = 'usage: node tools/deploy/smoke.mjs --origin <origin> [--robots allow|noindex] [--dist dist] [--sample 20] [--changed <file>] [--media-index derived/media] [--parts atlas,media,search,texts,graph] [--tiles derived/tiles/tiles.json] [--marker <text>] [--wait-seconds 0]';

/** The command line. Returns the exit code. */
export async function main(argv, { env = process.env, log = console.log, fetch: ask = fetch } = {}) {
  const options = parseArgs(argv, { values: ['origin', 'robots', 'dist', 'sample', 'changed', 'media-index', 'parts', 'tiles', 'marker', 'wait-seconds'] });
  if (!options.origin) throw Object.assign(new Error('--origin is needed'), { usage: true });
  const robots = options.robots ?? 'allow';
  if (!['allow', 'noindex'].includes(robots)) throw Object.assign(new Error('--robots is "allow" or "noindex"'), { usage: true });
  const parts = options.parts === undefined ? [] : options.parts.split(',');
  const unknown = parts.filter((part) => !PARTS.includes(part));
  if (unknown.length) throw Object.assign(new Error(`--parts names "${unknown.join(', ')}": the parts are ${PARTS.join(', ')}`), { usage: true });
  const key = /^[A-Za-z0-9-]{8,128}$/.test(env.INDEXNOW_KEY ?? '') ? env.INDEXNOW_KEY : null;
  const hide = (text) => (key ? text.split(key).join('<key>') : text);
  const { ok, checks, notes, warnings, rounds } = await smoke({
    origin: assertOrigin(options.origin), robots, dist: options.dist ?? null,
    sample: wholeNumber(options.sample, 'sample', { fallback: 20, min: 1 }),
    changedFile: options.changed ?? null, mediaIndex: options['media-index'] ?? null, parts, tilesList: options.tiles ?? TILES_LIST, marker: options.marker ?? null,
    waitSeconds: wholeNumber(options['wait-seconds'], 'wait-seconds', { fallback: 0 }),
    indexNowKey: key, fetch: ask, log,
  });
  for (const c of checks) log(hide(`${c.ok ? 'ok  ' : 'FAIL'}  ${c.name}${c.ok ? '' : `  (${c.detail})`}`));
  for (const note of notes) log(`note  ${note}`);
  for (const warning of warnings) log(`::warning::${warning}`);
  const failed = checks.filter((c) => !c.ok).length;
  if (env.GITHUB_STEP_SUMMARY) {
    const lines = ['', `### Smoke test of ${options.origin}`, '', ok ? `Passed: all ${checks.length} checks.` : `**Failed: ${failed} of ${checks.length} checks.** The files are published; this is what does not answer as it must:`, ''];
    for (const c of checks.filter((one) => !one.ok)) lines.push(`- ${c.name}: ${c.detail}`);
    for (const warning of warnings) lines.push('', '> [!WARNING]', `> ${warning}`);
    appendFileSync(env.GITHUB_STEP_SUMMARY, hide(`${lines.join('\n')}\n`));
  }
  if (ok) log(`all ${checks.length} smoke-test checks passed on ${options.origin}${rounds > 1 ? ` (after ${rounds} rounds)` : ''}`);
  else log(`::error::${failed} of ${checks.length} smoke-test checks failed on ${options.origin}`);
  return ok ? 0 : 1;
}

if (isMain(import.meta.url)) {
  try {
    process.exit(await main(process.argv.slice(2)));
  } catch (error) {
    console.error(error.usage ? `${error.message}\n${USAGE}` : `::error::${error.message}`);
    process.exit(error.usage ? 2 : 1);
  }
}
