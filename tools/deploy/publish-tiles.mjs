#!/usr/bin/env node
// Publishes the land under the atlas to R2: the PMTiles archives that /places/atlas/ reads with range requests.
// The archives are too large for git (30 and 55 MB). They are assets of the release "media-packs" of this
// repository, next to the media packs, but each one is a file of its own: no tar, no member. The list of them, with
// size and SHA-256, is in git: derived/tiles/tiles.json (tools/maps/tile-list.mjs writes it).
// Run only by .github/workflows/media.yml, which the founder starts; the deploy workflows run it with
// --require-complete, which writes nothing. The tests use an S3 held in memory.
//
//   node tools/deploy/publish-tiles.mjs --environment <production|uat> [--list derived/tiles/tiles.json]
//        [--plan-only] [--require-complete] [--max-writes 20000] [--commit <sha>] [--time <ISO time>]
//   Environment variables: CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY.
//
// What it does, in order: reads the list and, from the bucket, egypt/_meta/tiles-manifest.json (one read); finds the
// archives that are not there; prints the plan; downloads each of them, checks its size and its SHA-256, and uploads
// it to egypt/tiles/<name>; saves the manifest of the tiles last. It never deletes.
//
// A name never means other bytes. A browser keeps the parts of an archive for a year, and an archive is read by
// position: old and new parts of two archives with one name would mix on the visitor's map. So the tool refuses a
// changed archive under a name that the bucket has already. The new archive gets a new name, in the list and in
// site/templates/atlas.ts.
import { appendFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { META_PREFIX, TILES_PREFIX, contentType } from '../../workers/site/src/route.js';
import { isMain, parseArgs, wholeNumber } from './lib/args.mjs';
import { environment } from './lib/environments.mjs';
import { assertKey } from './lib/guard.mjs';
import { createS3, r2Endpoint } from './lib/s3.mjs';
import { classAOf, createStore } from './lib/store.mjs';
import { byCodeUnit } from './manifest.mjs';
import { hashOf, releaseDownloader } from './publish-media.mjs';
import { CLASS_A_DOLLARS_PER_MILLION } from './publish.mjs';

export const TILES_MANIFEST_KEY = `${META_PREFIX}tiles-manifest.json`;
/** Where the list is, unless --list says otherwise. */
export const TILES_LIST = 'derived/tiles/tiles.json';
const HEX64 = /^[0-9a-f]{64}$/;
const ARCHIVE_NAME = /^[a-z0-9][a-z0-9-]{0,80}\.pmtiles$/;

/** The key of an archive in the bucket: egypt/tiles/<name>, and nothing else. */
export function tileKey(name) {
  if (typeof name !== 'string' || !ARCHIVE_NAME.test(name)) throw new Error(`refusing "${name}": an archive is named <lower-case letters, digits and dashes>.pmtiles`);
  return assertKey(`${TILES_PREFIX}${name}`);
}

/** Checks a parsed list and returns its archives as [{ name, sha256, bytes }], in the order of their names. */
export function parseTileList(value, where = TILES_LIST) {
  if (value?.v !== 1 || !Array.isArray(value.archives) || value.archives.length === 0) throw new Error(`${where} is not {"v":1,"archives":[...]} with at least one archive`);
  const seen = new Set();
  const archives = value.archives.map((a) => {
    if (!a || !HEX64.test(a.sha256 ?? '') || !Number.isSafeInteger(a.bytes) || a.bytes <= 0) throw new Error(`${where}: an archive is {"name":"<name>.pmtiles","sha256":"<hex>","bytes":N}, got ${JSON.stringify(a)}`);
    tileKey(a.name);
    if (seen.has(a.name)) throw new Error(`${where} names ${a.name} twice`);
    seen.add(a.name);
    return { name: a.name, sha256: a.sha256, bytes: a.bytes };
  });
  return archives.sort((a, b) => byCodeUnit(a.name, b.name));
}

export async function loadTileList(file = TILES_LIST) {
  let value;
  try {
    value = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file} cannot be read as JSON (${error.code ?? error.name})`);
  }
  return parseTileList(value, file);
}

/** What to upload (pure). `live` is the manifest of the tiles in the bucket ({ files: { name: { h, n } } }) or null. */
export function makeTilePlan({ archives, live = null, classA = classAOf }) {
  const held = live?.files ?? {};
  const missing = archives.filter((a) => !Object.hasOwn(held, a.name));
  const changed = archives.filter((a) => Object.hasOwn(held, a.name) && held[a.name].h !== a.sha256);
  const names = new Set(archives.map((a) => a.name));
  const classAOps = missing.length ? missing.reduce((sum, a) => sum + classA(a.bytes), 0) + 1 : 0;
  return {
    archives, missing, changed,
    held: archives.length - missing.length - changed.length,
    extra: Object.keys(held).filter((name) => !names.has(name)).sort(byCodeUnit),
    bytes: missing.reduce((sum, a) => sum + a.bytes, 0),
    classA: classAOps,
    dollars: (classAOps / 1e6) * CLASS_A_DOLLARS_PER_MILLION,
  };
}

const megabytes = (n) => `${(n / 1048576).toFixed(2)} MB`;

export function formatTilePlan(plan, { environmentName, bucket } = {}) {
  const lines = [`Tiles plan for ${environmentName} (bucket ${bucket}, folder ${TILES_PREFIX})`];
  for (const a of plan.archives) {
    const state = plan.missing.includes(a) ? 'to upload' : plan.changed.includes(a) ? 'CHANGED under the same name' : 'in the bucket';
    lines.push(`  ${a.name.padEnd(24)} ${megabytes(a.bytes).padStart(10)}  ${state}`);
  }
  lines.push(`  to upload: ${plan.missing.length} of ${plan.archives.length} archives, ${megabytes(plan.bytes)}`);
  lines.push(`  Class A operations: ${plan.classA}`);
  if (plan.extra.length) lines.push(`  note: ${plan.extra.join(', ')} left the list and stay(s) in the bucket: this tool never deletes`);
  return lines;
}

/** The most Class A operations of one run: the museums share the free million of a month. */
const DEFAULT_MAX_WRITES = 20_000;

/** One sentence for each archive that has other bytes under a name that the bucket has already, and one for a run that costs too much. */
export function tileRefusals(plan, { maxWrites = DEFAULT_MAX_WRITES } = {}) {
  const out = plan.classA > maxWrites ? [`this upload needs ${plan.classA} Class A operations, more than max_writes (${maxWrites}): if that number is expected, start again with max_writes of at least ${plan.classA}`] : [];
  return out.concat(plan.changed.map((a) => `${a.name} is in the bucket with other bytes: browsers keep the old parts for a year, so give the new archive a new name in ${TILES_LIST} and in site/templates/atlas.ts`));
}

/**
 * One run against `store`. `download(archive, file)` writes a release asset to `file`. Returns { published, plan,
 * refused }. With `requireComplete`, nothing is written and the run fails when an archive is not in the bucket.
 */
export async function publishTiles({
  store, archives, download, environmentName = 'uat', planOnly = false, requireComplete = false, maxWrites = DEFAULT_MAX_WRITES, commit = null,
  time = new Date().toISOString(), workDir = null, log = console.log,
}) {
  const live = await store.readJson(TILES_MANIFEST_KEY);
  if (live !== null && (live.v !== 1 || !live.files || typeof live.files !== 'object' || Array.isArray(live.files))) {
    throw new Error(`${TILES_MANIFEST_KEY} is in the bucket and is not a manifest of version 1: look at it before publishing over it`);
  }
  const plan = makeTilePlan({ archives, live });
  for (const line of formatTilePlan(plan, { environmentName, bucket: store.bucket })) log(line);
  const refused = tileRefusals(plan, { maxWrites: requireComplete ? Infinity : maxWrites });

  if (requireComplete) {
    if (plan.missing.length || refused.length) throw new Error(`the land under the atlas is not complete in the bucket (${[...plan.missing.map((a) => `${a.name} is missing`), ...refused].join('; ')}). The atlas would show places on an empty ground: run the Media workflow for ${environmentName} first, then start this again`);
    log('Every archive of the land is in the bucket.');
    return { published: false, plan, refused: [] };
  }
  if (planOnly) {
    for (const r of refused) log(`A real run would be REFUSED: ${r}.`);
    log('Plan only: nothing was downloaded and nothing was written.');
    return { published: false, plan, refused };
  }
  if (refused.length) throw new Error(`refused: ${refused.join('; ')}`);
  if (plan.missing.length === 0) {
    log('Nothing to upload: the bucket holds every archive of the list.');
    return { published: true, plan, refused: [] };
  }

  const files = { ...(live?.files ?? {}) };
  let uploaded = 0;
  const save = () => store.writeJson(TILES_MANIFEST_KEY, { v: 1, commit, time, files: Object.fromEntries(Object.keys(files).sort(byCodeUnit).map((name) => [name, files[name]])) });
  const folder = workDir ?? await mkdtemp(join(tmpdir(), 'egypt-tiles-'));
  try {
    for (const archive of plan.missing) {
      const file = join(folder, archive.name);
      try {
        await download(archive, file);
        const got = await hashOf(file);
        if (got.bytes !== archive.bytes || got.sha256 !== archive.sha256) throw new Error(`${archive.name} in the release is not the archive that the list describes (${got.bytes} bytes, the list gives ${archive.bytes}; ${got.sha256 === archive.sha256 ? 'the SHA-256 agrees' : 'the SHA-256 differs'}): it is not uploaded`);
        await store.uploadFile(tileKey(archive.name), { file, size: archive.bytes, sha256: archive.sha256 }, { contentType: contentType(archive.name) });
      } finally {
        await rm(file, { force: true });
      }
      files[archive.name] = { h: archive.sha256, n: archive.bytes };
      uploaded += 1;
      log(`  ${archive.name} uploaded: ${megabytes(archive.bytes)}`);
    }
    await save();
  } catch (error) {
    // An archive that arrived is recorded, so the next run sends only the rest.
    if (uploaded > 0 && uploaded < plan.missing.length) await save().catch((e) => log(`the manifest of the tiles could not be saved (${e.message})`));
    throw new Error(`${error.message}. ${uploaded} of ${plan.missing.length} archives were uploaded. Start the workflow again: it sends only what is still missing.`, { cause: error });
  } finally {
    if (!workDir) await rm(folder, { recursive: true, force: true });
  }
  log(`tiles published: ${uploaded} archive(s), ${store.classA} Class A operations.`);
  return { published: true, plan, refused: [] };
}

const USAGE = `usage: node tools/deploy/publish-tiles.mjs --environment <production|uat> [--list ${TILES_LIST}] [--plan-only] [--require-complete] [--max-writes 20000] [--commit <sha>] [--time <ISO time>]`;

/** The command line. `makeStore`, `download` and `env` are replaced in tests. */
export async function main(argv, { env = process.env, log = console.log, makeStore = null, download = null } = {}) {
  const options = parseArgs(argv, { values: ['environment', 'list', 'max-writes', 'commit', 'time'], flags: ['plan-only', 'require-complete'] });
  if (!options.environment) throw Object.assign(new Error('--environment is needed'), { usage: true });
  const target = environment(options.environment);
  const archives = await loadTileList(options.list ?? TILES_LIST);
  const store = makeStore
    ? makeStore(target)
    : createStore(createS3({
      endpoint: r2Endpoint(env.CLOUDFLARE_ACCOUNT_ID), bucket: target.bucket,
      accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      onRetry: ({ what, attempt, attempts, wait, error }) => log(`${what}: attempt ${attempt} of ${attempts} failed (${error.message}); trying again in ${wait / 1000} s`),
    }));
  const result = await publishTiles({
    store, archives, download: download ?? releaseDownloader({ log }), environmentName: target.name,
    planOnly: Boolean(options['plan-only']), requireComplete: Boolean(options['require-complete']),
    maxWrites: wholeNumber(options['max-writes'], 'max-writes', { fallback: DEFAULT_MAX_WRITES }),
    commit: options.commit ?? null, time: options.time ?? new Date().toISOString(), log,
  });
  if (env.GITHUB_STEP_SUMMARY) {
    const verdict = result.published ? 'Published.' : result.refused.length ? `A real run would be **refused**: ${result.refused.join('; ')}.` : 'Nothing was written.';
    appendFileSync(env.GITHUB_STEP_SUMMARY, `\n### The land under the atlas (${target.name})\n\n\`\`\`\n${formatTilePlan(result.plan, { environmentName: target.name, bucket: target.bucket }).join('\n')}\n\`\`\`\n\n${verdict}\n`);
  }
  return result;
}

if (isMain(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.usage ? `${error.message}\n${USAGE}` : `::error::${error.message}`);
    process.exit(error.usage ? 2 : 1);
  }
}
