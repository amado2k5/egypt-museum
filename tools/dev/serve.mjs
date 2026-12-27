#!/usr/bin/env node
// The museum on this machine. It runs the same Worker code as production (workers/site/src/) against a
// stand-in bucket that reads folders on disk, so headers, redirects, the 404 page and range requests are the ones
// a visitor of egypt.islam.museum gets. It listens on 127.0.0.1 only.
//
//   node tools/dev/serve.mjs --dist dist --port 4321 [--media <folder>] [--tiles <folder>]
//        [--robots allow|noindex] [--indexnow-key <key>] [--graph <origin>] [--quiet]
//
//   --dist     the build output; it stands for egypt/site/ (and dist/_meta/redirects.json for the redirect table)
//   --media    a folder that stands for egypt/media/ (so /media/met/1-960.avif is <folder>/met/1-960.avif)
//   --tiles    a folder that stands for egypt/tiles/
//   --robots   the Worker's ROBOTS variable: "allow" (the default, as production) or "noindex" (as UAT)
//   --graph    the origin of a graph service on this machine (for example http://127.0.0.1:8787); without it
//              /api/graph/* answers 503, and the explorer says that the graph service is resting
//
// What differs from production, and why:
//   - There is no edge cache, so a new build is seen at once. In production a page can be five minutes old.
//   - What the Worker remembers between requests (the redirect table, the 404 page) is forgotten before every
//     request, for the same reason.
//   - Cloudflare compresses text on the way out; this server does not.
import { existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { forget } from '../../workers/site/src/handler.js';
import worker from '../../workers/site/src/index.js';
import { isMain, parseArgs } from '../deploy/lib/args.mjs';
import { folderBucket } from './bucket.mjs';

const isLoopback = (url) => url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);

/** A stand-in for the service binding to the graph Worker: the same request, sent to a server on this machine. */
function graphBinding(origin) {
  const base = new URL(origin);
  if (!isLoopback(base)) throw new Error(`--graph must be a server on this machine, not ${origin}`);
  return {
    fetch(request) {
      const url = new URL(request.url);
      return fetch(new URL(`${url.pathname}${url.search}`, base), { method: request.method, headers: request.headers });
    },
  };
}

/**
 * The server, not yet listening. `bucket` replaces the folders (for tests); `remember` keeps the Worker's memory
 * between requests, as production does.
 */
export function createDevServer({ dist, media = null, tiles = null, robots = 'allow', indexNowKey = '', graph = null, bucket = null, remember = false, log = null } = {}) {
  const env = { SITE_BUCKET: bucket ?? folderBucket({ dist, media, tiles }), ROBOTS: robots };
  if (indexNowKey) env.INDEXNOW_KEY = indexNowKey;
  if (graph) env.GRAPH = graphBinding(graph);
  const pending = new Set();
  const ctx = {
    waitUntil(promise) {
      const tracked = Promise.resolve(promise).catch(() => {}).finally(() => pending.delete(tracked));
      pending.add(tracked);
    },
    passThroughOnException() {},
  };
  return createServer(async (req, res) => {
    try {
      if (!remember) forget();
      const body = req.method === 'GET' || req.method === 'HEAD' ? {} : { body: Readable.toWeb(req), duplex: 'half' };
      const request = new Request(`http://${req.headers.host ?? '127.0.0.1'}${req.url}`, { method: req.method, headers: req.headers, ...body });
      const response = await worker.fetch(request, env, ctx);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body && req.method !== 'HEAD') await pipeline(Readable.fromWeb(response.body), res);
      else res.end();
      log?.(`${response.status} ${req.method} ${req.url}`);
    } catch (error) {
      // An address that is not an address, or a reader that went away.
      if (!res.headersSent) res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(res.writableEnded ? undefined : 'Bad request\n');
      log?.(`400 ${req.method} ${req.url} (${error.message})`);
    }
  });
}

/** Starts the server on 127.0.0.1 and resolves with { server, origin, close }. Port 0 asks for any free port. */
export function listen(options = {}) {
  return new Promise((done, fail) => {
    const server = createDevServer(options);
    server.once('error', fail);
    server.listen(options.port ?? 0, '127.0.0.1', () => {
      const origin = `http://127.0.0.1:${server.address().port}`;
      done({ server, origin, close: () => new Promise((closed) => { server.closeAllConnections?.(); server.close(() => closed()); }) });
    });
  });
}

const USAGE = 'usage: node tools/dev/serve.mjs --dist <folder> [--port 4321] [--media <folder>] [--tiles <folder>] [--robots allow|noindex] [--indexnow-key <key>] [--graph <origin>] [--quiet]';

if (isMain(import.meta.url)) {
  try {
    const options = parseArgs(process.argv.slice(2), { values: ['dist', 'port', 'media', 'tiles', 'robots', 'indexnow-key', 'graph'], flags: ['quiet'] });
    const dist = options.dist ?? 'dist';
    for (const [name, dir] of [['dist', dist], ['media', options.media], ['tiles', options.tiles]]) {
      if (dir && !(existsSync(dir) && statSync(dir).isDirectory())) throw new Error(`--${name}: "${dir}" is not a folder`);
    }
    const robots = options.robots ?? 'allow';
    if (!['allow', 'noindex'].includes(robots)) throw new Error('--robots is "allow" or "noindex"');
    const port = Number(options.port ?? 4321);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('--port is a number from 0 to 65535');
    const { origin } = await listen({
      dist, media: options.media ?? null, tiles: options.tiles ?? null, robots, port,
      indexNowKey: options['indexnow-key'] ?? '', graph: options.graph ?? null,
      log: options.quiet ? null : (line) => console.log(line),
    });
    console.log(`The museum is at ${origin}/ (from ${resolve(dist)}; indexing: ${robots}). Stop with Ctrl+C.`);
  } catch (error) {
    console.error(`${error.message}\n${USAGE}`);
    process.exit(2);
  }
}
