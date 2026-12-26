#!/usr/bin/env node
// Publishes the museum's media (image derivatives, sound, 3D models) to R2. The media are not in git: they travel
// as packs, plain tar files attached to one release of this repository. An index of every media file is in git
// (derived/media/). This tool uploads the files of the index that the bucket does not hold yet.
// Run only by .github/workflows/media.yml, which the founder starts. The tests use an S3 held in memory.
//
//   node tools/deploy/publish-media.mjs --environment <production|uat> [--index derived/media] [--plan-only]
//        [--require-complete] [--max-writes 20000] [--concurrency 32] [--commit <sha>] [--time <ISO time>]
//   Environment variables: CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY.
//
// The index:
//   derived/media/packs.json        {"v":1,"packs":[{"name":"pack-0001.tar","sha256":"<hex>","bytes":N,"files":N}]}
//   derived/media/files-<nn>.jsonl  one line for each file: {"k":"met/546454-960.avif","h":"<sha256>","n":<bytes>,"p":"pack-0001.tar"}
// `k` is the path of the file under egypt/media/: the file is served at /media/<k>. A pack is a plain tar; the
// member that holds a file has the path `k` (or "media/<k>"). The packs are assets of the release with the tag
// "media-packs".
//
// What it does, in order: reads the index and, from the bucket, egypt/_meta/media-manifest.json (one read); finds
// the keys that are missing or whose bytes changed; prints the plan; applies the guards (--max-writes, a key outside
// egypt/media/, a file that no record may publish, other bytes under a name that is in use); then, one pack at a time:
// downloads the pack, checks its SHA-256, uploads the members that are needed (each checked against its own SHA-256),
// and saves the media manifest.
// It never deletes: a file that left the index stays in the bucket, and the plan says how many there are.
import { createHash } from 'node:crypto';
import { appendFileSync, createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { MEDIA_PREFIX, META_PREFIX, contentType } from '../../workers/site/src/route.js';
import { isMain, parseArgs, wholeNumber } from './lib/args.mjs';
import { MEDIA_RELEASE, REPOSITORY, USER_AGENT, environment } from './lib/environments.mjs';
import { assertKey } from './lib/guard.mjs';
import { runPool, sleep, withRetry } from './lib/pool.mjs';
import { createS3, r2Endpoint } from './lib/s3.mjs';
import { classAOf, createStore } from './lib/store.mjs';
import { readTarIndex } from './lib/tar.mjs';
import { byCodeUnit } from './manifest.mjs';
import { CLASS_A_DOLLARS_PER_MILLION, DEFAULT_MAX_WRITES, SAME_KEY_SPACING_MS } from './publish.mjs';

export const MEDIA_MANIFEST_KEY = `${META_PREFIX}media-manifest.json`;
const HEX64 = /^[0-9a-f]{64}$/;
const PACK_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.tar$/;

/** Where the index is, unless --index says otherwise. */
export const MEDIA_INDEX = 'derived/media';

/** The key of a media file in the bucket: egypt/media/<k>, and nothing else. */
export function mediaKey(k) {
  if (typeof k !== 'string' || k === '') throw new Error(`refusing "${k}": a media file needs a path under ${MEDIA_PREFIX}`);
  return assertKey(`${MEDIA_PREFIX}${k}`);
}

// ---------------------------------------------------------------------------------------------------------------
// Reading the index

/** Reads the index folder: returns { packs: Map(name -> { sha256, bytes, files }), files: Map(k -> { h, n, p }) }. */
export async function loadMediaIndex(dir = MEDIA_INDEX) {
  let packsFile;
  try {
    packsFile = JSON.parse(await readFile(join(dir, 'packs.json'), 'utf8'));
  } catch (error) {
    throw new Error(`${join(dir, 'packs.json')} cannot be read as JSON (${error.code ?? error.name})`);
  }
  if (packsFile?.v !== 1 || !Array.isArray(packsFile.packs)) throw new Error(`${join(dir, 'packs.json')} is not {"v":1,"packs":[...]}`);
  const packs = new Map();
  for (const pack of packsFile.packs) {
    if (!pack || !PACK_NAME.test(pack.name ?? '') || !HEX64.test(pack.sha256 ?? '') || !Number.isSafeInteger(pack.bytes) || pack.bytes <= 0) throw new Error(`${join(dir, 'packs.json')}: a pack is {"name":"<name>.tar","sha256":"<hex>","bytes":N,"files":N}, got ${JSON.stringify(pack)}`);
    if (packs.has(pack.name)) throw new Error(`${join(dir, 'packs.json')} names the pack ${pack.name} twice`);
    packs.set(pack.name, { sha256: pack.sha256, bytes: pack.bytes, files: Number.isSafeInteger(pack.files) ? pack.files : null });
  }
  const files = new Map();
  const names = (await readdir(dir)).filter((name) => /^files-[A-Za-z0-9]+\.jsonl$/.test(name)).sort(byCodeUnit);
  for (const name of names) {
    let lineNumber = 0;
    for await (const line of createInterface({ input: createReadStream(join(dir, name)), crlfDelay: Infinity })) {
      lineNumber += 1;
      if (line.trim() === '') continue;
      const where = `${join(dir, name)}:${lineNumber}`;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        throw new Error(`${where} is not JSON`);
      }
      if (!entry || !HEX64.test(entry.h ?? '') || !Number.isSafeInteger(entry.n) || entry.n < 0 || typeof entry.p !== 'string') throw new Error(`${where} is not {"k":"<path>","h":"<sha256 hex>","n":<bytes>,"p":"<pack>"}`);
      try {
        mediaKey(entry.k);
      } catch (error) {
        throw new Error(`${where}: ${error.message}`);
      }
      if (!packs.has(entry.p)) throw new Error(`${where} names the pack ${entry.p}, which packs.json does not list`);
      if (files.has(entry.k)) throw new Error(`${where}: the key ${entry.k} is in the index twice`);
      files.set(entry.k, { h: entry.h, n: entry.n, p: entry.p });
    }
  }
  return { packs, files };
}

// ---------------------------------------------------------------------------------------------------------------
// The plan (pure)

/**
 * What to upload. `rule` gives the reason why a key may not be in the bucket (tools/deploy/lib/uploadable.ts), or nothing.
 * `live` is the media manifest of the bucket ({ files: { k: { h, n } } }) or null.
 * Returns the packs to download, each with the members it must give, in the order of the pack names.
 */
export function makeMediaPlan({ index, live = null, classA = classAOf, rule = () => undefined }) {
  const held = live?.files ?? {};
  const byPack = new Map();
  let missing = 0;
  const changedKeys = [];
  let writeBytes = 0;
  let fileOps = 0;
  for (const [k, entry] of index.files) {
    const there = held[k];
    if (there?.h === entry.h) continue;
    if (there) changedKeys.push(k);
    else missing += 1;
    writeBytes += entry.n;
    fileOps += classA(entry.n);
    if (!byPack.has(entry.p)) byPack.set(entry.p, []);
    byPack.get(entry.p).push({ k, h: entry.h, n: entry.n });
  }
  const packs = [...byPack.keys()].sort(byCodeUnit).map((name) => ({
    name, sha256: index.packs.get(name).sha256, bytes: index.packs.get(name).bytes,
    files: byPack.get(name).sort((a, b) => byCodeUnit(a.k, b.k)),
  }));
  const changed = changedKeys.length;
  const forbidden = [...index.files.keys()].flatMap((k) => { const why = rule(k); return why ? [{ k, why }] : []; });
  const left = Object.keys(held).filter((k) => !index.files.has(k));
  const extra = left.length;
  // Files of the bucket that nobody may see any more: hidden, of a person who is never shown, or without a licence to copy.
  const withdrawn = left.flatMap((k) => { const why = rule(k); return why && why !== 'no media record names it' && !why.endsWith('publishes no file of this name') ? [{ k, why }] : []; });
  const perPack = new Map();
  for (const entry of index.files.values()) perPack.set(entry.p, (perPack.get(entry.p) ?? 0) + 1);
  const miscounted = [...index.packs].filter(([name, pack]) => pack.files !== null && pack.files !== (perPack.get(name) ?? 0)).map(([name, pack]) => `${name}: packs.json says ${pack.files} files, the index lists ${perPack.get(name) ?? 0}`);
  // One write of the media manifest after each pack.
  const classAOps = fileOps + packs.length;
  return {
    first: !live,
    index: { files: index.files.size, packs: index.packs.size, bytes: [...index.files.values()].reduce((sum, e) => sum + e.n, 0) },
    liveFiles: Object.keys(held).length,
    missing, changed, changedKeys, forbidden, withdrawn, extra, miscounted,
    writes: missing + changed,
    writeBytes,
    packs,
    downloadBytes: packs.reduce((sum, p) => sum + p.bytes, 0),
    classA: classAOps,
    dollars: (classAOps / 1e6) * CLASS_A_DOLLARS_PER_MILLION,
  };
}

const some = (list, most = 10) => `${list.slice(0, most).join(', ')}${list.length > most ? `, and ${list.length - most} more` : ''}`;

/** The guards. Returns one sentence for each guard that the plan breaks. */
export function mediaRefusals(plan, { maxWrites = DEFAULT_MAX_WRITES } = {}) {
  const out = [];
  if (plan.forbidden.length) out.push(`${plan.forbidden.length} file(s) of the index may not be published: ${some(plan.forbidden.map((f) => `${f.k} (${f.why})`))}`);
  if (plan.changed) out.push(`${plan.changed} file(s) are in the bucket under the same name with other bytes, and browsers and the edge keep a media file for a year: give each changed file a new name (${some(plan.changedKeys)})`);
  if (plan.classA > maxWrites) out.push(`this upload needs ${plan.classA} Class A operations, more than max_writes (${maxWrites}): if that number is expected, start again with max_writes of at least ${plan.classA}`);
  return out;
}

const count = (n) => n.toLocaleString('en-US');
const megabytes = (n) => `${(n / 1048576).toFixed(2)} MB`;

export function formatMediaPlan(plan, { environmentName, bucket } = {}) {
  const lines = [];
  lines.push(`Media plan for ${environmentName} (bucket ${bucket}, folder ${MEDIA_PREFIX})`);
  lines.push(`  index:     ${count(plan.index.files)} files in ${count(plan.index.packs)} packs, ${megabytes(plan.index.bytes)}`);
  lines.push(plan.first ? '  live:      nothing. There is no media manifest in the bucket: this is the FIRST UPLOAD, and every file is uploaded.' : `  live:      ${count(plan.liveFiles)} files in the media manifest`);
  lines.push(`  to upload: ${count(plan.writes)} files (${count(plan.missing)} missing, ${count(plan.changed)} changed), ${megabytes(plan.writeBytes)}`);
  lines.push(`  packs to download: ${count(plan.packs.length)} of ${count(plan.index.packs)}, ${megabytes(plan.downloadBytes)}${plan.packs.length ? `: ${plan.packs.slice(0, 8).map((p) => p.name).join(', ')}${plan.packs.length > 8 ? ', ...' : ''}` : ''}`);
  lines.push(`  Class A operations: ${count(plan.classA)} (about $${plan.dollars.toFixed(2)} at $${CLASS_A_DOLLARS_PER_MILLION.toFixed(2)} for a million, before the free million of the month)`);
  if (plan.changed) lines.push(`  WARNING: ${count(plan.changed)} file(s) are in the bucket under the same name with other bytes. They are refused: a media name must never mean other bytes.`);
  if (plan.withdrawn.length) {
    lines.push(`  WARNING: ${count(plan.withdrawn.length)} file(s) of the bucket belong to pictures that are not shown any more. Their addresses still answer: delete them in the bucket by hand and purge them from the cache.`);
    // The log is public, so it names the reason and the record, which the site shows too, and not the address of the file.
    const reasons = [...new Set(plan.withdrawn.map((w) => w.why))];
    for (const why of reasons.slice(0, 60)) lines.push(`    ${why}`);
    if (reasons.length > 60) lines.push(`    and ${reasons.length - 60} more`);
  }
  if (plan.extra) lines.push(`  note: ${count(plan.extra)} file(s) of the media manifest are no longer in the index. They stay in the bucket: this tool never deletes media.`);
  for (const m of plan.miscounted) lines.push(`  note: ${m}`);
  return lines;
}

// ---------------------------------------------------------------------------------------------------------------
// Packs

/** The address of a pack: an asset of the release in the repository. */
export const packUrl = (name, { repository = REPOSITORY, release = MEDIA_RELEASE } = {}) => `https://github.com/${repository}/releases/download/${release}/${encodeURIComponent(name)}`;

/** Makes the function that downloads one pack to a file. `fetch` is replaced in tests. */
export function releaseDownloader({ repository = REPOSITORY, release = MEDIA_RELEASE, fetch: get = fetch, attempts = 4, backoffMs = 5000, pause = sleep, timeoutMs = 45 * 60 * 1000, log = () => {} } = {}) {
  return (pack, file) => withRetry(`download ${pack.name}`, async () => {
    const response = await get(packUrl(pack.name, { repository, release }), { redirect: 'follow', headers: { 'user-agent': USER_AGENT, accept: 'application/octet-stream' }, signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      // GitHub answers 404 for every asset of a draft: nobody can download it before the release is public.
      throw new Error(`HTTP ${response.status}${response.status === 404 ? ` (the release "${release}" is still a draft, or this file is not attached to it: see the runbook, docs/engineering/06-hosting-and-deploy.md, section 10)` : ''}`);
    }
    await pipeline(Readable.fromWeb(response.body), createWriteStream(file));
  }, { attempts, backoffMs, pause, onRetry: ({ what, attempt, wait, error }) => log(`${what}: attempt ${attempt} failed (${error.message}); trying again in ${wait / 1000} s`) });
}

/** The SHA-256 and the size of a file on disk, read as a stream. */
export async function hashOf(file) {
  const hash = createHash('sha256');
  let bytes = 0;
  await pipeline(createReadStream(file), new Transform({
    transform(chunk, _encoding, done) {
      hash.update(chunk);
      bytes += chunk.length;
      done();
    },
  }));
  return { sha256: hash.digest('hex'), bytes };
}

// ---------------------------------------------------------------------------------------------------------------
// The upload

/**
 * One run against `store`. `download(pack, file)` writes a pack to `file`. Returns { published, plan, refused }.
 * With `requireComplete`, nothing is written and the run fails when a file of the index is not in the bucket.
 */
export async function publishMedia({
  store, index, download, environmentName = 'uat', planOnly = false, requireComplete = false, maxWrites = DEFAULT_MAX_WRITES,
  concurrency = 32, commit = null, time = new Date().toISOString(), workDir = null, sameKeySpacingMs = SAME_KEY_SPACING_MS,
  log = console.log, now = Date.now, pause = sleep, rule,
}) {
  const liveValue = await store.readJson(MEDIA_MANIFEST_KEY);
  if (liveValue !== null && (liveValue.v !== 1 || !liveValue.files || typeof liveValue.files !== 'object' || Array.isArray(liveValue.files))) {
    throw new Error(`${MEDIA_MANIFEST_KEY} is in the bucket and is not a manifest of version 1: look at it before publishing over it`);
  }
  if (typeof rule !== 'function') throw new Error('the rule on which files may be published is missing (tools/deploy/lib/uploadable.ts)');
  const plan = makeMediaPlan({ index, live: liveValue, rule });
  for (const line of formatMediaPlan(plan, { environmentName, bucket: store.bucket })) log(line);

  if (requireComplete) {
    if (plan.forbidden.length) throw new Error(`refused: ${mediaRefusals(plan, { maxWrites: Infinity })[0]}`);
    if (plan.writes > 0) throw new Error(`${plan.writes} media file(s) of the index are not in the bucket (${plan.missing} missing, ${plan.changed} changed). Pages would show broken pictures: run the Media workflow for ${environmentName} first, then start this again`);
    log('Every media file of the index is in the bucket.');
    return { published: false, plan, refused: [] };
  }
  const refused = mediaRefusals(plan, { maxWrites });
  if (planOnly) {
    log('');
    if (refused.length) for (const r of refused) log(`A real run would be REFUSED: ${r}.`);
    else log('A real run would pass every guard.');
    log('Plan only: nothing was downloaded and nothing was written.');
    return { published: false, plan, refused };
  }
  if (refused.length) throw new Error(`refused: ${refused.join('; ')}`);
  if (plan.writes === 0) {
    log('Nothing to upload: the bucket holds every file of the index.');
    return { published: true, plan, refused: [] };
  }

  const current = { ...(liveValue?.files ?? {}) };
  let savedAt = -Infinity;
  let unsaved = 0;
  const saveManifest = async () => {
    const wait = sameKeySpacingMs - (now() - savedAt);
    if (wait > 0) await pause(wait);
    const files = Object.fromEntries(Object.keys(current).sort(byCodeUnit).map((k) => [k, current[k]]));
    unsaved = 0;
    await store.writeJson(MEDIA_MANIFEST_KEY, { v: 1, commit, time, files });
    savedAt = now();
  };

  const folder = workDir ?? await mkdtemp(join(tmpdir(), 'egypt-media-'));
  let uploaded = 0;
  try {
    for (const [i, pack] of plan.packs.entries()) {
      const file = join(folder, pack.name);
      log(`pack ${i + 1} of ${plan.packs.length}: ${pack.name} (${megabytes(pack.bytes)}), ${count(pack.files.length)} files to upload`);
      try {
        await download(pack, file);
        const got = await hashOf(file);
        if (got.bytes !== pack.bytes || got.sha256 !== pack.sha256) throw new Error(`${pack.name} is not the pack that packs.json describes (its size or its SHA-256 differs): nothing of it is uploaded`);
        const members = await readTarIndex(file);
        const memberOf = (k) => members.get(k) ?? members.get(`media/${k}`);
        // Every member that is needed must be in the pack, with the size the index gives, before one is uploaded.
        for (const f of pack.files) {
          const member = memberOf(f.k);
          if (!member) throw new Error(`${pack.name} does not hold ${f.k}, which the index says it holds`);
          if (member.size !== f.n) throw new Error(`${pack.name} holds ${f.k} with ${member.size} bytes; the index gives ${f.n}`);
        }
        await runPool(pack.files, async (f) => {
          await store.uploadFile(mediaKey(f.k), { file, offset: memberOf(f.k).offset, size: f.n, sha256: f.h }, { contentType: contentType(f.k) });
          current[f.k] = { h: f.h, n: f.n };
          uploaded += 1;
          unsaved += 1;
        }, { concurrency });
      } finally {
        await rm(file, { force: true });
      }
      // The manifest is saved after each pack, so a run that fails later resumes at the pack that failed.
      await saveManifest();
      log(`  ${pack.name} done: ${count(uploaded)} of ${count(plan.writes)} files uploaded; media manifest saved`);
    }
  } catch (error) {
    // What was uploaded of the pack that failed is recorded too, so the next run sends only the rest.
    if (unsaved > 0) await saveManifest().catch((e) => log(`the media manifest could not be saved (${e.message})`));
    throw new Error(`${error.message}. ${count(uploaded)} of ${count(plan.writes)} files were uploaded. Start the workflow again: it sends only what is still missing.`, { cause: error });
  } finally {
    if (!workDir) await rm(folder, { recursive: true, force: true });
  }
  log(`media published: ${count(uploaded)} files uploaded from ${count(plan.packs.length)} pack(s), ${count(store.classA)} Class A operations.`);
  return { published: true, plan, refused: [] };
}

// ---------------------------------------------------------------------------------------------------------------
// The command line

const USAGE = 'usage: node tools/deploy/publish-media.mjs --environment <production|uat> [--index derived/media] [--plan-only] [--require-complete] [--max-writes 20000] [--concurrency 32] [--commit <sha>] [--time <ISO time>]';

/** The command line. `makeStore`, `download` and `env` are replaced in tests. */
export async function main(argv, { env = process.env, log = console.log, makeStore = null, download = null, rule = null } = {}) {
  const options = parseArgs(argv, { values: ['environment', 'index', 'max-writes', 'concurrency', 'commit', 'time'], flags: ['plan-only', 'require-complete'] });
  if (!options.environment) throw Object.assign(new Error('--environment is needed'), { usage: true });
  const target = environment(options.environment);
  const index = await loadMediaIndex(options.index ?? MEDIA_INDEX);
  const store = makeStore
    ? makeStore(target)
    : createStore(createS3({
      endpoint: r2Endpoint(env.CLOUDFLARE_ACCOUNT_ID), bucket: target.bucket,
      accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      onRetry: ({ what, attempt, attempts, wait, error }) => log(`${what}: attempt ${attempt} of ${attempts} failed (${error.message}); trying again in ${wait / 1000} s`),
    }));
  const result = await publishMedia({
    store, index, rule: rule ?? (await import('./lib/uploadable.ts')).readUploadRule(), download: download ?? releaseDownloader({ log }),
    environmentName: target.name, planOnly: Boolean(options['plan-only']), requireComplete: Boolean(options['require-complete']),
    maxWrites: wholeNumber(options['max-writes'], 'max-writes', { fallback: DEFAULT_MAX_WRITES }),
    concurrency: wholeNumber(options.concurrency, 'concurrency', { fallback: 32, min: 1 }),
    commit: options.commit ?? null, time: options.time ?? new Date().toISOString(), log,
  });
  if (env.GITHUB_STEP_SUMMARY) {
    const verdict = result.published ? 'Published.' : result.refused.length ? `A real run would be **refused**: ${result.refused.join('; ')}.` : 'Nothing was written.';
    appendFileSync(env.GITHUB_STEP_SUMMARY, `\n### Media (${target.name})\n\n\`\`\`\n${formatMediaPlan(result.plan, { environmentName: target.name, bucket: target.bucket }).join('\n')}\n\`\`\`\n\n${verdict}\n`);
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
