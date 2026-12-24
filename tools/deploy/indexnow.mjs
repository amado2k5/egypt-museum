#!/usr/bin/env node
// Tells IndexNow (Bing, Yandex, Naver, Seznam and others) which pages of the museum changed with a deploy, so that
// search engines learn of new pages at once. The production deploy runs it as its last step.
//
//   node tools/deploy/indexnow.mjs --paths <file> [--dry-run]
//   Environment variable: INDEXNOW_KEY (the Worker serves the same key at /<key>.txt; see workers/site).
//
//   --paths     the file the publisher wrote: one changed page address on each line ("/place/aswan/")
//   --dry-run   print how many addresses would be sent, and contact nothing
//
// What it will and will not do:
//   - It announces pages of https://egypt.islam.museum and of no other host. UAT is never announced.
//   - At most 10,000 addresses go in one request.
//   - The key is never printed: not the key, and not the address of the key file, which contains it.
//   - A failure of IndexNow is reported as a warning and never fails the deploy: the pages are live either way.
//   - "Received" is all it ever reports. Whether and when a search engine reads a page is that engine's decision.
import { existsSync, readFileSync } from 'node:fs';
import { safeSegments } from '../../workers/site/src/route.js';
import { isMain, parseArgs } from './lib/args.mjs';
import { PRODUCTION_ORIGIN } from './lib/environments.mjs';
import { sleep } from './lib/pool.mjs';

export const ENDPOINT = 'https://api.indexnow.org/indexnow';
/** IndexNow accepts up to 10,000 addresses in one request. */
export const BATCH = 10_000;
export const MAX_ATTEMPTS = 6;
/** Right after a deploy IndexNow may need a little time before it can read the key file: it is asked again. */
export const RETRY_MS = 20_000;
const KEY = /^[A-Za-z0-9-]{8,128}$/;

/** The page addresses of a list file, as full addresses of the production host. Anything that is not a safe path is left out. */
export function addressesOf(text, origin = PRODUCTION_ORIGIN) {
  const seen = new Set();
  for (const line of text.split('\n')) {
    const path = line.trim();
    if (path && safeSegments(path)) seen.add(`${origin}${path}`);
  }
  return [...seen];
}

/** The list cut into requests of at most `size` addresses. */
export function batchesOf(list, size = BATCH) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** The body of one IndexNow request. */
export function requestBody({ key, urlList, origin = PRODUCTION_ORIGIN }) {
  return { host: new URL(origin).host, key, keyLocation: `${origin}/${key}.txt`, urlList };
}

/**
 * Sends the addresses. Returns { sent, failed, batches: [{ size, status, ok }] }. It never throws for an answer of
 * IndexNow, and no message it returns or logs contains the key. `fetch` and `pause` are replaced in tests.
 */
export async function submit({ key, addresses, origin = PRODUCTION_ORIGIN, fetch: send = fetch, pause = sleep, log = () => {} }) {
  if (origin !== PRODUCTION_ORIGIN) throw new Error(`IndexNow is for ${PRODUCTION_ORIGIN} only: refusing ${origin} (UAT and every other host are never announced)`);
  if (!KEY.test(key ?? '')) throw new Error('INDEXNOW_KEY is not set, or is not an IndexNow key (8 to 128 letters, digits or dashes)');
  const hide = (text) => String(text).split(key).join('<key>');
  const batches = [];
  let sent = 0;
  let failed = 0;
  for (const [i, urlList] of batchesOf(addresses).entries()) {
    let status = 0;
    let detail = '';
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const response = await send(ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify(requestBody({ key, urlList, origin })),
          signal: AbortSignal.timeout(60_000),
        });
        status = response.status;
        detail = status >= 400 ? hide((await response.text().catch(() => '')).slice(0, 300)) : '';
        await response.body?.cancel().catch(() => {});
      } catch (error) {
        status = 0;
        detail = hide(`no answer (${error.cause?.code ?? error.name})`);
      }
      // 200 and 202 mean received. 403 right after a deploy means the key file was not read yet; 429 and 5xx may
      // pass. Anything else (400, 422) will not change by asking again.
      const again = status === 0 || status === 403 || status === 429 || status >= 500;
      if (!again || attempt === MAX_ATTEMPTS) break;
      log(`batch ${i + 1}: HTTP ${status || 'none'} on attempt ${attempt} of ${MAX_ATTEMPTS}; asking again in ${RETRY_MS / 1000} s`);
      await pause(RETRY_MS);
    }
    const ok = status === 200 || status === 202;
    batches.push({ size: urlList.length, status, ok });
    if (ok) sent += urlList.length;
    else failed += urlList.length;
    log(`batch ${i + 1}: ${urlList.length} addresses, ${ok ? `received (HTTP ${status})` : `NOT received (HTTP ${status || 'none'}${detail ? `: ${detail}` : ''})`}`);
  }
  return { sent, failed, batches };
}

const USAGE = 'usage: node tools/deploy/indexnow.mjs --paths <file> [--dry-run]';

/**
 * The command line. It always returns 0 unless the command itself is wrong: a failure of IndexNow is a warning.
 */
export async function main(argv, { env = process.env, log = console.log, fetch: send = fetch, pause = sleep } = {}) {
  const options = parseArgs(argv, { values: ['paths'], flags: ['dry-run'] });
  if (!options.paths) throw Object.assign(new Error('--paths is needed'), { usage: true });
  if (!existsSync(options.paths)) {
    log(`::warning::IndexNow: ${options.paths} is not there, so nothing is announced.`);
    return 0;
  }
  const addresses = addressesOf(readFileSync(options.paths, 'utf8'));
  if (addresses.length === 0) {
    log('IndexNow: no page address changed, so nothing is announced.');
    return 0;
  }
  if (options['dry-run']) {
    log(`IndexNow (dry run): ${addresses.length} addresses of ${PRODUCTION_ORIGIN} would be sent in ${batchesOf(addresses).length} request(s). Nothing was sent.`);
    return 0;
  }
  try {
    const result = await submit({ key: env.INDEXNOW_KEY, addresses, fetch: send, pause, log });
    if (result.failed) log(`::warning::IndexNow received ${result.sent} of ${addresses.length} addresses; ${result.failed} were not received. The pages are live; the next deploy announces what changes then.`);
    else log(`IndexNow received ${result.sent} addresses of ${PRODUCTION_ORIGIN}. Receiving is not indexing: when a search engine reads a page is its own decision.`);
  } catch (error) {
    const key = env.INDEXNOW_KEY;
    log(`::warning::IndexNow: ${key ? String(error.message).split(key).join('<key>') : error.message}`);
  }
  return 0;
}

if (isMain(import.meta.url)) {
  try {
    process.exit(await main(process.argv.slice(2)));
  } catch (error) {
    console.error(error.usage ? `${error.message}\n${USAGE}` : `::warning::IndexNow: ${error.message}`);
    process.exit(error.usage ? 2 : 0);
  }
}
