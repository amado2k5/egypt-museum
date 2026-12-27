// Shared by the tests of the deploy tools and of the site Worker: a small built site on disk, an S3 held in
// memory, and a tar writer. Nothing here is a test; the file name keeps the test runner from running it.
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createS3 } from '../../tools/deploy/lib/s3.mjs';
import { createStore } from '../../tools/deploy/lib/store.mjs';
import { writeManifest } from '../../tools/deploy/manifest.mjs';

const page = (title, body = '') => `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>${title}</title>\n<link rel="stylesheet" href="/assets/site.css">\n</head>\n<body>\n<h1>${title}</h1>\n${body}\n</body>\n</html>\n`;

/** Bytes that are the same on every run: byte i is a simple function of i and the seed. */
export function bytesOf(length, seed = 1) {
  const bytes = Buffer.alloc(length);
  for (let i = 0; i < length; i++) bytes[i] = (i * 31 + seed * 17 + (i >> 8)) & 0xff;
  return bytes;
}

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** The files of the small site, as path -> text or bytes. A test may change the object before it builds. */
export function siteFiles() {
  return {
    'index.html': page('The museum of Egypt', '<p>Home.</p>'),
    '404.html': page('This address is not in the museum', '<p>Nothing is kept here.</p>'),
    'place/aswan/index.html': page('Aswan', '<p>A city at the First Cataract.</p>'),
    'place/luxor/index.html': page('Luxor'),
    'person/hatshepsut/index.html': page('Hatshepsut'),
    'story/the-river/index.html': page('The River'),
    'assets/site.css': 'body { margin: 0; }\n',
    'assets/site.js': 'document.documentElement.dataset.ready = "1";\n',
    'assets/fonts/test-regular.woff2': bytesOf(2048, 3),
    'data/search/as.json': '{"v":1,"names":["Aswan"]}\n',
    'robots.txt': 'User-agent: *\nAllow: /\nContent-Signal: ai-train=yes, search=yes, ai-input=yes\n\nSitemap: https://egypt.islam.museum/sitemap.xml\n',
    'llms.txt': '# egypt.islam.museum\n\nA free, open museum of the whole history of Egypt.\n',
    'sitemap.xml': '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<sitemap><loc>https://egypt.islam.museum/sitemaps/pages-1.xml</loc></sitemap>\n</sitemapindex>\n',
    'sitemaps/pages-1.xml': '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>https://egypt.islam.museum/</loc></url>\n<url><loc>https://egypt.islam.museum/place/aswan/</loc></url>\n<url><loc>https://egypt.islam.museum/place/luxor/</loc></url>\n<url><loc>https://egypt.islam.museum/person/hatshepsut/</loc></url>\n<url><loc>https://egypt.islam.museum/story/the-river/</loc></url>\n</urlset>\n',
    '_meta/redirects.json': '{"v":1,"map":{"/place/syene/":"/place/aswan/"}}\n',
    '_meta/build.json': '{"v":1,"pages":5}\n',
  };
}

/** Writes files (path -> content) under a folder. */
export async function writeTree(dir, files) {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), content);
  }
}

/**
 * A small built site in a new folder: dist/ (with its manifest), media/ and tiles/. Returns the folders and a
 * `remove` function. `files` replaces the default site.
 */
export async function makeFixture({ files = siteFiles(), media = { 'met/1-960.avif': bytesOf(4096, 5), 'met/2-960.avif': bytesOf(3000, 6) }, tiles = { 'egypt.pmtiles': bytesOf(70000, 7) } } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'egypt-fixture-'));
  const dist = join(root, 'dist');
  await writeTree(dist, files);
  await writeTree(join(root, 'media'), media);
  await writeTree(join(root, 'tiles'), tiles);
  const manifest = await writeManifest(dist);
  return { root, dist, media: join(root, 'media'), tiles: join(root, 'tiles'), manifest, remove: () => rm(root, { recursive: true, force: true }) };
}

// ---------------------------------------------------------------------------------------------------------------
// An S3 held in memory, at the level of fetch: it answers the requests that tools/deploy/lib/s3.mjs sends.

const xml = (status, body) => new Response(`<?xml version="1.0" encoding="UTF-8"?>${body}`, { status, headers: { 'content-type': 'application/xml' } });
const s3Error = (status, code) => xml(status, `<Error><Code>${code}</Code><Message>${code}</Message></Error>`);

/**
 * Returns { fetch, objects, ops, classA, failures, uploads }.
 *   objects    Map of "bucket/key" -> { bytes, contentType }
 *   ops        every request, as { op, bucket, key } in the order received
 *   classA     how many of them R2 would bill as Class A
 *   failWhen   a function (op) -> status or 'network' or null, to make some requests fail
 */
export function fakeS3({ buckets = ['islam-museum-uat', 'islam-museum-search'] } = {}) {
  const state = {
    objects: new Map(),
    ops: [],
    classA: 0,
    uploads: new Map(),
    failWhen: null,
    nextUpload: 1,
    async fetch(request) {
      const url = new URL(request.url);
      const [, bucket, ...rest] = url.pathname.split('/');
      const key = rest.map(decodeURIComponent).join('/');
      const id = `${bucket}/${key}`;
      const query = url.searchParams;
      const method = request.method;
      let op = method === 'GET' ? 'get' : method === 'DELETE' ? (query.has('uploadId') ? 'abort' : 'delete') : null;
      if (method === 'PUT') op = query.has('partNumber') ? 'part' : 'put';
      if (method === 'POST') op = query.has('uploads') ? 'create' : query.has('uploadId') ? 'complete' : null;
      const entry = { op, bucket, key };
      state.ops.push(entry);
      const body = request.body ? Buffer.from(await request.arrayBuffer()) : Buffer.alloc(0);
      const planned = state.failWhen?.(entry) ?? null;
      if (planned === 'network') throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
      if (planned) return s3Error(planned, planned >= 500 ? 'InternalError' : 'AccessDenied');
      if (!/^AWS4-HMAC-SHA256 Credential=/.test(request.headers.get('authorization') ?? '')) return s3Error(403, 'AccessDenied');
      if (!buckets.includes(bucket)) return s3Error(404, 'NoSuchBucket');
      const claimed = request.headers.get('x-amz-content-sha256');
      if (claimed && /^[0-9a-f]{64}$/.test(claimed) && claimed !== sha256(body)) return s3Error(400, 'XAmzContentSHA256Mismatch');
      const etag = `"${createHash('md5').update(body).digest('hex')}"`;
      switch (op) {
        case 'get': {
          const found = state.objects.get(id);
          return found ? new Response(found.bytes, { status: 200, headers: { etag: found.etag } }) : s3Error(404, 'NoSuchKey');
        }
        case 'put':
          state.classA += 1;
          state.objects.set(id, { bytes: body, contentType: request.headers.get('content-type'), cacheControl: request.headers.get('cache-control'), etag });
          return new Response(null, { status: 200, headers: { etag } });
        case 'delete':
          state.objects.delete(id);
          return new Response(null, { status: 204 });
        case 'create': {
          state.classA += 1;
          const uploadId = `upload-${state.nextUpload++}`;
          state.uploads.set(uploadId, { id, contentType: request.headers.get('content-type'), parts: new Map() });
          return xml(200, `<InitiateMultipartUploadResult><Bucket>${bucket}</Bucket><Key>${key}</Key><UploadId>${uploadId}</UploadId></InitiateMultipartUploadResult>`);
        }
        case 'part': {
          state.classA += 1;
          const upload = state.uploads.get(query.get('uploadId'));
          if (!upload) return s3Error(404, 'NoSuchUpload');
          upload.parts.set(Number(query.get('partNumber')), { bytes: body, etag });
          return new Response(null, { status: 200, headers: { etag } });
        }
        case 'complete': {
          state.classA += 1;
          const upload = state.uploads.get(query.get('uploadId'));
          if (!upload) return s3Error(404, 'NoSuchUpload');
          const numbers = [...body.toString('utf8').matchAll(/<PartNumber>(\d+)<\/PartNumber>/g)].map((m) => Number(m[1]));
          const bytes = Buffer.concat(numbers.map((n) => upload.parts.get(n).bytes));
          state.objects.set(upload.id, { bytes, contentType: upload.contentType, cacheControl: null, etag: `"multipart-${numbers.length}"` });
          state.uploads.delete(query.get('uploadId'));
          return xml(200, '<CompleteMultipartUploadResult></CompleteMultipartUploadResult>');
        }
        case 'abort':
          state.uploads.delete(query.get('uploadId'));
          return new Response(null, { status: 204 });
        default:
          return s3Error(405, 'MethodNotAllowed');
      }
    },
  };
  state.fetch = state.fetch.bind(state);
  return state;
}

// ---------------------------------------------------------------------------------------------------------------
// A tar writer (the old ustar form), enough to make a media pack in a test.

function tarHeader(name, size, type = '0') {
  const header = Buffer.alloc(512);
  header.write(name, 0, 100, 'utf8');
  header.write('0000644\0', 100, 8, 'ascii');
  header.write('0000000\0', 108, 8, 'ascii');
  header.write('0000000\0', 116, 8, 'ascii');
  header.write(`${size.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii');
  header.write('00000000000\0', 136, 12, 'ascii');
  header.write('        ', 148, 8, 'ascii');
  header.write(type, 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  return header;
}

const padded = (bytes) => [bytes, Buffer.alloc((512 - (bytes.length % 512)) % 512)];

/**
 * A tar of members (name -> bytes), as one Buffer. A name of more than 100 bytes is written the way GNU tar writes
 * it: a member of type L that holds the name, before the member itself.
 */
export function tarOf(members) {
  const blocks = [];
  for (const [name, content] of Object.entries(members)) {
    const bytes = Buffer.from(content);
    if (Buffer.byteLength(name) > 100) {
      const longName = Buffer.from(`${name}\0`);
      blocks.push(tarHeader('././@LongLink', longName.length, 'L'), ...padded(longName));
    }
    blocks.push(tarHeader(name.slice(0, 100), bytes.length), ...padded(bytes));
  }
  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}

// ---------------------------------------------------------------------------------------------------------------
// A store (tools/deploy/lib/store.mjs) over the S3 held in memory. The credentials are test words, not secrets.


export const TEST_ENDPOINT = 'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com';

/** A store that talks to `s3` (a fakeS3). Retries do not wait. */
export function testStore(s3, { bucket = 'islam-museum-uat', attempts = 3, ...storeOptions } = {}) {
  const client = createS3({ endpoint: TEST_ENDPOINT, bucket, accessKeyId: 'test-access-key-id', secretAccessKey: 'test-secret-access-key', fetch: s3.fetch, attempts, backoffMs: 1, pause: async () => {} });
  return createStore(client, storeOptions);
}

/** The JSON of an object of the fake S3, or null. */
export function jsonOf(s3, key, bucket = 'islam-museum-uat') {
  const found = s3.objects.get(`${bucket}/${key}`);
  return found ? JSON.parse(found.bytes.toString('utf8')) : null;
}
