// The Connections explorer: the page and its script agree with each other and with the graph Worker.
// A plain script, because it reads the modules of the Worker, which are plain scripts too.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { connectionsUrl, exploreLink, inGraph, scriptStrings } from '../site/templates/connections.ts';
import { NOT_LOADED } from '../tools/graph/project.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';
import { ENDPOINTS } from '../workers/graph/src/handlers.js';
import { ID } from '../workers/graph/src/params.js';

const SCRIPT = readFileSync(join(ROOT, 'site', 'scripts', 'connections.js'), 'utf8');
const rec = (id, label = 'A record') => ({ id, cls: id.slice(0, id.indexOf('/')), label });

test('a record page links to the explorer only when the graph holds the record', () => {
  assert.ok(inGraph(rec('person/hatshepsut')));
  assert.ok(inGraph(rec('period/new-kingdom')));
  for (const cls of NOT_LOADED) assert.ok(!inGraph(rec(`${cls}/x`)), cls);
  // A story is made by the build from its text file; the sync never sees it.
  assert.ok(!inGraph(rec('story/walk-the-river')));
  assert.equal(exploreLink(rec('media/met-1')), '');
  const link = exploreLink(rec('person/hatshepsut', 'Hatshepsut'));
  assert.ok(link !== '' && link.s.includes('href="/connections/?id=person/hatshepsut"') && link.s.includes('Hatshepsut'));
});

test('the address of a view names one record, or two', () => {
  assert.equal(connectionsUrl('object/rosetta-stone'), '/connections/?id=object/rosetta-stone');
  assert.equal(connectionsUrl('person/a', 'place/b'), '/connections/?id=person/a&to=place/b');
});

test('the page gives the script every word that the script says, and no word that it does not say', () => {
  const given = new Set(Object.keys(scriptStrings()));
  const used = new Set();
  for (const m of SCRIPT.matchAll(/\bS\.([A-Za-z][A-Za-z0-9]*)/g)) used.add(m[1]);
  // The titles of the lines are read by a made key: S[`line.${dir}.${predicate}`].
  assert.match(SCRIPT, /S\[`line\.\$\{dir\}\.\$\{chain\.predicate\}`\]/);
  for (const dir of ['back', 'forward']) for (const p of ['child_of', 'follows', 'successor_of']) used.add(`line.${dir}.${p}`);
  assert.deepEqual([...used].filter((k) => !given.has(k)), [], 'the script reads a word that the page does not give');
  assert.deepEqual([...given].filter((k) => !used.has(k)), [], 'the page gives a word that the script does not read');
  for (const [k, v] of Object.entries(scriptStrings())) assert.ok(v.trim().length > 0, k);
});

test('the script asks the Worker only questions that the Worker answers, with ids of the Worker\'s form', () => {
  const asked = new Set([...SCRIPT.matchAll(/\bask\('([a-z]+)'/g)].map((m) => m[1]));
  assert.deepEqual([...asked].sort(), ['health', 'lineage', 'neighbours', 'path', 'provenance', 'search']);
  // `health` is answered by the service itself (workers/graph/src/service.js); the other five are the endpoints.
  for (const name of asked) assert.ok(name === 'health' || name in ENDPOINTS, name);
  assert.deepEqual(Object.keys(ENDPOINTS).filter((name) => !asked.has(name)), [], 'an endpoint that the explorer does not use');
  assert.ok(SCRIPT.includes(`const ID = ${String(ID)};`), 'the pattern of a record id is the Worker\'s pattern');
  assert.ok(SCRIPT.includes("const API = '/api/graph/';"));
});

test('while the graph service is away, or its database is empty, the page says that the service rests', () => {
  assert.match(scriptStrings().away, /graph service is resting.*every record page lists the connections/);
  // Every answer that is no success and no "no such record" gives that sentence, for a record and for the first view.
  assert.match(SCRIPT, /if \(!res\.ok\) return \{ away: true \};/);
  assert.match(SCRIPT, /if \(!answer\.data\) \{ if \(!id\) tell\(problem\(answer, ''\)\); return; \}/);
  // A service with an empty database answers `health` and has no time of a sync.
  assert.match(SCRIPT, /if \(!g\?\.synced\) \{ if \(!id\) tell\(S\.away\); return; \}/);
});

test('the lines that the explorer names are the lines that the Worker follows', async () => {
  const S = await import('../workers/graph/src/statements.js');
  const named = ['child_of', 'follows', 'successor_of'].map((p) => p.toUpperCase()).sort();
  assert.deepEqual([...S.LINEAGE_TYPES].sort(), named);
});
