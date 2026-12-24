// The stage copy of the documents on modern Egypt: pages under the content-safety rule stay out of the index.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BLOCKED, findBlocked } from '../tools/safety/blocked.ts';
import { MOSTLY, stagePages, WITHHELD, type Page } from '../tools/library/modern-stage.ts';

const bad = (t: string): boolean => t.includes('FORBIDDEN');
const page = (n: number, text: string): Page => ({ page: n, text, source: 'layer' });

test('a page under the rule loses its text; the other pages keep theirs', () => {
  const s = stagePages([page(1, 'Cotton prices in 1951.'), page(2, 'A FORBIDDEN name.'), page(3, ''), page(4, 'The Canal Zone.')], bad);
  assert.deepEqual(s.withheld, [2]);
  assert.equal(s.textPages, 3);
  assert.equal(s.mostly, false);
  assert.equal(s.pages[0].text, 'Cotton prices in 1951.');
  assert.deepEqual(s.pages[1], { page: 2, text: WITHHELD, source: 'layer', withheld: true });
  assert.equal(s.pages[2].text, '');
  assert.equal(s.pages[3].text, 'The Canal Zone.');
});

test('half the pages or more: the document is mostly about a listed organisation', () => {
  assert.equal(MOSTLY, 0.5);
  assert.equal(stagePages([page(1, 'FORBIDDEN'), page(2, 'text'), page(3, '')], bad).mostly, true);
  assert.equal(stagePages([page(1, 'FORBIDDEN'), page(2, 'text'), page(3, 'more')], bad).mostly, false);
  assert.equal(stagePages([page(1, ''), page(2, ' ')], bad).mostly, false);
  assert.equal(stagePages([], bad).mostly, false);
});

test('the sentence that replaces a page is itself clean, and the real list is the default', () => {
  assert.deepEqual(findBlocked(WITHHELD), []);
  assert.equal(BLOCKED.length > 0, true);
  const s = stagePages([page(1, 'The budget of 1952 and the price of cotton.')]);
  assert.deepEqual(s.withheld, []);
});

test('the tool writes pages.json and meta.json, leaves no book.txt, and removes what lost its label', () => {
  // The list of the repository names the documents; the test stages two of them from made-up text.
  const docs = JSON.parse(readFileSync('tools/library/modern-documents.json', 'utf8')).documents as { key: string; label?: string }[];
  const [a, b] = docs.filter((d) => d.label).map((d) => d.key);
  const dir = mkdtempSync(join(tmpdir(), 'modern-stage-'));
  try {
    const books = join(dir, 'books');
    const stage = join(dir, 'stage');
    for (const key of [a, b]) {
      mkdirSync(join(books, key), { recursive: true });
      writeFileSync(join(books, key, 'pages.json'), JSON.stringify([page(1, `The first page of ${key}.`), page(2, 'The second page.')]));
      writeFileSync(join(books, key, 'meta.json'), JSON.stringify({ pdf: `${key}.pdf`, pages: 2 }));
    }
    mkdirSync(join(stage, 'egypt-modern', 'not-in-the-list'), { recursive: true });
    mkdirSync(join(stage, 'egypt-modern', a), { recursive: true });
    writeFileSync(join(stage, 'egypt-modern', a, 'book.txt'), 'an old copy of the whole text');
    const run = (): string => execFileSync('node', ['tools/library/modern-stage.ts', '--stage', stage, '--books', books, '--report', join(dir, 'report.json')], { encoding: 'utf8' });
    const first = run();
    assert.match(first, /^2 documents in the stage folder of \d+ with a label \(2 written now\); 4 pages with text, 0 of them withheld in 0 documents/);
    assert.match(first, /removed from the stage folder: not-in-the-list/);
    assert.equal(existsSync(join(stage, 'egypt-modern', a, 'book.txt')), false);
    assert.equal(existsSync(join(stage, 'egypt-modern', 'not-in-the-list')), false);
    const meta = JSON.parse(readFileSync(join(stage, 'egypt-modern', a, 'meta.json'), 'utf8'));
    assert.deepEqual(meta, { pdf: `${a}.pdf`, pages: 2, withheld_pages: [] });
    assert.equal(JSON.parse(readFileSync(join(stage, 'egypt-modern', b, 'pages.json'), 'utf8'))[0].text, `The first page of ${b}.`);
    // A second run writes nothing: the stamp of a volume in the index stays as it is.
    assert.match(run(), /\(0 written now\)/);
    const report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8'));
    assert.equal(report.staged, 2);
    assert.equal(report.not_done.length > 0, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('without a stage folder the tool explains itself', () => {
  const r = spawnSync('node', ['tools/library/modern-stage.ts'], { encoding: 'utf8', env: { ...process.env, EGYPT_WORK: '' } });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /usage: node tools\/library\/modern-stage\.ts/);
});
