// The guards that keep the deploy tools inside the museum's own folder of its own two buckets, and the agreement
// between the tools' table of environments and the Worker's configuration files.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isMain, parseArgs, wholeNumber } from '../../tools/deploy/lib/args.mjs';
import { BUCKETS, ENVIRONMENTS, MEDIA_RELEASE, PRODUCTION_ORIGIN, REPOSITORY, environment } from '../../tools/deploy/lib/environments.mjs';
import { assertBucket, assertKey } from '../../tools/deploy/lib/guard.mjs';
import { fakeS3, testStore } from './helpers.js';

const OUTSIDE = [
  'site/index.html', 'egypt', 'egypt/', 'Egypt/site/index.html', 'egyptian/site/x', 'school/index.html', 'search/index.json',
  '/egypt/site/index.html', 'egypt/../school/index.html', 'egypt/site/../../school/x', 'egypt/./site/x', 'egypt//site/x',
  'egypt/site/', 'egypt/site/a b.html', 'egypt/site/%2e%2e/x', 'egypt/site/.env', 'egypt/site/a\\b', 'egypt/site/a?b',
  'egypt/site/a\nb', '', null, undefined, 7, `egypt/site/${'a'.repeat(1000)}`, 'egypt/other/x.json', 'egypt/x.json',
  'egypt/site', 'egypt/_meta/.hidden', 'egypt/media/.well-known/../x',
];

test('a key outside egypt/ is refused', () => {
  for (const key of OUTSIDE) assert.throws(() => assertKey(key), /refusing to touch/, JSON.stringify(key));
});

test('a plain key under egypt/ passes', () => {
  for (const key of ['egypt/site/index.html', 'egypt/site/place/aswan/index.html', 'egypt/media/met/1-960.avif', 'egypt/tiles/egypt.pmtiles', 'egypt/_meta/manifest.json', 'egypt/_meta/deploys/20261224T101500Z-04944d0.json', 'egypt/site/.well-known/security.txt']) {
    assert.equal(assertKey(key), key);
  }
});

test('only the two buckets of the museum are accepted', () => {
  assert.deepEqual([...BUCKETS].sort(), ['islam-museum-search', 'islam-museum-uat']);
  for (const bucket of BUCKETS) assert.equal(assertBucket(bucket), bucket);
  for (const bucket of ['islam-museum', 'islam-museum-search-2', 'islam-museum-uat/', 'ISLAM-MUSEUM-UAT', '', undefined, null]) assert.throws(() => assertBucket(bucket), /refusing the bucket/, String(bucket));
});

test('the store refuses a key outside egypt/ on every call, before any request', async () => {
  const s3 = fakeS3();
  const store = testStore(s3);
  for (const key of ['school/index.html', 'egypt/../school/x', 'site/index.html']) {
    await assert.rejects(store.readJson(key), /refusing to touch/);
    await assert.rejects(store.writeJson(key, {}), /refusing to touch/);
    await assert.rejects(store.uploadFile(key, { file: '/nowhere', size: 1, sha256: 'x' }, { contentType: 'text/plain' }), /refusing to touch/);
    await assert.rejects(store.remove(key), /refusing to touch/);
  }
  assert.deepEqual(s3.ops, []);
  assert.throws(() => testStore(s3, { bucket: 'islam-museum' }), /refusing the bucket/);
});

test('an environment is production or uat, by exact name', () => {
  assert.equal(environment('production').bucket, 'islam-museum-search');
  assert.equal(environment('uat').bucket, 'islam-museum-uat');
  assert.equal(PRODUCTION_ORIGIN, 'https://egypt.islam.museum');
  assert.equal(REPOSITORY, 'amado2k5/egypt-museum');
  assert.equal(MEDIA_RELEASE, 'media-packs');
  for (const name of ['prod', 'Production', '', 'toString', '__proto__', 'constructor']) assert.throws(() => environment(name), /unknown environment/, name);
});

/** The few values this test needs from a wrangler file, read with plain patterns. */
function wranglerFacts(file) {
  const text = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').split('\n').filter((line) => !line.trim().startsWith('#')).join('\n');
  const value = (pattern) => pattern.exec(text)?.[1] ?? null;
  return {
    text,
    name: value(/^name\s*=\s*"([^"]+)"/m),
    main: value(/^main\s*=\s*"([^"]+)"/m),
    date: value(/^compatibility_date\s*=\s*"([^"]+)"/m),
    pattern: value(/pattern\s*=\s*"([^"]+)"/),
    customDomain: /custom_domain\s*=\s*true/.test(text),
    binding: value(/\[\[r2_buckets\]\][^[]*?binding\s*=\s*"([^"]+)"/),
    bucket: value(/\[\[r2_buckets\]\][^[]*?bucket_name\s*=\s*"([^"]+)"/),
    robots: value(/^ROBOTS\s*=\s*"([^"]*)"/m),
    workersDev: value(/^workers_dev\s*=\s*(\w+)/m),
    previewUrls: value(/^preview_urls\s*=\s*(\w+)/m),
  };
}

test('the Worker configuration of each environment says what the tools say', () => {
  for (const env of Object.values(ENVIRONMENTS)) {
    const facts = wranglerFacts(env.config);
    assert.equal(facts.name, env.worker, env.config);
    assert.equal(facts.main, 'src/index.js');
    assert.equal(facts.pattern, env.host);
    assert.equal(facts.customDomain, true);
    assert.equal(facts.binding, 'SITE_BUCKET');
    assert.equal(facts.bucket, env.bucket);
    assert.equal(facts.robots, env.robots);
    assert.match(facts.date, /^\d{4}-\d{2}-\d{2}$/);
    // No second public address: only the custom domain reaches the Worker.
    assert.equal(facts.workersDev, 'false');
    assert.equal(facts.previewUrls, 'false');
    // The IndexNow key is a secret of the Worker, never a plain variable in a file.
    assert.doesNotMatch(facts.text, /INDEXNOW_KEY\s*=/);
    // The files hold no account id and no token.
    assert.doesNotMatch(facts.text, /account_id|api_token|[0-9a-f]{32}/i);
  }
  assert.equal(wranglerFacts(ENVIRONMENTS.production.config).robots, 'allow');
  assert.notEqual(wranglerFacts(ENVIRONMENTS.uat.config).robots, 'allow');
});

test('the graph Worker of each environment has no address of its own, and the site Worker of that environment binds it', () => {
  for (const env of Object.values(ENVIRONMENTS)) {
    const graph = wranglerFacts(env.graphConfig);
    assert.equal(graph.name, env.graphWorker, env.graphConfig);
    assert.equal(graph.main, 'src/index.js');
    // Only the site Worker reaches it: no route, no workers.dev address, no preview address.
    assert.doesNotMatch(graph.text, /^\s*(routes?|pattern)\s*=|custom_domain/m);
    assert.equal(graph.workersDev, 'false');
    assert.equal(graph.previewUrls, 'false');
    // It reads no bucket, and its connection is never in a file.
    assert.equal(graph.binding, null);
    assert.doesNotMatch(graph.text, /NEO4J_|account_id|api_token|[0-9a-f]{32}/i);
    const site = wranglerFacts(env.config);
    const services = [...site.text.matchAll(/\[\[services\]\]\s*binding\s*=\s*"([^"]+)"\s*service\s*=\s*"([^"]+)"/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(services, [['GRAPH', env.graphWorker]], env.config);
  }
  assert.notEqual(ENVIRONMENTS.production.graphWorker, ENVIRONMENTS.uat.graphWorker);
});

test('a configuration file names the workflow that deploys it', () => {
  for (const env of Object.values(ENVIRONMENTS)) {
    const workflow = env.name === 'uat' ? 'deploy-uat.yml' : 'deploy.yml';
    for (const file of [env.config, env.graphConfig]) {
      const text = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
      assert.match(text.replace(/\n# /g, ' '), new RegExp(`Deployed only by \\.github/workflows/${workflow.replace('.', '\\.')}[ ,]`), file);
      // Every workflow that a comment names is there, and the workflow that deploys the file does so.
      for (const [, named] of text.matchAll(/([a-z0-9-]+\.yml)/g)) readFileSync(new URL(`../../.github/workflows/${named}`, import.meta.url));
      assert.ok(readFileSync(new URL(`../../.github/workflows/${workflow}`, import.meta.url), 'utf8').includes(`wrangler deploy --config ${file}`), file);
    }
  }
});

test('a command line with a mistake is refused', () => {
  const spec = { values: ['dist', 'max-writes'], flags: ['plan-only'] };
  assert.deepEqual(parseArgs(['--dist', 'out', '--plan-only'], spec), { dist: 'out', 'plan-only': true });
  assert.deepEqual(parseArgs([], spec), {});
  for (const argv of [['--unknown'], ['--dist'], ['--dist', '--plan-only'], ['stray'], ['--dist', 'a', '--dist', 'b'], ['--plan-only', 'true']]) {
    assert.throws(() => parseArgs(argv, spec), (error) => error.usage === true, argv.join(' '));
  }
  assert.equal(wholeNumber('20000', 'max-writes', { fallback: 1 }), 20000);
  assert.equal(wholeNumber(undefined, 'max-writes', { fallback: 7 }), 7);
  assert.equal(wholeNumber('', 'max-writes', { fallback: 7 }), 7);
  for (const value of ['-1', '1.5', 'ten', '1e3', ' 5']) assert.throws(() => wholeNumber(value, 'max-writes', { fallback: 1 }), /whole number/, value);
  assert.throws(() => wholeNumber('0', 'concurrency', { fallback: 1, min: 1 }), /at least 1/);
  assert.equal(isMain('file:///nowhere/else.mjs'), false);
});
