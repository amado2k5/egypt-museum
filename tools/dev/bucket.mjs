// Stand-ins for an R2 bucket binding, for the local server and for the tests. They implement only what the site
// Worker uses: get(key, { range: { offset, length } }) and head(key). An object has the fields of an R2 object that
// the Worker reads: size, httpEtag, body, text(), arrayBuffer(). The ETag is the MD5 of the bytes in quotes, as R2
// gives it for an object written in one request.
import { createHash } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { MEDIA_PREFIX, META_PREFIX, SITE_PREFIX, TILES_PREFIX } from '../../workers/site/src/route.js';

const etagOf = (bytes) => `"${createHash('md5').update(bytes).digest('hex')}"`;

function objectOf(key, bytes, range) {
  const part = range ? bytes.subarray(range.offset, range.offset + range.length) : bytes;
  const copy = () => new Uint8Array(part).buffer;
  return {
    key,
    size: bytes.length,
    httpEtag: etagOf(bytes),
    range: range ?? { offset: 0, length: bytes.length },
    body: new Blob([part]).stream(),
    arrayBuffer: async () => copy(),
    text: async () => Buffer.from(part).toString('utf8'),
    json: async () => JSON.parse(Buffer.from(part).toString('utf8')),
  };
}

/**
 * A bucket held in memory: a Map (or plain object) of key to string or bytes. `reads` records every call, so a
 * test can count the reads of the bucket. Set `failing` to make every read throw.
 */
export function memoryBucket(initial = {}) {
  const objects = initial instanceof Map ? initial : new Map(Object.entries(initial));
  const bytesOf = (key) => (objects.has(key) ? Buffer.from(objects.get(key)) : null);
  return {
    objects,
    reads: [],
    failing: false,
    async get(key, options) {
      this.reads.push(`get ${key}`);
      if (this.failing) throw new Error('the bucket cannot be read');
      const bytes = bytesOf(key);
      return bytes ? objectOf(key, bytes, options?.range) : null;
    },
    async head(key) {
      this.reads.push(`head ${key}`);
      if (this.failing) throw new Error('the bucket cannot be read');
      const bytes = bytesOf(key);
      return bytes ? { key, size: bytes.length, httpEtag: etagOf(bytes) } : null;
    },
  };
}

/**
 * A bucket that is folders on disk, laid out as the deploy lays out the real one:
 *   egypt/site/<path>            <dist>/<path>          (never <dist>/_meta/)
 *   egypt/_meta/redirects.json   <dist>/_meta/redirects.json
 *   egypt/media/<path>           <media>/<path>         (when a media folder is given)
 *   egypt/tiles/<path>           <tiles>/<path>         (when a tiles folder is given)
 * A file is read from disk on every call, so a new build is seen at once.
 */
export function folderBucket({ dist, media = null, tiles = null }) {
  const roots = [
    [SITE_PREFIX, dist],
    [MEDIA_PREFIX, media],
    [TILES_PREFIX, tiles],
  ].filter(([, dir]) => dir).map(([prefix, dir]) => [prefix, resolve(dir)]);
  const etags = new Map();

  /** The file that holds a key, or null. A key can never name a file outside its folder. */
  function fileOf(key) {
    let file = null;
    if (key === `${META_PREFIX}redirects.json`) file = resolve(dist, '_meta', 'redirects.json');
    else {
      for (const [prefix, root] of roots) {
        if (!key.startsWith(prefix)) continue;
        const rest = key.slice(prefix.length);
        // The build's own notes are not part of the site.
        if (prefix === SITE_PREFIX && (rest === '_meta' || rest.startsWith('_meta/'))) return null;
        const candidate = resolve(root, rest);
        if (candidate !== root && candidate.startsWith(root + sep)) file = candidate;
        break;
      }
    }
    if (!file) return null;
    try {
      const stat = statSync(file);
      return stat.isFile() ? { file, size: stat.size, stamp: `${stat.size}:${stat.mtimeMs}` } : null;
    } catch {
      return null;
    }
  }

  /** The MD5 of a file, read once for each version of the file. */
  async function etagFor({ file, stamp }) {
    const known = etags.get(file);
    if (known?.stamp === stamp) return known.etag;
    const hash = createHash('md5');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    const etag = `"${hash.digest('hex')}"`;
    etags.set(file, { stamp, etag });
    return etag;
  }

  return {
    async get(key, options) {
      const found = fileOf(key);
      if (!found) return null;
      const httpEtag = await etagFor(found);
      const range = options?.range ?? { offset: 0, length: found.size };
      const read = async () => {
        if (range.length === 0) return Buffer.alloc(0);
        if (range.offset === 0 && range.length === found.size) return readFile(found.file);
        const chunks = [];
        for await (const chunk of createReadStream(found.file, { start: range.offset, end: range.offset + range.length - 1 })) chunks.push(chunk);
        return Buffer.concat(chunks);
      };
      return {
        key,
        size: found.size,
        httpEtag,
        range,
        get body() {
          if (range.length === 0) return new Blob([]).stream();
          return Readable.toWeb(createReadStream(found.file, { start: range.offset, end: range.offset + range.length - 1 }));
        },
        arrayBuffer: async () => new Uint8Array(await read()).buffer,
        text: async () => (await read()).toString('utf8'),
        json: async () => JSON.parse((await read()).toString('utf8')),
      };
    },
    async head(key) {
      const found = fileOf(key);
      return found ? { key, size: found.size, httpEtag: await etagFor(found) } : null;
    },
  };
}
