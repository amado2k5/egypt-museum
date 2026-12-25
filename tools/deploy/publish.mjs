#!/usr/bin/env node
// Publishes the built site (dist/) to the museum's folder of an R2 bucket, and sends only the files that changed.
// Run only by the deploy workflows (.github/workflows/deploy.yml and deploy-uat.yml), which the founder starts.
// No agent runs it against a real bucket; the tests use an S3 held in memory (tests/deploy/).
//
//   node tools/deploy/publish.mjs --environment <production|uat> [--dist dist] [--plan-only]
//        [--max-writes 20000] [--min-pages 1] [--allow-deletes] [--concurrency 32]
//        [--commit <sha>] [--time <ISO time>] [--run <id>] [--changed-out <file>] [--announce-all]
//   Environment variables: CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY.
//
// What it does, in order:
//   1. reads dist/_meta/manifest.json (the build) and, from the bucket, egypt/_meta/manifest.json (what is live)
//      and egypt/_meta/manifest.progress.json (what an unfinished run left); it lists nothing;
//   2. computes the difference and prints the plan: files to write by kind, bytes, files to delete, and the number
//      of Class A operations (the writes that R2 bills);
//   3. applies the guards and stops if one is broken: --max-writes, --min-pages, the delete limit of 2 % of the
//      live files (unless --allow-deletes), and any key outside egypt/. With --plan-only it stops here in any case;
//   4. before the first upload, saves the progress manifest with every path that this run is about to write or
//      delete marked "in doubt" (no hash). A run can be killed at any moment and gets no chance to say how far it
//      came; the marks tell the next run, of this commit or of any other, which paths it must settle again;
//   5. uploads in the order assets, data, pages, feeds (the sitemaps, then the sitemap index and the other files
//      at the top), redirect table. Each of these steps ends before the next begins, so no page is live before the
//      files it needs. After every 10,000 writes it saves the progress manifest again, so the next run sends less;
//   6. deletes the files that are no longer in the build;
//   7. writes the manifest (last: its presence says that the deploy is complete), then the deploy record
//      egypt/_meta/deploys/<id>.json, and writes the changed page addresses to a local file for IndexNow. With
//      --announce-all that file holds every page of the build: for the deploy after one whose smoke test failed,
//      because that one published its pages and told nobody.
//
// What it may touch: keys under egypt/ in one of the museum's two buckets, and nothing else (lib/guard.mjs).
import { appendFileSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { META_PREFIX, PREFIX, SITE_PREFIX, contentType, isShadowed, kindOf } from '../../workers/site/src/route.js';
import { isMain, parseArgs, wholeNumber } from './lib/args.mjs';
import { environment } from './lib/environments.mjs';
import { assertKey } from './lib/guard.mjs';
import { runPool, sleep } from './lib/pool.mjs';
import { createS3, r2Endpoint } from './lib/s3.mjs';
import { classAOf, createStore } from './lib/store.mjs';
import { MANIFEST_PATH, byCodeUnit, hashFile, parseManifest } from './manifest.mjs';

export const MANIFEST_KEY = `${META_PREFIX}manifest.json`;
export const PROGRESS_KEY = `${META_PREFIX}manifest.progress.json`;
export const deployKey = (id) => `${META_PREFIX}deploys/${id}.json`;
/** The one file under dist/_meta/ that is published: the table of former addresses, read by the Worker. */
export const REDIRECTS_PATH = '_meta/redirects.json';
/** The progress manifest is saved before the first write, and again after this many writes. */
export const CHECKPOINT_WRITES = 10_000;
/** R2 allows one write a second for one key. The progress manifest is the only key written more than once in a run. */
export const SAME_KEY_SPACING_MS = 2_000;
/** Without --allow-deletes, a run deletes at most this share of the live files. */
export const DELETE_SHARE = 0.02;
/** The list price of R2 Class A operations, in US dollars for a million (developers.cloudflare.com/r2/pricing, read 23 December 2026). */
export const CLASS_A_DOLLARS_PER_MILLION = 4.5;
export const DEFAULT_MAX_WRITES = 20_000;
/** The upload order. Assets first and pages after them, so that every page finds its files during a deploy. */
export const ORDER = Object.freeze(['assets', 'data', 'pages', 'feeds', 'meta']);

// ---------------------------------------------------------------------------------------------------------------
// Pure rules

/** The key of a file of the build. Only the redirect table goes to egypt/_meta/; everything else is the site. */
export function keyOf(path) {
  if (path === REDIRECTS_PATH) return assertKey(`${PREFIX}${path}`);
  if (path.split('/')[0] === '_meta') throw new Error(`refusing to publish "${path}": the build's notes under _meta/ are not part of the site`);
  if (isShadowed(path)) throw new Error(`refusing to publish "${path}": that address belongs to the media, the tiles or the graph service`);
  return assertKey(`${SITE_PREFIX}${path}`);
}

/** The group a file is uploaded with: assets, data, pages, feeds or meta. */
export function groupOf(path) {
  if (path === REDIRECTS_PATH) return 'meta';
  const kind = kindOf(path);
  if (kind === 'font' || kind === 'asset') return 'assets';
  if (kind === 'page') return 'pages';
  if (kind === 'feed') return 'feeds';
  return 'data';
}

/**
 * The address of a page, from the path of its file: "place/aswan/index.html" is "/place/aswan/". Null for a file
 * that is not a page with an address of its own (a stylesheet, the 404 page).
 */
export function pageAddress(path) {
  if (path === 'index.html') return '/';
  if (path.endsWith('/index.html')) return `/${path.slice(0, -'index.html'.length)}`;
  return null;
}

/** A deploy id from a time and a commit: "20261224T101500Z-04944d0". */
export function deployId(time, commit) {
  const stamp = new Date(time).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return `${stamp}-${commit ? commit.slice(0, 7) : 'local'}`;
}

const sortFiles = (files) => Object.fromEntries(Object.keys(files).sort(byCodeUnit).map((path) => [path, files[path]]));

/**
 * The step of the upload that a write belongs to. A step ends before the next one begins. Each group is a step,
 * and the feeds are two: the sitemaps first, then the files at the top (the sitemap index, robots.txt, llms.txt),
 * so that the index never names a sitemap that is not in the bucket yet.
 */
export function stepOf(write) {
  return ORDER.indexOf(write.group) * 2 + (write.group === 'feeds' && !write.path.includes('/') ? 1 : 0);
}

/** The writes in the order of their steps; within a step, in the order of their paths. */
function orderWrites(writes) {
  return [...writes].sort((a, b) => stepOf(a) - stepOf(b) || byCodeUnit(a.path, b.path));
}

/**
 * The entry of a path in doubt, in a progress manifest: a run was about to write or delete it, and nothing says
 * whether it did. The bucket may hold the old bytes, the new bytes, or nothing. No file of a build has this hash, so
 * the next plan writes the path again when the build has it, and deletes it when the build does not.
 */
export const IN_DOUBT = Object.freeze({ h: null });
const inDoubt = (files, path) => Object.hasOwn(files, path) && files[path].h === null;

/** A progress manifest can be trusted only if the manifest it started from is still the live one. */
export function usableProgress(progress, live) {
  return Boolean(progress && progress.v === 1 && progress.files && typeof progress.files === 'object' && (progress.base ?? null) === (live?.deploy ?? null));
}

/**
 * The plan of a publish: what to write, what to delete, and what it costs. Nothing is read or written here.
 *   build      { files } of the build (the local manifest, with the redirect table added)
 *   live       the manifest in the bucket, or null when there is none (the first deploy)
 *   progress   the progress manifest in the bucket, or null
 */
export function makePlan({ build, live = null, progress = null, checkpointWrites = CHECKPOINT_WRITES, classA = classAOf }) {
  const resumed = usableProgress(progress, live);
  const baseline = resumed ? progress.files : (live?.files ?? {});
  const writes = [];
  let pages = 0;
  let bytes = 0;
  for (const [path, entry] of Object.entries(build.files)) {
    keyOf(path);
    bytes += entry.n;
    if (pageAddress(path) !== null) pages += 1;
    if (baseline[path]?.h !== entry.h) writes.push({ path, h: entry.h, n: entry.n, group: groupOf(path) });
  }
  const deletes = Object.keys(baseline).filter((path) => !Object.hasOwn(build.files, path)).sort(byCodeUnit).map((path) => ({ path }));
  for (const d of deletes) keyOf(d.path);

  const byGroup = Object.fromEntries(ORDER.map((group) => [group, { files: 0, bytes: 0 }]));
  let writeBytes = 0;
  let fileOps = 0;
  for (const w of writes) {
    byGroup[w.group].files += 1;
    byGroup[w.group].bytes += w.n;
    writeBytes += w.n;
    fileOps += classA(w.n);
  }
  const changes = writes.length + deletes.length;
  // The progress manifest is saved before the first change, unless the one in the bucket has every mark already.
  const marksFirst = [...writes, ...deletes].some(({ path }) => !inDoubt(baseline, path));
  // The manifest is written when anything changed or an unfinished run is completed. The deploy record always.
  const writesManifest = changes > 0 || resumed || !live;
  const classAOps = fileOps + (marksFirst ? 1 : 0) + Math.floor(writes.length / checkpointWrites) + (writesManifest ? 1 : 0) + 1;

  // What search engines are told: every page whose bytes differ from the last complete deploy, and every page gone.
  const announced = live?.files ?? {};
  const changedPages = new Set();
  for (const [path, entry] of Object.entries(build.files)) {
    const address = pageAddress(path);
    if (address !== null && announced[path]?.h !== entry.h) changedPages.add(address);
  }
  for (const path of Object.keys(announced)) {
    const address = pageAddress(path);
    if (address !== null && !Object.hasOwn(build.files, path)) changedPages.add(address);
  }

  const doubts = Object.keys(baseline).filter((path) => inDoubt(baseline, path)).length;
  return {
    first: !live && !resumed,
    resumed,
    staleProgress: Boolean(progress) && !resumed,
    build: { files: Object.keys(build.files).length, pages, bytes },
    live: live ? { deploy: live.deploy ?? null, commit: live.commit ?? null, files: Object.keys(live.files ?? {}).length } : null,
    progress: resumed ? { deploy: progress.deploy ?? null, commit: progress.commit ?? null, files: Object.keys(baseline).length - doubts, inDoubt: doubts } : null,
    // A path in doubt counts as a live file only when the last complete deploy had it.
    liveFiles: Object.keys(baseline).filter((path) => !inDoubt(baseline, path) || Object.hasOwn(announced, path)).length,
    writes: orderWrites(writes),
    deletes,
    // Deletes of files that no complete deploy ever had: an unfinished run added them, or was about to.
    leftovers: deletes.filter((d) => !Object.hasOwn(announced, d.path)).length,
    marksFirst,
    byGroup,
    writeBytes,
    writesManifest,
    classA: classAOps,
    dollars: (classAOps / 1e6) * CLASS_A_DOLLARS_PER_MILLION,
    changedPages: [...changedPages].sort(byCodeUnit),
  };
}

/** The guards. Returns one sentence for each guard that the plan breaks; an empty list lets the publish go on. */
export function refusals(plan, { maxWrites = DEFAULT_MAX_WRITES, minPages = 1, allowDeletes = false } = {}) {
  const out = [];
  if (plan.build.pages < Math.max(1, minPages)) {
    out.push(`the build has ${plan.build.pages} page(s), fewer than min_pages (${Math.max(1, minPages)}): an empty or broken build is not published`);
  }
  if (plan.classA > maxWrites) {
    out.push(`this publish needs ${plan.classA} Class A operations, more than max_writes (${maxWrites}): if that number is expected, start again with max_writes of at least ${plan.classA}`);
  }
  if (!allowDeletes && plan.deletes.length > plan.liveFiles * DELETE_SHARE) {
    out.push(`this publish deletes ${plan.deletes.length} of the ${plan.liveFiles} live files, more than ${DELETE_SHARE * 100} %: if that is expected, start again with allow_deletes`);
  }
  return out;
}

const count = (n) => n.toLocaleString('en-US');
const megabytes = (n) => `${(n / 1048576).toFixed(2)} MB`;

/** The plan as lines of text, for the log and for the job summary. */
export function formatPlan(plan, { environmentName, bucket, commit = null } = {}) {
  const lines = [];
  lines.push(`Publish plan for ${environmentName} (bucket ${bucket}, folder ${PREFIX})`);
  lines.push(`  build:   ${count(plan.build.files)} files, ${count(plan.build.pages)} pages, ${megabytes(plan.build.bytes)}${commit ? `, commit ${commit.slice(0, 12)}` : ''}`);
  if (plan.live) lines.push(`  live:    deploy ${plan.live.deploy ?? '(no id)'}${plan.live.commit ? `, commit ${plan.live.commit.slice(0, 12)}` : ''}, ${count(plan.live.files)} files`);
  else if (plan.resumed) lines.push('  live:    nothing complete. There is no manifest in the bucket: the first deploy did not finish.');
  else lines.push('  live:    nothing. There is no manifest in the bucket: this is the FIRST DEPLOY, and every file is uploaded.');
  if (plan.resumed) lines.push(`  resume:  an unfinished run (deploy ${plan.progress.deploy ?? '(no id)'}) left a progress manifest: ${count(plan.progress.files)} files are known to be in the bucket and are sent again only if this build changed them; ${count(plan.progress.inDoubt)} are in doubt and are settled by this run`);
  if (plan.staleProgress) lines.push('  note:    a progress manifest of an older run is in the bucket; it is ignored, and removed when this run completes');
  lines.push('');
  lines.push('  to write        files         bytes');
  for (const group of ORDER) lines.push(`  ${group.padEnd(10)} ${count(plan.byGroup[group].files).padStart(10)} ${megabytes(plan.byGroup[group].bytes).padStart(13)}`);
  lines.push(`  ${'total'.padEnd(10)} ${count(plan.writes.length).padStart(10)} ${megabytes(plan.writeBytes).padStart(13)}`);
  lines.push('');
  const share = plan.liveFiles ? ` (${((plan.deletes.length / plan.liveFiles) * 100).toFixed(2)} % of the ${count(plan.liveFiles)} live files; the limit without allow_deletes is ${DELETE_SHARE * 100} %)` : '';
  lines.push(`  to delete: ${count(plan.deletes.length)} files${share}`);
  if (plan.leftovers) lines.push(`             ${count(plan.leftovers)} of them were never part of a complete deploy: the unfinished run added them, or was about to`);
  lines.push(`  Class A operations: ${count(plan.classA)} (about $${plan.dollars.toFixed(2)} at $${CLASS_A_DOLLARS_PER_MILLION.toFixed(2)} for a million, before the free million of the month)`);
  lines.push(`  page addresses changed since the last complete deploy: ${count(plan.changedPages.length)}`);
  return lines;
}

// ---------------------------------------------------------------------------------------------------------------
// Reading the build

/** The files of a build: its manifest, with the redirect table added (the manifest leaves out _meta/). */
export async function loadBuild(dir) {
  let text;
  try {
    text = await readFile(join(dir, MANIFEST_PATH), 'utf8');
  } catch {
    throw new Error(`${join(dir, MANIFEST_PATH)} is not there: run the build (its last step is tools/deploy/manifest.mjs)`);
  }
  const manifest = parseManifest(text, join(dir, MANIFEST_PATH));
  const files = { ...manifest.files };
  for (const path of Object.keys(files)) {
    if (path.split('/')[0] === '_meta') throw new Error(`${join(dir, MANIFEST_PATH)} lists "${path}": files under _meta/ are not part of the site`);
  }
  try {
    files[REDIRECTS_PATH] = await hashFile(join(dir, REDIRECTS_PATH));
  } catch (error) {
    // A build with no table of former addresses has none to publish.
    if (error.code !== 'ENOENT') throw error;
  }
  return { files };
}

/** A manifest read from the bucket, or null. Anything that is there and is not a manifest stops the run. */
function remoteManifest(value, key) {
  if (value === null) return null;
  if (value.v !== 1 || !value.files || typeof value.files !== 'object' || Array.isArray(value.files)) {
    throw new Error(`${key} is in the bucket and is not a manifest of version 1: look at it before publishing over it`);
  }
  return value;
}

// ---------------------------------------------------------------------------------------------------------------
// The publish

/**
 * One run of the publisher against `store` (lib/store.mjs). Returns { published, plan, refused, id }.
 * `now` and `pause` are replaced in tests.
 */
export async function publish({
  store, dir, environmentName = 'uat', planOnly = false, maxWrites = DEFAULT_MAX_WRITES, minPages = 1, allowDeletes = false,
  concurrency = 32, commit = null, time = new Date().toISOString(), run = null, id = deployId(time, commit),
  checkpointWrites = CHECKPOINT_WRITES, sameKeySpacingMs = SAME_KEY_SPACING_MS, log = console.log, now = Date.now, pause = sleep,
}) {
  if (!/^[0-9A-Za-z][0-9A-Za-z._-]{5,80}$/.test(id)) throw new Error(`"${id}" is not a deploy id`);
  const build = await loadBuild(dir);
  const [liveValue, progressValue] = await Promise.all([store.readJson(MANIFEST_KEY), store.readJson(PROGRESS_KEY)]);
  const live = remoteManifest(liveValue, MANIFEST_KEY);
  const progress = remoteManifest(progressValue, PROGRESS_KEY);
  const plan = makePlan({ build, live, progress, checkpointWrites });
  for (const line of formatPlan(plan, { environmentName, bucket: store.bucket, commit })) log(line);

  const refused = refusals(plan, { maxWrites, minPages, allowDeletes });
  if (planOnly) {
    log('');
    if (refused.length) for (const r of refused) log(`A real run would be REFUSED: ${r}.`);
    else log('A real run would pass every guard.');
    log('Plan only: nothing was written.');
    return { published: false, plan, refused, id };
  }
  if (refused.length) throw new Error(`refused: ${refused.join('; ')}`);

  // Every file to send must be there with the size its manifest gives, before the first byte leaves.
  await runPool(plan.writes, async (w) => {
    const found = await stat(join(dir, w.path)).catch(() => null);
    if (!found?.isFile() || found.size !== w.n) throw new Error(`${w.path} is ${found ? `${found.size} bytes` : 'missing'} in ${dir}; its manifest gives ${w.n} bytes. Build again.`);
  }, { concurrency: 64 });

  // `current` is what is known of the bucket, at every moment of the run. At the start, every path that this run will
  // write or delete is in doubt. A write that succeeded gives the path its hash; a delete that succeeded removes it.
  const current = { ...(plan.resumed ? progress.files : (live?.files ?? {})) };
  for (const { path } of [...plan.writes, ...plan.deletes]) current[path] = IN_DOUBT;
  const base = live?.deploy ?? null;
  let written = 0;
  let sinceCheckpoint = 0;
  let saving = null;
  let savedAt = -Infinity;
  let progressInBucket = Boolean(progress);
  // True when a delete changed `current` after the last save.
  let changedSinceSave = false;
  const saveProgress = async () => {
    const wait = sameKeySpacingMs - (now() - savedAt);
    if (wait > 0) await pause(wait);
    const snapshot = { v: 1, partial: true, deploy: id, commit, time, base, files: sortFiles(current) };
    sinceCheckpoint = 0;
    changedSinceSave = false;
    await store.writeJson(PROGRESS_KEY, snapshot);
    savedAt = now();
    progressInBucket = true;
    log(`progress saved: ${count(written)} of ${count(plan.writes.length)} files written`);
  };
  const failed = async (error, doing) => {
    // What succeeded is recorded, so the next run sends only the rest.
    if (saving) await saving.catch(() => {});
    if (sinceCheckpoint > 0 || changedSinceSave) await saveProgress().catch((e) => log(`the progress manifest could not be saved (${e.message})`));
    throw new Error(`${error.message}. The run stopped while ${doing}: ${count(written)} of ${count(plan.writes.length)} files were written. Start the workflow again: it resumes from the progress manifest.`, { cause: error });
  };

  const started = now();
  try {
    // Nothing is uploaded or deleted before the marks are in the bucket.
    if (plan.marksFirst) await saveProgress();
    for (const step of [...new Set(plan.writes.map(stepOf))]) {
      const batch = plan.writes.filter((w) => stepOf(w) === step);
      log(`uploading ${batch[0].group}${step % 2 ? ' (the files at the top, after the sitemaps)' : ''}: ${count(batch.length)} files`);
      await runPool(batch, async (w) => {
        await store.uploadFile(keyOf(w.path), { file: join(dir, w.path), size: w.n, sha256: w.h }, { contentType: contentType(w.path) });
        current[w.path] = { h: w.h, n: w.n };
        written += 1;
        sinceCheckpoint += 1;
        if (sinceCheckpoint >= checkpointWrites && !saving) {
          saving = saveProgress().finally(() => {
            saving = null;
          });
          await saving;
        }
      }, { concurrency });
    }
    if (saving) await saving;
  } catch (error) {
    await failed(error, 'uploading');
  }

  if (plan.deletes.length) {
    log(`deleting ${count(plan.deletes.length)} files that are no longer in the build`);
    try {
      await runPool(plan.deletes, async (d) => {
        await store.remove(keyOf(d.path));
        delete current[d.path];
        changedSinceSave = true;
      }, { concurrency });
    } catch (error) {
      await failed(error, 'deleting');
    }
  }

  // The manifest goes last: it says that everything above is in the bucket.
  if (plan.writesManifest) {
    try {
      await store.writeJson(MANIFEST_KEY, { v: 1, deploy: id, commit, time, files: sortFiles(build.files) });
    } catch (error) {
      await failed(error, 'writing the manifest');
    }
  }
  if (progressInBucket) await store.remove(PROGRESS_KEY);
  const record = {
    v: 1, id, commit, time, run, environment: environmentName, bucket: store.bucket,
    previous: live ? { deploy: live.deploy ?? null, commit: live.commit ?? null } : null,
    first: plan.first, resumed: plan.resumed,
    build: plan.build,
    written: { files: plan.writes.length, bytes: plan.writeBytes, ...Object.fromEntries(ORDER.map((group) => [group, plan.byGroup[group].files])) },
    deleted: plan.deletes.length,
    changedPages: plan.changedPages.length,
    classA: store.classA + 1,
  };
  await store.writeJson(deployKey(id), record);
  log(`published: ${count(plan.writes.length)} files written, ${count(plan.deletes.length)} deleted, ${count(store.classA)} Class A operations, in ${Math.round((now() - started) / 1000)} s. Deploy ${id}.`);
  return { published: true, plan, refused: [], id, record };
}

// ---------------------------------------------------------------------------------------------------------------
// The command line

const USAGE = 'usage: node tools/deploy/publish.mjs --environment <production|uat> [--dist dist] [--plan-only] [--max-writes 20000] [--min-pages 1] [--allow-deletes] [--concurrency 32] [--commit <sha>] [--time <ISO time>] [--run <id>] [--changed-out <file>] [--announce-all]';

/** The command line. `makeStore` and `env` are replaced in tests. */
export async function main(argv, { env = process.env, log = console.log, makeStore = null } = {}) {
  const options = parseArgs(argv, {
    values: ['environment', 'dist', 'max-writes', 'min-pages', 'concurrency', 'commit', 'time', 'run', 'changed-out'],
    flags: ['plan-only', 'allow-deletes', 'announce-all'],
  });
  if (!options.environment) throw Object.assign(new Error('--environment is needed'), { usage: true });
  const target = environment(options.environment);
  const time = options.time ?? new Date().toISOString();
  if (Number.isNaN(Date.parse(time))) throw Object.assign(new Error(`--time "${time}" is not a time`), { usage: true });
  const store = makeStore
    ? makeStore(target)
    : createStore(createS3({
      endpoint: r2Endpoint(env.CLOUDFLARE_ACCOUNT_ID), bucket: target.bucket,
      accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      onRetry: ({ what, attempt, attempts, wait, error }) => log(`${what}: attempt ${attempt} of ${attempts} failed (${error.message}); trying again in ${wait / 1000} s`),
    }));
  const result = await publish({
    store, dir: options.dist ?? 'dist', environmentName: target.name, planOnly: Boolean(options['plan-only']),
    maxWrites: wholeNumber(options['max-writes'], 'max-writes', { fallback: DEFAULT_MAX_WRITES }),
    minPages: wholeNumber(options['min-pages'], 'min-pages', { fallback: 1 }),
    allowDeletes: Boolean(options['allow-deletes']),
    concurrency: wholeNumber(options.concurrency, 'concurrency', { fallback: 32, min: 1 }),
    commit: options.commit ?? null, time, run: options.run ?? null, log,
  });
  if (options['changed-out']) {
    const every = options['announce-all'] ? Object.keys((await loadBuild(options.dist ?? 'dist')).files).map(pageAddress).filter((address) => address !== null) : [];
    const addresses = [...new Set([...result.plan.changedPages, ...every])].sort(byCodeUnit);
    if (options['announce-all']) log(`IndexNow is to be told of every page, not only of the changed ones: ${count(addresses.length)} addresses`);
    writeFileSync(options['changed-out'], addresses.map((address) => `${address}\n`).join(''));
  }
  if (env.GITHUB_OUTPUT) {
    appendFileSync(env.GITHUB_OUTPUT, `published=${result.published}\ndeploy_id=${result.id}\nwrites=${result.plan.writes.length}\ndeletes=${result.plan.deletes.length}\nclass_a=${result.plan.classA}\nfirst=${result.plan.first}\nchanged_pages=${result.plan.changedPages.length}\nrefused=${result.refused.length}\n`);
  }
  if (env.GITHUB_STEP_SUMMARY) {
    const lines = formatPlan(result.plan, { environmentName: target.name, bucket: target.bucket, commit: options.commit ?? null });
    const verdict = result.published ? `Published as deploy \`${result.id}\`.` : result.refused.length ? `Plan only. A real run would be **refused**: ${result.refused.join('; ')}.` : 'Plan only: nothing was written. A real run would pass every guard.';
    appendFileSync(env.GITHUB_STEP_SUMMARY, `\n### Publish to R2 (${target.name})\n\n\`\`\`\n${lines.join('\n')}\n\`\`\`\n\n${verdict}\n`);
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
