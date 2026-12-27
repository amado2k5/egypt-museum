// The local server (tools/dev/serve.mjs) runs the Worker against a small built site made here, and the smoke test
// (tools/deploy/smoke.mjs) is run against it: the same test that a deploy runs against the live host.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';
import { writeManifest } from '../../tools/deploy/manifest.mjs';
import { EDGE_SCRIPT_PATH, assertOrigin, locsOf, main as smokeMain, sampleOf, sitemapKind, smoke, withoutEdgeScript } from '../../tools/deploy/smoke.mjs';
import { folderBucket } from '../../tools/dev/bucket.mjs';
import { listen } from '../../tools/dev/serve.mjs';
import { IMMUTABLE, PAGE_CSP } from '../../workers/site/src/route.js';
import { bytesOf, makeFixture, sha256, siteFiles } from './helpers.js';

const KEY = 'abcdef0123456789abcdef0123456789';
const ROOT = new URL('../../', import.meta.url);

/** A built site with its media and its media index, and a server on it. */
async function served(t, { serverOptions = {}, ...fixtureOptions } = {}) {
  const fx = await makeFixture(fixtureOptions);
  t.after(fx.remove);
  // The media index, as derived/media/ holds it: `k` is the path under /media/.
  const index = join(fx.root, 'derived-media');
  await mkdir(index);
  await writeFile(join(index, 'packs.json'), '{"v":1,"packs":[]}\n');
  await writeFile(join(index, 'files-01.jsonl'), [
    { k: 'met/1-960.avif', h: sha256(bytesOf(4096, 5)), n: 4096, p: 'pack-0001.tar' },
    { k: 'met/2-960.avif', h: sha256(bytesOf(3000, 6)), n: 3000, p: 'pack-0001.tar' },
  ].map((line) => `${JSON.stringify(line)}\n`).join(''));
  const site = await listen({ dist: fx.dist, media: fx.media, tiles: fx.tiles, ...serverOptions });
  t.after(site.close);
  return { ...fx, index, ...site };
}

const get = (origin, path, init = {}) => fetch(`${origin}${path}`, { redirect: 'manual', ...init });

test('the local server serves the built site as the Worker does', async (t) => {
  const site = await served(t);
  // It listens on this machine only.
  assert.equal(site.server.address().address, '127.0.0.1');

  // A page.
  const page = await get(site.origin, '/place/aswan/');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(page.headers.get('cache-control'), 'no-cache');
  assert.equal(page.headers.get('x-robots-tag'), 'all');
  assert.equal(page.headers.get('content-security-policy'), PAGE_CSP);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(page.headers.get('set-cookie'), null);
  const etag = page.headers.get('etag');
  assert.match(await page.text(), /A city at the First Cataract/);
  assert.equal((await get(site.origin, '/place/aswan/', { headers: { 'if-none-match': etag } })).status, 304);

  // The 404 page, with status 404.
  const missing = await get(site.origin, '/place/nowhere/');
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.match(await missing.text(), /This address is not in the museum/);

  // A redirect to the address with a final slash, and a redirect of a former address.
  const bare = await get(site.origin, '/place/aswan');
  assert.equal(bare.status, 301);
  assert.equal(bare.headers.get('location'), '/place/aswan/');
  const former = await get(site.origin, '/place/syene/');
  assert.equal(former.status, 301);
  assert.equal(former.headers.get('location'), '/place/aswan/');

  // A font.
  const font = await get(site.origin, '/assets/fonts/test-regular.woff2');
  assert.equal(font.status, 200);
  assert.equal(font.headers.get('content-type'), 'font/woff2');
  assert.equal(font.headers.get('cache-control'), IMMUTABLE);
  assert.ok(Buffer.from(await font.arrayBuffer()).equals(bytesOf(2048, 3)));

  // A media file, whole and in part.
  const whole = await get(site.origin, '/media/met/1-960.avif');
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'image/avif');
  assert.equal(whole.headers.get('cache-control'), IMMUTABLE);
  assert.equal(whole.headers.get('accept-ranges'), 'bytes');
  assert.ok(Buffer.from(await whole.arrayBuffer()).equals(bytesOf(4096, 5)));
  const part = await get(site.origin, '/media/met/1-960.avif', { headers: { range: 'bytes=100-299' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 100-299/4096');
  assert.equal(part.headers.get('content-length'), '200');
  assert.ok(Buffer.from(await part.arrayBuffer()).equals(bytesOf(4096, 5).subarray(100, 300)));
  // A tile archive is read in parts: the first 16 KiB, the tail, and a range outside the file.
  const tiles = bytesOf(70000, 7);
  const first = await get(site.origin, '/tiles/egypt.pmtiles', { headers: { range: 'bytes=0-16383' } });
  assert.equal(first.status, 206);
  assert.equal(first.headers.get('content-range'), 'bytes 0-16383/70000');
  assert.ok(Buffer.from(await first.arrayBuffer()).equals(tiles.subarray(0, 16384)));
  const tail = await get(site.origin, '/tiles/egypt.pmtiles', { headers: { range: 'bytes=-100' } });
  assert.equal(tail.headers.get('content-range'), 'bytes 69900-69999/70000');
  assert.ok(Buffer.from(await tail.arrayBuffer()).equals(tiles.subarray(69900)));
  const outside = await get(site.origin, '/tiles/egypt.pmtiles', { headers: { range: 'bytes=70000-' } });
  assert.equal(outside.status, 416);
  assert.equal(outside.headers.get('content-range'), 'bytes */70000');

  // What is never served, and what is not a read.
  assert.equal((await get(site.origin, '/_meta/manifest.json')).status, 404);
  assert.equal((await get(site.origin, '/_meta/build.json')).status, 404);
  assert.equal((await get(site.origin, '/', { method: 'POST' })).status, 405);
  assert.equal((await get(site.origin, '/api/graph/x')).status, 503);
  const head = await get(site.origin, '/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('the smoke test passes against the local server', async (t) => {
  // The home page names its preview card, and the card is there.
  const files = siteFiles();
  files['index.html'] = files['index.html'].replace('</head>', '<meta property="og:image" content="https://egypt.islam.museum/share.jpg"></head>');
  files['share.jpg'] = bytesOf(900, 8);
  const site = await served(t, { serverOptions: { indexNowKey: KEY }, files });
  const lines = [];
  const code = await smokeMain(['--origin', site.origin, '--dist', site.dist, '--media-index', site.index, '--marker', 'The museum of Egypt'], { env: { INDEXNOW_KEY: KEY }, log: (line) => lines.push(line) });
  const text = lines.join('\n');
  assert.equal(code, 0, text);
  assert.doesNotMatch(text, /FAIL/);
  assert.match(text, /all \d+ smoke-test checks passed/);
  // The checks that the task names are among them.
  for (const name of [
    '/ answers 200 with a page', 'X-Robots-Tag is "all"', 'pages carry an ETag', '/robots.txt allows every crawler', '/robots.txt names the sitemap', 'Content-Signal lets AI in', '/robots.txt says yes to AI',
    '/sitemap.xml answers 200 as XML and parses', '/llms.txt answers 200 as text and is not empty', 'an unknown address answers 404, not 200',
    '/person/hatshepsut redirects (301) to /person/hatshepsut/', 'the former address /place/syene/ redirects (301) to /place/aswan/',
    '/media/met/1-960.avif answers 200 and is kept for a year', 'a range request for /media/met/1-960.avif answers 206 with the part',
    '/place/aswan/ is the page of this build', 'the preview card /share.jpg answers 200 as a JPEG', 'the IndexNow key file answers with the key', 'the home page contains "The museum of Egypt"',
  ]) assert.ok(text.includes(`ok    ${name}`), `missing check: ${name}\n${text}`);
  // The key is never printed.
  assert.doesNotMatch(text, new RegExp(KEY));
});

test('the smoke test fails when the preview card of a page is not there', async (t) => {
  const files = siteFiles();
  files['index.html'] = files['index.html'].replace('</head>', '<meta property="og:image" content="https://egypt.islam.museum/media/share/met/9.jpg"></head>');
  const site = await served(t, { files });
  const { checks } = await smoke({ origin: site.origin, dist: site.dist });
  assert.deepEqual(checks.filter((c) => !c.ok).map((c) => c.name), ['the preview card /media/share/met/9.jpg answers 200 as a JPEG']);
});

test('the smoke test passes with no build at hand: the pages come from the live sitemap', async (t) => {
  const site = await served(t);
  const { ok, checks } = await smoke({ origin: site.origin });
  assert.deepEqual(checks.filter((c) => !c.ok), []);
  assert.equal(ok, true);
  assert.ok(checks.some((c) => c.name === '/place/aswan/ answers 200 with a page and the page headers'));
});

test('a closed environment passes only as a closed environment', async (t) => {
  const site = await served(t, { serverOptions: { robots: 'noindex' } });
  const closed = await smoke({ origin: site.origin, robots: 'noindex', dist: site.dist });
  assert.deepEqual(closed.checks.filter((c) => !c.ok), []);
  assert.ok(closed.checks.some((c) => c.name === '/robots.txt closes the whole site'));
  assert.ok(closed.checks.some((c) => c.name === 'X-Robots-Tag is "noindex, nofollow"'));
  // The same host tested as production fails: UAT can never pass for production.
  const asProduction = await smoke({ origin: site.origin, robots: 'allow', dist: site.dist });
  assert.equal(asProduction.ok, false);
  const failed = asProduction.checks.filter((c) => !c.ok).map((c) => c.name);
  assert.ok(failed.includes('X-Robots-Tag is "all"'));
  assert.ok(failed.includes('Content-Signal lets AI in'));
  assert.ok(failed.includes('/robots.txt allows every crawler'));
});

test('the smoke test fails when the live site is not the build', async (t) => {
  const site = await served(t);
  // Another build of the same site, with one page changed: the server still serves the first build.
  const files = siteFiles();
  files['place/aswan/index.html'] = files['place/aswan/index.html'].replace('First Cataract', 'first cataract of the Nile');
  const next = await makeFixture({ files });
  t.after(next.remove);
  const lines = [];
  const code = await smokeMain(['--origin', site.origin, '--dist', next.dist], { env: {}, log: (line) => lines.push(line) });
  assert.equal(code, 1);
  const failures = lines.filter((line) => line.startsWith('FAIL'));
  assert.equal(failures.length, 1, lines.join('\n'));
  assert.match(failures[0], /\/place\/aswan\/ is the page of this build/);
  assert.match(lines.at(-1), /::error::1 of \d+ smoke-test checks failed/);
});

test('the smoke test names every stylesheet and script that is old, and says when only the edge is old', async (t) => {
  const files = { ...siteFiles(), 'assets/atlas.css': '.atlas{color:red}', 'assets/atlas.js': 'void "new";', 'assets/vendor/map.js': 'void 0;' };
  const site = await served(t, { files });
  assert.ok((await smoke({ origin: site.origin, dist: site.dist })).checks.some((c) => c.ok && /^the other stylesheets and scripts \(\d+\) are those of this build$/.test(c.name)));
  // The edge gives an old copy of three files to GET. HEAD is answered from the bucket.
  const old = new Set(['/assets/site.css', '/assets/atlas.css', '/assets/atlas.js']);
  const oldEdge = async (url, init) => {
    const response = await fetch(url, init);
    if (!old.has(new URL(url).pathname) || init?.method === 'HEAD') return response;
    await response.body?.cancel();
    const headers = new Headers(response.headers);
    headers.set('etag', 'W/"0123456789abcdef0123456789abcdef"');
    headers.delete('content-length');
    return new Response('old', { status: 200, headers });
  };
  const failed = (await smoke({ origin: site.origin, dist: site.dist, fetch: oldEdge })).checks.filter((c) => !c.ok && / of this build$/.test(c.name));
  assert.deepEqual(failed.map((c) => c.detail), [
    'the edge still gives an old copy; the bucket holds another file',
    '/assets/atlas.css: the edge still gives an old copy; the bucket holds another file; /assets/atlas.js: the edge still gives an old copy; the bucket holds another file',
  ]);
  // A file of the bucket itself that is not of the build is said to be that; a missing one is named too.
  const next = await makeFixture({ files: { ...files, 'assets/atlas.js': 'void "newer";', 'assets/more.js': 'void 1;' } });
  t.after(next.remove);
  const wrong = (await smoke({ origin: site.origin, dist: next.dist })).checks.filter((c) => !c.ok);
  assert.deepEqual(wrong.map((c) => c.detail), ['/assets/atlas.js: the file in the bucket differs from the built one; /assets/more.js: HTTP 404']);
});

/**
 * The edge of the islam.museum zone, as it was measured on the live zone in December 2026: it adds one script tag
 * to the <head> of every HTML answer, before the first <link>, <style> or <script>, and the answer leaves without
 * its ETag. Every other answer passes unchanged. `also` changes the page once more (for the tests that must fail).
 */
function zoneEdge({ tag = true, also = (html) => html } = {}) {
  return async (url, init) => {
    const response = await fetch(url, init);
    if (!(response.headers.get('content-type') ?? '').startsWith('text/html') || init?.method === 'HEAD' || response.status === 304) return response;
    const origin = new URL(url).origin;
    const script = `<script type="module" async fetchpriority="low" src="${origin}${EDGE_SCRIPT_PATH}" data-packs="mcp-server-client" data-mcp-url="/v1/graph/mcp"></script>`;
    const html = await response.text();
    const at = html.search(/<(link|style|script)\b|<\/head>/);
    const changed = also(tag && at >= 0 ? `${html.slice(0, at)}${script}${html.slice(at)}` : html);
    const headers = new Headers(response.headers);
    headers.delete('etag');
    headers.delete('content-length');
    return new Response(changed, { status: response.status, headers });
  };
}

test('the smoke test passes behind the edge of the zone, which adds one script tag to a page and removes its ETag', async (t) => {
  const site = await served(t, { serverOptions: { indexNowKey: KEY } });
  const lines = [];
  const code = await smokeMain(['--origin', site.origin, '--dist', site.dist, '--media-index', site.index], { env: { INDEXNOW_KEY: KEY }, log: (line) => lines.push(line), fetch: zoneEdge() });
  const text = lines.join('\n');
  assert.equal(code, 0, text);
  assert.doesNotMatch(text, /FAIL/);
  // The pages are still proved to be the pages of the build, and the stylesheet still proves the ETag and the 304.
  for (const name of [
    'pages carry an ETag, or the zone\'s edge changed the page', '/ is the page of this build', '/place/aswan/ is the page of this build',
    '/place/aswan/ answers 200 with a page and the page headers', '/assets/site.css is the stylesheet of this build', '/assets/site.css carries an ETag',
    'a stylesheet that did not change answers 304 to If-None-Match',
  ]) assert.ok(text.includes(`ok    ${name}`), `missing check: ${name}\n${text}`);
  // What the zone does is said, not hidden.
  const notes = lines.filter((line) => line.startsWith('note  '));
  assert.equal(notes.length, 1, text);
  assert.match(notes[0], /added its script tag \(\/\.webmcp\/bridge\.js\) to \d+ of the pages tested, and those pages have no ETag/);
  // Without the edge there is nothing to say.
  const plain = await smoke({ origin: site.origin, dist: site.dist });
  assert.equal(plain.ok, true);
  assert.deepEqual(plain.notes, []);
});

test('behind the edge of the zone, any other change of a page still fails', async (t) => {
  const site = await served(t);
  const failuresOf = async (edge, dist = site.dist) => (await smoke({ origin: site.origin, dist, fetch: edge })).checks.filter((c) => !c.ok).map((c) => c.name);
  // The tag and one more byte: not the page of the build.
  const more = await failuresOf(zoneEdge({ also: (html) => html.replace('</body>', ' </body>') }));
  assert.ok(more.includes('/ is the page of this build'), more.join('\n'));
  assert.ok(more.includes('/place/aswan/ is the page of this build'));
  // Two tags: not what the edge does.
  const twice = await failuresOf(zoneEdge({ also: (html) => html.replace(/(<script type="module"[^>]*><\/script>)/, '$1$1') }));
  assert.ok(twice.includes('/ is the page of this build'), twice.join('\n'));
  assert.ok(twice.includes('pages carry an ETag, or the zone\'s edge changed the page'));
  // A script of another host in place of the zone's own: refused.
  const foreign = await failuresOf(zoneEdge({ also: (html) => html.replace(`${site.origin}${EDGE_SCRIPT_PATH}`, `https://example.org${EDGE_SCRIPT_PATH}`) }));
  assert.ok(foreign.includes('/ is the page of this build'), foreign.join('\n'));
  assert.ok(foreign.includes('pages carry an ETag, or the zone\'s edge changed the page'));
  // The ETag is gone and the tag is not there: something else removed it.
  const bare = await failuresOf(zoneEdge({ tag: false }));
  assert.deepEqual(bare.filter((name) => !name.endsWith('answers 200 with a page and the page headers')), ['pages carry an ETag, or the zone\'s edge changed the page']);
  assert.ok(bare.includes('/place/aswan/ answers 200 with a page and the page headers'));
  // An older build behind the edge is still an older build.
  const files = siteFiles();
  files['place/aswan/index.html'] = files['place/aswan/index.html'].replace('First Cataract', 'first cataract of the Nile');
  const next = await makeFixture({ files });
  t.after(next.remove);
  assert.deepEqual(await failuresOf(zoneEdge(), next.dist), ['/place/aswan/ is the page of this build']);
});

test('the script tag of the zone\'s edge is removed exactly, and nothing else is', () => {
  const origin = 'https://egypt.islam.museum';
  // The tag as it was read on the live zone.
  const tag = '<script type="module" async fetchpriority="low" src="https://egypt.islam.museum/.webmcp/bridge.js" data-packs="mcp-server-client" data-mcp-url="/v1/graph/mcp"></script>';
  const page = '<!doctype html>\n<html lang="ar"><head><title>مصر 𓆎𓅓𓏏𓊖</title>\n<link rel="stylesheet" href="/assets/site.css"></head><body><script src="/assets/site.js"></script></body></html>\n';
  const built = new TextEncoder().encode(page);
  const live = new TextEncoder().encode(page.replace('<link', `${tag}<link`));
  const cleaned = withoutEdgeScript(live, origin);
  assert.equal(cleaned.count, 1);
  assert.deepEqual(cleaned.bytes, built);
  assert.equal(live.length - built.length, 168);
  // A page with no such tag comes back as it is.
  assert.deepEqual(withoutEdgeScript(built, origin), { bytes: built, count: 0 });
  // The script of another host, or another script of this host, is not the edge's tag.
  for (const other of [
    tag.replace('https://egypt.islam.museum', 'https://example.org'),
    tag.replace('/.webmcp/bridge.js', '/.webmcp/other.js'),
    tag.replace('/.webmcp/bridge.js', '/assets/.webmcp/bridge.js'),
    '<script>/* /.webmcp/bridge.js */</script>',
  ]) assert.equal(withoutEdgeScript(new TextEncoder().encode(page.replace('<link', `${other}<link`)), origin).count, 0, other);
  // The same tag with an address of this host only ("/.webmcp/bridge.js") is the edge's too.
  assert.equal(withoutEdgeScript(new TextEncoder().encode(tag.replace('https://egypt.islam.museum', '')), origin).count, 1);
});

test('the smoke test fails on a site with a missing part, and says which', async (t) => {
  const files = siteFiles();
  delete files['llms.txt'];
  delete files['404.html'];
  files['robots.txt'] = 'User-agent: *\nDisallow: /\n';
  const site = await served(t, { files, media: {} });
  const { ok, checks } = await smoke({ origin: site.origin, mediaIndex: site.index });
  assert.equal(ok, false);
  const failed = checks.filter((c) => !c.ok).map((c) => c.name);
  assert.ok(failed.includes('/llms.txt answers 200 as text and is not empty'), failed.join('\n'));
  assert.ok(failed.includes('/robots.txt allows every crawler'));
  assert.ok(failed.includes('/robots.txt names the sitemap'));
  assert.ok(failed.includes('/media/met/1-960.avif answers 200 and is kept for a year'));
  assert.ok(failed.includes('a range request for /media/met/1-960.avif answers 206 with the part'));
  assert.match(checks.find((c) => c.name.startsWith('/media/met/1-960.avif')).detail, /run the Media workflow/);
});

test('a host that does not answer yet is asked again until the wait is over', async (t) => {
  const site = await served(t);
  let calls = 0;
  const flaky = (url, init) => {
    calls += 1;
    if (calls <= 2) return Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }));
    return fetch(url, init);
  };
  let clock = 0;
  const pauses = [];
  const patient = await smoke({ origin: site.origin, waitSeconds: 60, fetch: flaky, now: () => clock, pause: async (ms) => { pauses.push(ms); clock += ms; } });
  assert.equal(patient.ok, true);
  assert.equal(patient.rounds, 3);
  assert.deepEqual(pauses, [15000, 15000]);
  // With no wait, the first failure is final.
  const down = await smoke({ origin: site.origin, fetch: () => Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })) });
  assert.equal(down.ok, false);
  assert.deepEqual(down.checks.map((c) => c.name), ['the host answers']);
  assert.match(down.checks[0].detail, /ENOTFOUND/);
});

test('the smoke test asks only the museum\'s hosts or this machine', async () => {
  for (const origin of ['https://egypt.islam.museum', 'https://uat-egypt.islam.museum', 'http://127.0.0.1:4321', 'http://localhost:8787']) assert.equal(assertOrigin(origin), origin);
  for (const origin of ['https://islam.museum', 'https://example.org', 'http://egypt.islam.museum', 'https://egypt.islam.museum/', 'https://egypt.islam.museum.evil.example', 'https://127.0.0.1:4321', 'http://10.0.0.5:80', 'file:///etc/passwd', 'nonsense']) {
    assert.throws(() => assertOrigin(origin), (error) => error.usage === true, origin);
  }
  let asked = 0;
  await assert.rejects(smoke({ origin: 'https://example.org', fetch: () => { asked += 1; } }), /refusing to test/);
  await assert.rejects(smokeMain(['--origin', 'https://example.org'], { env: {}, log: () => {}, fetch: () => { asked += 1; } }), /refusing to test/);
  await assert.rejects(smokeMain([], { env: {}, log: () => {} }), /--origin is needed/);
  await assert.rejects(smokeMain(['--origin', 'http://127.0.0.1:1', '--robots', 'maybe'], { env: {}, log: () => {} }), /--robots is "allow" or "noindex"/);
  assert.equal(asked, 0);
});

test('the small parsers of the smoke test', () => {
  assert.deepEqual(sampleOf([1, 2, 3], 5), [1, 2, 3]);
  assert.deepEqual(sampleOf(Array.from({ length: 100 }, (_, i) => i), 4), [0, 25, 50, 75]);
  assert.deepEqual(sampleOf([], 4), []);
  assert.equal(sitemapKind('<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="x"><sitemap><loc>a</loc></sitemap></sitemapindex>\n'), 'index');
  assert.equal(sitemapKind('<urlset xmlns="x"><url><loc>a</loc></url></urlset>'), 'urlset');
  assert.equal(sitemapKind('<urlset xmlns="x"><url><loc>a</loc></url>'), null);
  assert.equal(sitemapKind('<!doctype html><html></html>'), null);
  assert.deepEqual(locsOf('<urlset><url><loc> https://egypt.islam.museum/a/ </loc></url><url><loc>https://egypt.islam.museum/b/?x=1&amp;y=2</loc></url></urlset>'), ['https://egypt.islam.museum/a/', 'https://egypt.islam.museum/b/?x=1&y=2']);
});

test('the bucket of the local server never reads a file outside its folders', async (t) => {
  const fx = await makeFixture();
  t.after(fx.remove);
  await writeFile(join(fx.root, 'secret.txt'), 'outside');
  const bucket = folderBucket({ dist: fx.dist, media: fx.media, tiles: fx.tiles });
  for (const key of ['egypt/site/../secret.txt', 'egypt/site/../../secret.txt', 'egypt/media/../secret.txt', 'egypt/media/../dist/index.html', 'egypt/site/_meta/manifest.json', 'egypt/site/_meta/build.json', 'egypt/_meta/manifest.json', 'egypt/other/x', 'school/index.html', 'egypt/site/', 'egypt/site/place']) {
    assert.equal(await bucket.get(key), null, key);
    assert.equal(await bucket.head(key), null, key);
  }
  assert.equal((await bucket.head('egypt/site/index.html')).size, Buffer.byteLength(siteFiles()['index.html']));
  assert.equal(await (await bucket.get('egypt/_meta/redirects.json')).text(), siteFiles()['_meta/redirects.json']);
  // A new build is seen at once.
  const before = (await bucket.head('egypt/site/index.html')).httpEtag;
  await writeFile(join(fx.dist, 'index.html'), 'a newer home page');
  await writeManifest(fx.dist);
  assert.notEqual((await bucket.head('egypt/site/index.html')).httpEtag, before);
});

test('the local server passes /api/graph to a graph service on this machine, and to no other host', async (t) => {
  const graph = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ path: req.url, method: req.method }));
  });
  await new Promise((done) => graph.listen(0, '127.0.0.1', done));
  t.after(() => new Promise((done) => graph.close(done)));
  const site = await served(t, { serverOptions: { graph: `http://127.0.0.1:${graph.address().port}` } });
  const response = await get(site.origin, '/api/graph/neighbours?id=x');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { path: '/api/graph/neighbours?id=x', method: 'GET' });
  await assert.rejects(listen({ dist: site.dist, graph: 'https://example.org' }), /--graph must be a server on this machine/);
});

test('the command starts the server on 127.0.0.1 and refuses a wrong option', async (t) => {
  const fx = await makeFixture();
  t.after(fx.remove);
  const child = spawn(process.execPath, ['tools/dev/serve.mjs', '--dist', fx.dist, '--media', fx.media, '--port', '0', '--quiet'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => child.kill());
  const origin = await new Promise((done, fail) => {
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
      const found = /The museum is at (http:\/\/127\.0\.0\.1:\d+)\//.exec(out);
      if (found) done(found[1]);
    });
    child.on('exit', (code) => fail(new Error(`the server stopped with code ${code}: ${out}`)));
    setTimeout(() => fail(new Error(`the server did not start: ${out}`)), 15000).unref();
  });
  const page = await get(origin, '/place/luxor/');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Luxor/);
  assert.equal((await get(origin, '/media/met/2-960.avif', { headers: { range: 'bytes=0-9' } })).status, 206);
  const bad = spawn(process.execPath, ['tools/dev/serve.mjs', '--dist', fx.dist, '--host', '0.0.0.0'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const code = await new Promise((done) => bad.on('exit', done));
  assert.equal(code, 2);
});

test('a "not found" page of another build, and an old script outside assets/, are found', async (t) => {
  const site = await served(t, { files: { ...siteFiles(), 'games/play.js': 'export const v = 2;\n' } });
  const swap = (path, body) => async (url, init) => {
    const answer = await fetch(url, init);
    if (new URL(url).pathname !== path) return answer;
    await answer.body?.cancel();
    const headers = new Headers(answer.headers);
    headers.delete('content-length');
    return new Response(init?.method === 'HEAD' ? null : body, { status: answer.status, headers });
  };
  const failed = async (options = {}) => (await smoke({ origin: site.origin, dist: site.dist, ...options })).checks.filter((c) => !c.ok).map((c) => `${c.name} ${c.detail}`);
  assert.deepEqual(await failed(), []);
  const other = await failed({ fetch: swap('/no-such-page-smoke-test/', '<!doctype html><title>Another museum</title>') });
  assert.equal(other.length, 1);
  assert.match(other[0], /^the 404 answer is the 404 page of this build .*differ from the built page/);
  const old = await failed({ fetch: swap('/games/play.js', 'export const v = 1;\n') });
  assert.equal(old.length, 1);
  assert.match(old[0], /\/games\/play\.js/);
});
