import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { citeProblems, citesFile } from '../tools/check/cites.ts';
import { findMarkers, parseMarker, sentenceHash, withoutMarkers } from '../tools/cite/markers.ts';

const ROOT = resolve(import.meta.dirname, '..');
type Want = { line: number; slug: string; loc: string; sentence: string; hint?: string[]; error?: boolean };
const vectors = JSON.parse(readFileSync(resolve(ROOT, 'tests/cite/vectors.json'), 'utf8')) as {
  hashes: { sentence: string; hash: string }[];
  markers: { body: string; want?: Record<string, unknown>; error?: boolean }[];
  files: { name: string; text: string; want: Want[] }[];
};

test('the hash of a sentence is the start of its SHA-256', () => {
  for (const { sentence, hash } of vectors.hashes) assert.equal(sentenceHash(sentence), hash, sentence);
  assert.equal(sentenceHash('e\u0301'), sentenceHash('\u00e9'), 'the hash does not depend on the Unicode form');
});

test('the inside of a marker is read as the shared cases say', () => {
  for (const { body, want, error } of vectors.markers) {
    const got = parseMarker(body);
    if (error) assert.ok(got.error, `"${body}" must be refused`);
    else assert.deepEqual(got, want, body);
  }
});

test('markers and their sentences are found as the shared cases say', () => {
  for (const { name, text, want } of vectors.files) {
    const got = findMarkers(text);
    assert.equal(got.length, want.length, name);
    got.forEach((m, i) => {
      const w = want[i];
      assert.equal(m.line, w.line, `${name}: line`);
      assert.equal(m.slug, w.slug, `${name}: slug`);
      assert.equal(m.sentence, w.sentence, `${name}: sentence`);
      assert.equal(m.hash, sentenceHash(w.sentence), `${name}: hash`);
      assert.equal(Boolean(m.error), Boolean(w.error), `${name}: error (${m.error})`);
      if (!w.error) assert.equal(m.loc, w.loc, `${name}: locator`);
      assert.deepEqual(m.hint, w.hint, `${name}: hint`);
    });
  }
});

test('the text without markers reads as plain prose', () => {
  assert.equal(withoutMarkers('She built at Karnak {cite:a p.1}. It stands. {cite:b}{cite:c}'),
    'She built at Karnak. It stands.');
});

const PROSE = 'Hatshepsut ruled for about 22 years. {cite:breasted-history p.250}\n\nHer temple is at Deir el-Bahari. {cite:wikidata Q1}\n';
const SOURCES = new Set(['source/breasted-history', 'source/wikidata']);
const stored = (entries: object[]): string => JSON.stringify({ v: 1, cites: entries });
const GOOD = [
  { s: 'source/breasted-history', loc: 'p.250', hash: sentenceHash('Hatshepsut ruled for about 22 years.'), status: 'verified' },
  { s: 'source/wikidata', loc: 'Q1', hash: sentenceHash('Her temple is at Deir el-Bahari.'), status: 'unverifiable-by-index' },
];

test('the check passes when every marker has a good result', () => {
  assert.equal(citesFile('content/en/person/hatshepsut.md'), 'content/en/person/hatshepsut.cites.json');
  assert.deepEqual(citeProblems('content/en/person/x.md', PROSE, stored(GOOD), SOURCES), []);
  assert.deepEqual(citeProblems('content/en/pages/about.md', 'No citation here.\n', null, SOURCES), []);
});

test('a marker without its word "cite:" is a problem, and the braces of a page template are not', () => {
  assert.match(citeProblems('content/en/person/x.md', 'He read it. {budge-the-rosetta-stone "Berenice"}\n', null, SOURCES)[0]?.message ?? '', /is the word "cite:" missing/);
  assert.deepEqual(citeProblems('content/en/pages/data.md', 'The museum has {{n:records}} records.\n', null, SOURCES), []);
});

test('the check fails when the results are missing, old or bad', () => {
  const file = 'content/en/person/x.md';
  const messages = (s: string | null, prose = PROSE, sources = SOURCES): string[] =>
    citeProblems(file, prose, s, sources).map((p) => p.message);
  assert.equal(messages(null).length, 2, 'no file of results');
  assert.match(messages(null)[0], /no checked result/);
  // The sentence changed after the check.
  const changed = PROSE.replace('about 22 years', 'about 21 years');
  const afterChange = citeProblems(file, changed, stored(GOOD), SOURCES);
  assert.equal(afterChange.length, 2, 'one marker without a result and one result without a marker');
  assert.equal(afterChange[0].line, 1);
  // The locator changed after the check.
  assert.equal(messages(stored(GOOD), PROSE.replace('p.250', 'p.251')).length, 2);
  for (const status of ['page-missing', 'terms-missing', 'source-missing']) {
    const bad = [{ ...GOOD[0], status }, GOOD[1]];
    assert.deepEqual(messages(stored(bad)), [`{cite:breasted-history p.250}: the citation checker says "${status}"`]);
  }
  assert.match(messages(stored([{ ...GOOD[0], status: 'fine' }, GOOD[1]]))[0], /unknown status/);
  assert.match(messages(stored(GOOD), PROSE, new Set(['source/wikidata']))[0], /no record source\/breasted-history/);
  assert.match(messages('not json')[0], /not a file of checked citations/);
  assert.match(messages(stored(GOOD), 'A marker with a bad page. {cite:wikidata p.1-2}\n')[0], /not a volume and a page/);
  assert.match(messages(stored(GOOD), 'No citation is left.\n')[0], /holds 2 result\(s\)/);
  // A marker of Wikidata that names no entity says nothing; one of them stood in a text of set 38.
  for (const empty of ['{cite:wikidata }', '{cite:wikidata}', '{cite:wikidata P106}']) {
    assert.match(messages(stored(GOOD), `A philosopher of Egypt. ${empty}\n`)[0], /names one entity/);
  }
});

test('the Python side of the citation tools passes its unit tests', () => {
  const run = spawnSync('python3', ['tests/cite/test_cite.py'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(run.error, undefined, 'python3 must be on the path: the citation tools are written in Python');
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
});
