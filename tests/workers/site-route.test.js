// The pure rules of the site Worker: which object answers a path, and with which headers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CONTENT_TYPES, EDGE_SECONDS, FILE_CSP, IMMUTABLE, MAX_PATH, NO_CACHE, PAGE_CSP, PERMISSIONS_POLICY, YEAR_SECONDS,
  cachePolicy, contentType, etagMatches, indexNowKey, indexingAllowed, isServableFile, isShadowed, kindOf, parseRange,
  parseRedirects, redirectFor, resolve, safeSegments, securityHeaders,
} from '../../workers/site/src/route.js';

test('a page address is the index.html of its folder', () => {
  assert.deepEqual(resolve('/'), { type: 'object', key: 'egypt/site/index.html', kind: 'page' });
  assert.deepEqual(resolve('/place/aswan/'), { type: 'object', key: 'egypt/site/place/aswan/index.html', kind: 'page' });
});

test('a name with no dot and no final slash is a folder to look for', () => {
  assert.deepEqual(resolve('/place/aswan'), { type: 'folder', key: 'egypt/site/place/aswan/index.html', location: '/place/aswan/' });
  assert.deepEqual(resolve('/about'), { type: 'folder', key: 'egypt/site/about/index.html', location: '/about/' });
});

test('files of the site keep their path, and their kind follows from it', () => {
  assert.deepEqual(resolve('/assets/site.css'), { type: 'object', key: 'egypt/site/assets/site.css', kind: 'asset' });
  assert.deepEqual(resolve('/assets/atlas.js'), { type: 'object', key: 'egypt/site/assets/atlas.js', kind: 'asset' });
  assert.deepEqual(resolve('/assets/fonts/latin.woff2'), { type: 'object', key: 'egypt/site/assets/fonts/latin.woff2', kind: 'font' });
  assert.deepEqual(resolve('/data/search/as.json'), { type: 'object', key: 'egypt/site/data/search/as.json', kind: 'data' });
  assert.deepEqual(resolve('/robots.txt'), { type: 'object', key: 'egypt/site/robots.txt', kind: 'feed' });
  assert.deepEqual(resolve('/sitemap.xml'), { type: 'object', key: 'egypt/site/sitemap.xml', kind: 'feed' });
  assert.deepEqual(resolve('/sitemaps/pages-1.xml'), { type: 'object', key: 'egypt/site/sitemaps/pages-1.xml', kind: 'feed' });
  assert.deepEqual(resolve('/llms.txt'), { type: 'object', key: 'egypt/site/llms.txt', kind: 'feed' });
  assert.deepEqual(resolve('/.well-known/security.txt'), { type: 'object', key: 'egypt/site/.well-known/security.txt', kind: 'data' });
});

test('media and tiles come from their own folders, never from the site', () => {
  assert.deepEqual(resolve('/media/met/546454-960.avif'), { type: 'object', key: 'egypt/media/met/546454-960.avif', kind: 'media' });
  assert.deepEqual(resolve('/tiles/egypt.pmtiles'), { type: 'object', key: 'egypt/tiles/egypt.pmtiles', kind: 'tiles' });
  assert.deepEqual(resolve('/media/'), { type: 'missing' });
  assert.deepEqual(resolve('/media'), { type: 'missing' });
  assert.deepEqual(resolve('/media/met/'), { type: 'missing' });
  assert.deepEqual(resolve('/tiles/'), { type: 'missing' });
});

test('the deploy notes are never served', () => {
  for (const path of ['/_meta/', '/_meta', '/_meta/manifest.json', '/_meta/redirects.json', '/_meta/deploys/x.json']) {
    assert.deepEqual(resolve(path), { type: 'missing' }, path);
  }
});

test('the graph service has its own address', () => {
  assert.deepEqual(resolve('/api/graph/neighbours'), { type: 'graph' });
  assert.deepEqual(resolve('/api/graph/'), { type: 'graph' });
  assert.deepEqual(resolve('/api/graph'), { type: 'graph' });
  // Only /api/graph: another /api/ address is an ordinary address of the site.
  assert.equal(resolve('/api/other/').type, 'object');
});

test('a page has one address: index.html redirects to the folder, 404.html is not an address', () => {
  assert.deepEqual(resolve('/index.html'), { type: 'redirect', location: '/' });
  assert.deepEqual(resolve('/place/aswan/index.html'), { type: 'redirect', location: '/place/aswan/' });
  assert.deepEqual(resolve('/404.html'), { type: 'missing' });
});

test('a path that could leave the folder or name a hidden file is refused', () => {
  const refused = [
    '/../secret', '/place/../../x', '/place/./x', '//evil.example/', '/place//aswan/', '/.env', '/.git/config',
    '/place/.hidden', '/a b', '/a%2e%2e/b', '/a\\b', '/a:b', '/a?b', '/a#b', '/é', '/a\u0000b', '', 'place/aswan/',
    `/${'a'.repeat(MAX_PATH)}`,
  ];
  for (const path of refused) {
    assert.equal(safeSegments(path), null, JSON.stringify(path));
    assert.deepEqual(resolve(path), { type: 'missing' }, JSON.stringify(path));
  }
  assert.equal(safeSegments(undefined), null);
  assert.deepEqual(safeSegments('/place/aswan/'), ['place', 'aswan', '']);
  // The one dot folder is /.well-known/, and only at the top.
  assert.deepEqual(safeSegments('/.well-known/security.txt'), ['.well-known', 'security.txt']);
  assert.equal(safeSegments('/x/.well-known/a'), null);
});

test('a key made by resolve is always inside egypt/', () => {
  const paths = ['/', '/a', '/a/', '/a.b', '/media/x.avif', '/tiles/x.pmtiles', '/assets/fonts/x.woff2', '/x/y/z/index.html', '/~a/_b/-c.d'];
  for (const path of paths) {
    const target = resolve(path);
    if (target.key) {
      assert.ok(target.key.startsWith('egypt/'), `${path} -> ${target.key}`);
      assert.ok(!target.key.includes('..') && !target.key.includes('//'), target.key);
      assert.ok(!target.key.startsWith('egypt/_meta/'), target.key);
    }
  }
});

test('a servable file name is what the host can serve', () => {
  for (const path of ['index.html', 'place/aswan/index.html', 'assets/site.css', '.well-known/security.txt', 'a~b/c_d-e.f']) assert.equal(isServableFile(path), true, path);
  for (const path of ['', 'a/', '/a', 'a//b', '../a', 'a/../b', '.env', 'a/.b', 'a b.html', 'é.html', 'a%20b', 'a\\b']) assert.equal(isServableFile(path), false, JSON.stringify(path));
  assert.equal(isServableFile(null), false);
});

test('a file of the build under a reserved address is shadowed', () => {
  for (const path of ['_meta/x.json', 'media/a.avif', 'tiles/a.pmtiles', 'api/graph/x.json']) assert.equal(isShadowed(path), true, path);
  for (const path of ['index.html', 'api/other.json', 'mediatheque/index.html', 'place/media/index.html']) assert.equal(isShadowed(path), false, path);
});

test('the kind of a file', () => {
  assert.equal(kindOf('index.html'), 'page');
  assert.equal(kindOf('404.html'), 'page');
  assert.equal(kindOf('assets/site.css'), 'asset');
  assert.equal(kindOf('assets/fonts/a.woff2'), 'font');
  assert.equal(kindOf('sitemaps/a.xml'), 'feed');
  assert.equal(kindOf('robots.txt'), 'feed');
  assert.equal(kindOf('data/notes.txt'), 'data');
  assert.equal(kindOf('data/a.json'), 'data');
  assert.equal(kindOf('pagefind/pagefind.js'), 'data');
});

test('the content type comes from the name', () => {
  assert.equal(contentType('egypt/site/index.html'), 'text/html; charset=utf-8');
  assert.equal(contentType('a/site.css'), 'text/css; charset=utf-8');
  assert.equal(contentType('a/site.js'), 'text/javascript; charset=utf-8');
  assert.equal(contentType('a/x.JSON'), 'application/json; charset=utf-8');
  assert.equal(contentType('sitemap.xml'), 'application/xml; charset=utf-8');
  assert.equal(contentType('robots.txt'), 'text/plain; charset=utf-8');
  assert.equal(contentType('a.woff2'), 'font/woff2');
  assert.equal(contentType('a.avif'), 'image/avif');
  assert.equal(contentType('a.webp'), 'image/webp');
  assert.equal(contentType('a.svg'), 'image/svg+xml');
  assert.equal(contentType('a.pmtiles'), 'application/vnd.pmtiles');
  assert.equal(contentType('a.wasm'), 'application/wasm');
  assert.equal(contentType('a.glb'), 'model/gltf-binary');
  assert.equal(contentType('a.mp3'), 'audio/mpeg');
  assert.equal(contentType('media/film/a.mp4'), 'video/mp4');
  assert.equal(contentType('media/sound/a.m4a'), 'audio/mp4');
  assert.equal(contentType('site/assets/captions/a.en.vtt'), 'text/vtt; charset=utf-8');
  // An unknown ending, or none, is never a page.
  assert.equal(contentType('a.unknown'), 'application/octet-stream');
  assert.equal(contentType('folder.d/file'), 'application/octet-stream');
  assert.equal(contentType('pagefind/pagefind.pf_meta'), 'application/octet-stream');
  for (const [ending, type] of Object.entries(CONTENT_TYPES)) {
    assert.match(ending, /^\.[a-z0-9]+$/);
    // Every text type says that it is UTF-8. (An SVG picture names its own encoding, as XML does.)
    if (type.startsWith('text/') || /^application\/([a-z+-]*json|xml|x-ndjson)/.test(type)) assert.match(type, /; charset=utf-8$/, ending);
  }
});

test('the cache policy of each kind', () => {
  for (const kind of ['page', 'asset', 'data']) assert.deepEqual(cachePolicy(kind), { cacheControl: NO_CACHE, edgeSeconds: EDGE_SECONDS, ranges: false }, kind);
  assert.equal(EDGE_SECONDS, 300);
  assert.deepEqual(cachePolicy('feed'), { cacheControl: NO_CACHE, edgeSeconds: 0, ranges: false });
  assert.deepEqual(cachePolicy('font'), { cacheControl: IMMUTABLE, edgeSeconds: YEAR_SECONDS, ranges: false });
  assert.deepEqual(cachePolicy('media'), { cacheControl: IMMUTABLE, edgeSeconds: YEAR_SECONDS, ranges: true });
  assert.deepEqual(cachePolicy('tiles'), { cacheControl: IMMUTABLE, edgeSeconds: YEAR_SECONDS, ranges: true });
  assert.equal(IMMUTABLE, 'public, max-age=31536000, immutable');
});

test('an ETag matches whether or not a cache marked it weak', () => {
  assert.equal(etagMatches('"abc"', '"abc"'), true);
  assert.equal(etagMatches('W/"abc"', '"abc"'), true);
  assert.equal(etagMatches('"abc"', 'W/"abc"'), true);
  assert.equal(etagMatches('"x", "abc"', '"abc"'), true);
  assert.equal(etagMatches('*', '"abc"'), true);
  assert.equal(etagMatches('"abd"', '"abc"'), false);
  assert.equal(etagMatches(null, '"abc"'), false);
  assert.equal(etagMatches('"abc"', null), false);
});

test('a range is one part of the file', () => {
  assert.deepEqual(parseRange('bytes=0-99', 1000), { offset: 0, length: 100 });
  assert.deepEqual(parseRange('bytes=900-', 1000), { offset: 900, length: 100 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { offset: 900, length: 100 });
  assert.deepEqual(parseRange('bytes=-5000', 1000), { offset: 0, length: 1000 });
  assert.deepEqual(parseRange('bytes=990-2000', 1000), { offset: 990, length: 10 });
  assert.deepEqual(parseRange('bytes=0-0', 1000), { offset: 0, length: 1 });
  assert.deepEqual(parseRange(' bytes=5-9 ', 1000), { offset: 5, length: 5 });
});

test('a range outside the file is invalid, and what is not one range is ignored', () => {
  assert.equal(parseRange('bytes=1000-', 1000), 'invalid');
  assert.equal(parseRange('bytes=1000-1001', 1000), 'invalid');
  assert.equal(parseRange('bytes=5-4', 1000), 'invalid');
  assert.equal(parseRange('bytes=-0', 1000), 'invalid');
  assert.equal(parseRange('bytes=0-', 0), 'invalid');
  assert.equal(parseRange('bytes=-5', 0), 'invalid');
  assert.equal(parseRange(null, 1000), null);
  assert.equal(parseRange('bytes=-', 1000), null);
  assert.equal(parseRange('bytes=0-1,5-9', 1000), null);
  assert.equal(parseRange('items=0-1', 1000), null);
  assert.equal(parseRange('bytes=a-b', 1000), null);
});

test('the redirect table keeps only safe paths of this host', () => {
  const map = parseRedirects(JSON.stringify({
    v: 1,
    map: {
      '/place/syene/': '/place/aswan/',
      '/x/': 'https://evil.example/',
      '/y/': '//evil.example/',
      '/z/': '/a b/',
      'no-slash': '/place/aswan/',
      '/same/': '/same/',
      '/n/': 7,
    },
  }));
  assert.deepEqual([...map], [['/place/syene/', '/place/aswan/']]);
  assert.equal(parseRedirects('not json'), null);
  assert.equal(parseRedirects('{"v":2,"map":{}}'), null);
  assert.equal(parseRedirects('{"v":1,"map":[]}'), null);
  assert.equal(parseRedirects('{"v":1}'), null);
  assert.equal(parseRedirects('null'), null);
  assert.equal(parseRedirects('{"v":1,"map":{}}').size, 0);
});

test('a former address is found with and without its final slash', () => {
  const map = new Map([['/place/syene/', '/place/aswan/'], ['/old', '/new/']]);
  assert.equal(redirectFor(map, '/place/syene/'), '/place/aswan/');
  assert.equal(redirectFor(map, '/place/syene'), '/place/aswan/');
  assert.equal(redirectFor(map, '/old/'), '/new/');
  assert.equal(redirectFor(map, '/old'), '/new/');
  assert.equal(redirectFor(map, '/other/'), null);
  assert.equal(redirectFor(null, '/old'), null);
});

test('search engines are let in only when ROBOTS is exactly "allow"', () => {
  assert.equal(indexingAllowed({ ROBOTS: 'allow' }), true);
  for (const value of ['Allow', 'allow ', ' allow', 'true', 'yes', '1', '', 'noindex', undefined, null, true]) assert.equal(indexingAllowed({ ROBOTS: value }), false, String(value));
  assert.equal(indexingAllowed({}), false);
  assert.equal(indexingAllowed(undefined), false);
});

test('the headers of every answer', () => {
  const open = securityHeaders({ open: true, html: true });
  assert.equal(open['x-robots-tag'], 'all');
  assert.equal(open['content-signal'], 'ai-train=yes, search=yes, ai-input=yes');
  assert.equal(open['x-content-type-options'], 'nosniff');
  assert.equal(open['referrer-policy'], 'strict-origin-when-cross-origin');
  assert.equal(open['content-security-policy'], PAGE_CSP);
  assert.equal(open['permissions-policy'], PERMISSIONS_POLICY);
  const closed = securityHeaders({ open: false });
  assert.equal(closed['x-robots-tag'], 'noindex, nofollow');
  assert.equal('content-signal' in closed, false);
  assert.equal(closed['content-security-policy'], FILE_CSP);
  // With nothing said, the answer is the closed one.
  assert.equal(securityHeaders()['x-robots-tag'], 'noindex, nofollow');
});

test('the policy of a page allows this host only, and no inline script or style', () => {
  const directives = Object.fromEntries(PAGE_CSP.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));
  assert.deepEqual(directives['default-src'], ["'none'"]);
  assert.deepEqual(directives['script-src'], ["'self'"]);
  assert.deepEqual(directives['worker-src'], ["'none'"]);
  assert.deepEqual(directives['style-src'], ["'self'"]);
  assert.deepEqual(directives['img-src'], ["'self'", 'data:', 'blob:']);
  assert.deepEqual(directives['connect-src'], ["'self'"]);
  assert.deepEqual(directives['font-src'], ["'self'"]);
  assert.deepEqual(directives['frame-ancestors'], ["'none'"]);
  assert.deepEqual(directives['base-uri'], ["'none'"]);
  assert.ok(!PAGE_CSP.includes("'unsafe-inline'"));
  assert.ok(!PAGE_CSP.includes('unsafe-eval'));
  assert.ok(!/https?:/.test(PAGE_CSP), 'no other host is named');
  assert.ok(!PAGE_CSP.includes('*'));
  // A file that is not a page runs no script at all.
  assert.match(FILE_CSP, /^default-src 'none'/);
  assert.ok(!FILE_CSP.includes('script-src'));
});

test('the permissions policy switches every feature off', () => {
  const features = PERMISSIONS_POLICY.split(', ');
  assert.ok(features.length >= 15);
  for (const feature of features) assert.match(feature, /^[a-z-]+=\(\)$/);
  for (const name of ['camera', 'microphone', 'geolocation', 'payment', 'usb']) assert.ok(features.includes(`${name}=()`), name);
});

test('the IndexNow key is used only when it looks like a key', () => {
  assert.equal(indexNowKey({ INDEXNOW_KEY: 'abcdef0123456789abcdef0123456789' }), 'abcdef0123456789abcdef0123456789');
  assert.equal(indexNowKey({ INDEXNOW_KEY: 'short' }), null);
  assert.equal(indexNowKey({ INDEXNOW_KEY: 'has/slash-in-the-key' }), null);
  assert.equal(indexNowKey({ INDEXNOW_KEY: '../../etc/passwd' }), null);
  assert.equal(indexNowKey({ INDEXNOW_KEY: '' }), null);
  assert.equal(indexNowKey({}), null);
  assert.equal(indexNowKey(undefined), null);
});
