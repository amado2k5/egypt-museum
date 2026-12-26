// The parts that the smoke test of a deploy asks for (tools/deploy/smoke-parts.mjs): the atlas with its land, the
// media of every family, the texts, and the graph service. A small whole museum is served by the local server, which
// runs the Worker's own code; the graph service is the graph Worker's own code over a stand-in database. Then one
// part after the other is taken away, and each time the test must be red and say in words what is missing.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { idxUrl } from '../../site/scripts/search-keys.js';
import { wordUrl } from '../../site/scripts/search-text.js';
import { GRAPH_QUESTION, GRAPH_RECORD, HEARTBEAT_HOURS, PARTS, familyOf, loadParts, mediaParts, partChecks } from '../../tools/deploy/smoke-parts.mjs';
import { main as smokeMain } from '../../tools/deploy/smoke.mjs';
import { listen } from '../../tools/dev/serve.mjs';
import { Neo4jClient, splitStatements } from '../../tools/graph/neo4j.ts';
import { project } from '../../tools/graph/project.ts';
import { sync } from '../../tools/graph/sync.ts';
import { allRecords } from '../../tools/ingest/lib/jsonl.ts';
import { handleRequest, heartbeat, forgetRevision } from '../../workers/graph/src/service.js';
import * as S from '../../workers/graph/src/statements.js';
import { FakeNeo4j } from '../graph-fake.ts';
import { bytesOf, makeFixture, sha256, siteFiles } from './helpers.js';

const ROOT = new URL('../../', import.meta.url);
const box = (brand, size, seed) => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from(`ftyp${brand}`, 'latin1'), bytesOf(size - 12, seed)]);
const LAND = {
  'black-land.pmtiles': Buffer.concat([Buffer.from('PMTiles\x03', 'latin1'), bytesOf(60_000, 1)]),
  'papyrus.pmtiles': Buffer.concat([Buffer.from('PMTiles\x03', 'latin1'), bytesOf(50_000, 2)]),
};
const MEDIA = {
  'met/1-960.avif': bytesOf(4096, 5), 'met/2-960.avif': bytesOf(3000, 6), 'description/1-960.avif': bytesOf(2000, 7), 'film/f-320.avif': bytesOf(900, 8),
  'film/f.mp4': box('isom', 80_000, 3), 'sound/s.m4a': box('M4A ', 30_000, 4), 'petrie/m.glb': Buffer.concat([Buffer.from('glTF', 'latin1'), bytesOf(5000, 9)]),
};
const PACK_OF = (k) => (k.startsWith('met/') ? 'pack-0001.tar' : k.startsWith('description/') ? 'plates-0001.tar' : 'av-0001.tar');

/** The files of a small whole museum: the site of the other tests, an atlas and texts. */
function wholeSite() {
  const page = (title, body) => `<!doctype html>\n<html lang="en"><head><title>${title}</title></head><body>${body}</body></html>\n`;
  return {
    ...siteFiles(),
    'places/atlas/index.html': page('The atlas', '<div id="atlas" data-index="/atlas/index.json" data-tiles-dark="/tiles/black-land.pmtiles" data-tiles-light="/tiles/papyrus.pmtiles"></div>'),
    'atlas/index.json': JSON.stringify({ v: 2, points: 2, top: '/atlas/top.json', files: [{ id: 'nile', file: '/atlas/nile.json', n: 1 }] }),
    'atlas/top.json': '[[24.1,32.9,"place/aswan","Aswan","s",1,60,""]]',
    'atlas/nile.json': '[[25.7,32.6,"place/luxor","Luxor","s",1,60,""]]',
    'search/index.json': JSON.stringify({ v: 1, split: [], common: [], sk: [], skCommon: [], provinces: [] }),
    'search/guides.json': JSON.stringify({ v: 1, k: {}, g: [] }),
    [idxUrl('aswan', new Set()).slice(1)]: JSON.stringify({ v: 1, r: [['/place/aswan/', 'Aswan', 'City', 1]], n: [0] }),
    'search/text/index.json': JSON.stringify({ v: 1, n: 2, per: 16, pages: 2, avg: 6, len: [6, 6], page: [0, 1] }),
    [wordUrl('nile').slice(1)]: JSON.stringify({ v: 1, w: { nile: [1, 2] } }),
    'search/text/p/0.json': JSON.stringify({ v: 1, p: [['/place/luxor/', 'Luxor', 'Luxor', '', 'Luxor stands on the east bank.'], ['/place/aswan/#a-river', 'Aswan', 'Aswan', 'The river', 'The Nile leaves the First Cataract here.']] }),
  };
}

/** The graph Worker's own code on this machine, over a stand-in database. */
async function graphService(t, { secrets = true } = {}) {
  const fake = new FakeNeo4j({ statements: S.STATEMENTS, lists: S });
  const uri = 'neo4j+s://graph.local.test';
  const env = { ENVIRONMENT: 'test', MUSEUM: 'egypt-museum', ALLOWED_ORIGINS: 'localhost', CACHE_SECONDS: '0', ...(secrets ? { NEO4J_URI: uri, NEO4J_USERNAME: fake.username, NEO4J_PASSWORD: fake.password, NEO4J_DATABASE: fake.database } : {}) };
  const server = createServer(async (req, res) => {
    forgetRevision();
    const answer = await handleRequest(new Request(`http://127.0.0.1${req.url}`, { method: req.method }), env, {}, { fetch: fake.fetch, cache: null });
    res.writeHead(answer.status, Object.fromEntries(answer.headers));
    res.end(Buffer.from(await answer.arrayBuffer()));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise((done) => server.close(done)));
  // Three invented records around the record of the fixed question, loaded by the real sync.
  const load = async () => {
    const record = (id, kind, label, rel = []) => ({ id, kind, label, imp: 1, src: [{ id: 'source/test-notes' }], prov: { by: 'test/fixture', v: 1 }, rel });
    const want = project([record(GRAPH_RECORD, 'human', 'Hatshepsut', [['child_of', 'person/thutmose-i'], ['buried_in', 'place/luxor']]), record('person/thutmose-i', 'human', 'Thutmose I'), record('place/luxor', 'city', 'Luxor')]);
    const client = new Neo4jClient({ uri, username: fake.username, password: fake.password, database: fake.database }, { fetch: fake.fetch, sleep: async () => {} });
    await sync(client, want, {
      dryRun: false, allowLargeDelete: true, minNodes: 1, batch: 500, page: 500, commit: '0'.repeat(40), at: () => new Date().toISOString(), stamp: 'egypt-museum',
      schema: splitStatements(readFileSync(new URL('tools/graph/schema.cypher', ROOT), 'utf8')), log: () => {},
    });
  };
  return { fake, env, load, origin: `http://127.0.0.1:${server.address().port}`, beat: (now) => heartbeat(env, { fetch: fake.fetch, now }) };
}

/** The small whole museum on a server, with its lists. `without` leaves files out of the build, the media or the land. */
async function museum(t, { without = [], graph = null, build = wholeSite() } = {}) {
  const left = (files) => Object.fromEntries(Object.entries(files).filter(([path]) => !without.includes(path)));
  const fx = await makeFixture({ files: left(build), media: left(MEDIA), tiles: left(LAND) });
  t.after(fx.remove);
  const index = join(fx.root, 'derived-media');
  await mkdir(index);
  const lines = Object.entries(MEDIA).map(([k, bytes]) => `${JSON.stringify({ k, h: sha256(bytes), n: bytes.length, p: PACK_OF(k) })}\n`);
  await writeFile(join(index, 'files-00.jsonl'), lines.slice(0, 3).join(''));
  await writeFile(join(index, 'files-av00.jsonl'), lines.slice(3).join(''));
  const tiles = join(fx.root, 'tiles.json');
  await writeFile(tiles, JSON.stringify({ v: 1, archives: Object.entries(LAND).map(([name, bytes]) => ({ name, sha256: sha256(bytes), bytes: bytes.length })) }));
  const site = await listen({ dist: fx.dist, media: fx.media, tiles: fx.tiles, graph });
  t.after(site.close);
  const summary = join(fx.root, 'summary.md');
  const run = async (options = []) => {
    const out = [];
    const code = await smokeMain(['--origin', site.origin, '--dist', fx.dist, '--media-index', index, '--tiles', tiles, '--parts', PARTS.join(','), ...options], { env: { GITHUB_STEP_SUMMARY: summary }, log: (line) => out.push(line) });
    return { code, text: out.join('\n'), failures: out.filter((line) => line.startsWith('FAIL')), warnings: out.filter((line) => line.startsWith('::warning::')), summary: existsSync(summary) ? await readFile(summary, 'utf8') : '' };
  };
  return { ...fx, index, tilesList: tiles, origin: site.origin, run };
}

test('a whole museum passes, with every part asked for', async (t) => {
  const graph = await graphService(t);
  await graph.load();
  await graph.beat();
  const site = await museum(t, { graph: graph.origin });
  const { code, text, warnings, summary } = await site.run();
  assert.equal(code, 0, text);
  assert.deepEqual(warnings, []);
  for (const name of [
    'the atlas: its page answers and names the land under it', 'the atlas: its index /atlas/index.json answers and lists places', 'the atlas: its index is the one of this build',
    'the atlas: the points of /atlas/top.json', 'the atlas: the points of /atlas/nile.json',
    'the land under the atlas: the first part of /tiles/black-land.pmtiles', 'the land under the atlas: the last part of /tiles/papyrus.pmtiles',
    'a picture of the family "pack": /media/met/2-960.avif', 'a picture of the family "plates": /media/description/1-960.avif', 'a picture of the family "av": /media/film/f-320.avif',
    'a 3D model: /media/petrie/m.glb', 'a film: the first part of /media/film/f.mp4', 'a film: the last part of /media/film/f.mp4', 'a sound: the first part of /media/sound/s.m4a',
    'the search: /search/index.json answers', 'the search: /search/guides.json is the one of this build', 'the search: "Aswan" finds /place/aswan/',
    'the texts: their index /search/text/index.json answers', 'the texts: a search for "Nile" finds passages', 'the texts: the passage found is in /search/text/p/0.json and its page answers',
    'the graph service: /api/graph/health is answered by the graph Worker', `the graph service: a fixed question is answered (${GRAPH_QUESTION})`,
  ]) assert.ok(text.includes(`ok    ${name}`), `missing check: ${name}\n${text}`);
  assert.match(summary, /Passed: all \d+ checks\./);
});

test('one missing part makes the test red, and the sentence says what is missing', async (t) => {
  const graph = await graphService(t);
  await graph.load();
  await graph.beat();
  const cases = [
    [['papyrus.pmtiles'], /the land under the atlas: the first part of \/tiles\/papyrus\.pmtiles {2}\(it is not in the bucket: run the workflow "Media"/, 2],
    [['places/atlas/index.html'], /the atlas: its page answers and names the land under it {2}\(HTTP 404\)/, 1],
    [['atlas/index.json'], /its index \/atlas\/index\.json answers and lists places {2}\(HTTP 404, not a JSON file: the atlas would show no place\)/, 1],
    [['atlas/nile.json'], /the points of \/atlas\/nile\.json {2}\(HTTP 404/, 1],
    [['description/1-960.avif'], /a picture of the family "plates": \/media\/description\/1-960\.avif {2}\(it is not in the bucket: run the workflow "Media"/, 1, 'media-sample'],
    [['petrie/m.glb'], /a 3D model: \/media\/petrie\/m\.glb {2}\(it is not in the bucket/, 1, 'media-sample'],
    [['film/f.mp4'], /a film: the first part of \/media\/film\/f\.mp4 {2}\(it is not in the bucket/, 2, 'media-sample'],
    [['search/index.json'], /the search: \/search\/index\.json answers .*the search would find nothing/, 1],
    [[idxUrl('aswan', new Set()).slice(1)], /the search: "Aswan" finds \/place\/aswan\/ {2}\(the files of the name are missing/, 1],
    [['search/text/index.json'], /the texts: their index .* the search in the texts would find nothing/, 1],
    [[wordUrl('nile').slice(1)], /the texts: a search for "Nile" finds passages {2}\(no passage was found/, 1],
    [['search/text/p/0.json'], /the texts: the passage found is in \/search\/text\/p\/0\.json/, 1],
  ];
  for (const [without, pattern, count, also] of cases) {
    const site = await museum(t, { without, graph: graph.origin });
    const { code, text, failures, summary } = await site.run();
    assert.equal(code, 1, `${without} is missing and the test passed\n${text}`);
    const own = also === 'media-sample' ? failures.filter((line) => !/^FAIL {2}(\/media\/|a range request for \/media\/)/.test(line)) : failures;
    assert.equal(own.length, count, `${without}:\n${failures.join('\n')}`);
    assert.match(own.join('\n'), pattern);
    assert.match(summary, /\*\*Failed: \d+ of \d+ checks\.\*\*/);
  }
});

test('a file that is there and is not the right one is red too', async (t) => {
  const graph = await graphService(t);
  await graph.load();
  const site = await museum(t, { graph: graph.origin });
  // The land is another archive; the model has other bytes; the film is not a film.
  await writeFile(join(site.tiles, 'black-land.pmtiles'), LAND['papyrus.pmtiles']);
  await writeFile(join(site.media, 'petrie/m.glb'), Buffer.concat([Buffer.from('glTF', 'latin1'), bytesOf(5000, 1)]));
  await writeFile(join(site.media, 'film/f.mp4'), bytesOf(80_000, 1));
  const { failures } = await site.run();
  const text = failures.join('\n');
  assert.match(text, /the first part of \/tiles\/black-land\.pmtiles {2}\(content-range bytes 0-16383\/50008 \(the file of the list has 60008 bytes\)/);
  assert.match(text, /a 3D model: .*its bytes are not the ones that the media index gives/);
  assert.match(text, /a film: the first part of .*the file does not begin as a file of its kind does/);
});

test('an empty or a resting database is a warning; a graph Worker with no connection, or none, is red', async (t) => {
  // Empty: the site passes, and the warning names the workflow to start.
  const empty = await graphService(t);
  const first = await (await museum(t, { graph: empty.origin })).run();
  assert.equal(first.code, 0, first.text);
  assert.equal(first.warnings.length, 1);
  assert.match(first.warnings[0], /THE GRAPH DATABASE IS EMPTY.*every other page is complete\. Start the workflow "Neo4j sync" on main/);
  assert.match(first.summary, /> \[!WARNING\]\n> THE GRAPH DATABASE IS EMPTY/);
  // Paused: no answer, an answer with no result, or an error of the database.
  for (const failure of [{ kind: 'network', code: 'ENOTFOUND' }, { kind: 'status', status: 503 }, { kind: 'status', status: 404 }, { kind: 'neo4j', code: 'Neo.TransientError.General.DatabaseUnavailable', message: 'x', status: 503 }]) {
    const paused = await graphService(t);
    await paused.load();
    for (let i = 0; i < 4; i++) paused.fake.failures.push(failure);
    const run = await (await museum(t, { graph: paused.origin })).run();
    assert.equal(run.code, 0, run.text);
    assert.equal(run.warnings.length, 1, run.text);
    assert.match(run.warnings[0], /THE GRAPH DATABASE IS RESTING \("The graph database [^"]+"\).*press the resume button/);
  }
  // The secrets did not reach the graph Worker.
  const bare = await graphService(t, { secrets: false });
  const unset = await (await museum(t, { graph: bare.origin })).run();
  assert.equal(unset.code, 1);
  assert.match(unset.failures.join('\n'), /one of the secrets NEO4J_URI, NEO4J_USERNAME, NEO4J_PASSWORD, NEO4J_DATABASE did not reach it/);
  // The secrets are of another instance.
  const wrong = await graphService(t);
  wrong.env.NEO4J_PASSWORD = 'another';
  const refused = await (await museum(t, { graph: wrong.origin })).run();
  assert.equal(refused.code, 1);
  assert.match(refused.failures.join('\n'), /the database refused the name or the password/);
  assert.doesNotMatch(refused.text, /another/);
  // The site Worker has no binding.
  const none = await (await museum(t)).run();
  assert.equal(none.code, 1);
  assert.match(none.failures.join('\n'), /the site Worker has no binding to the graph Worker/);
});

test('an old heartbeat is a warning', async (t) => {
  const graph = await graphService(t);
  await graph.load();
  await graph.beat(() => Date.now() - (HEARTBEAT_HOURS + 1) * 3_600_000);
  const { code, warnings } = await (await museum(t, { graph: graph.origin })).run();
  assert.equal(code, 0);
  assert.match(warnings.join('\n'), /The last heartbeat of the graph database is of .*Neo4j keep awake/);
});

test('the parts are asked for by name, and only when they are asked for', async (t) => {
  const site = await museum(t, { without: ['papyrus.pmtiles', 'film/f.mp4'] });
  const calls = [];
  const none = await partChecks({ parts: [], get: async (path) => { calls.push(path); }, ...(await loadParts({ parts: [], tilesList: '/nowhere', mediaIndex: '/nowhere' })) });
  assert.deepEqual([none.checks, none.warnings, calls], [[], [], []]);
  for (const parts of ['atlas,film', 'graph,', 'Atlas']) await assert.rejects(smokeMain(['--origin', site.origin, '--parts', parts], { env: {}, log: () => {} }), (error) => error.usage === true && /the parts are atlas, media, search, texts, graph/.test(error.message), parts);
  assert.equal(familyOf('pack-0007.tar'), 'pack');
  assert.equal(familyOf('plates-0001.tar'), 'plates');
});

test('the media index and the records in git hold what a deploy asks for', async () => {
  const media = await mediaParts(new URL('derived/media', ROOT).pathname);
  assert.deepEqual(media.pictures.map((p) => p.family), ['av', 'later', 'pack', 'plates', 'share']);
  assert.match(media.model.k, /\.glb$/);
  assert.match(media.film.k, /\.mp4$/);
  assert.match(media.sound.k, /\.m4a$/);
  // The record of the fixed question is a record of the museum.
  assert.ok([...allRecords(['person'])].some((r) => r.id === GRAPH_RECORD));
  // An index with no film: the media are not whole, and the test says so.
  const dir = await mkdtemp(join(tmpdir(), 'egypt-index-'));
  try {
    await writeFile(join(dir, 'files-00.jsonl'), `${JSON.stringify({ k: 'met/1-960.avif', h: 'a'.repeat(64), n: 1, p: 'pack-0001.tar' })}\n`);
    const few = await mediaParts(dir);
    const { checks } = await partChecks({ parts: ['media'], get: async () => new Response('x', { headers: { 'content-type': 'image/avif' } }), media: few });
    assert.deepEqual(checks.filter((c) => !c.ok && c.name.startsWith('media:')).map((c) => c.name), ['media: the index lists a 3D model', 'media: the index lists a film', 'media: the index lists a sound']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
