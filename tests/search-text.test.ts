// The search in the texts of the museum (site/scripts/search-text.js, site/lib/texts.ts, docs/engineering/11, section 7).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountSection, anchorHeadings, Notes } from '../site/lib/prose.ts';
import type { Out } from '../site/lib/out.ts';
import type { Store } from '../site/lib/store.ts';
import { emitTexts, partsOf, plainOf, PASSAGES_PER_FILE, type TextPage } from '../site/lib/texts.ts';
import { snippet, stem, termsOf, textLookup, wordsOf, type PassageFile, type TextIndex, type WordFile } from '../site/scripts/search-text.js';

/** Builds an index of some pages in memory, and gives the function that loads its files. */
function build(texts: TextPage[]) {
  const files = new Map<string, unknown>();
  const out = { write: (path: string, body: string) => { files.set(`/${path}`, JSON.parse(body)); } } as unknown as Out;
  const counts = emitTexts({ texts } as unknown as Store, out);
  const load = (url: string) => (files.get(url) ?? null) as WordFile | null;
  const index = files.get('/search/text/index.json') as TextIndex;
  const passage = (n: number) => (files.get(`/search/text/p/${Math.floor(n / index.per)}.json`) as PassageFile).p[n % index.per];
  const find = async (q: string) => { const r = await textLookup(q, index, load); return { ...r, urls: r.hits.map((n) => passage(n)[0]) }; };
  return { counts, index, find, passage, files };
}
const page = (url: string, title: string, ...parts: [string, string, string][]): TextPage =>
  ({ url, title, kind: 'Story', parts: parts.map(([id, heading, html]) => ({ id, heading, html })) });

test('a word is filed under its singular, and nothing else is cut', () => {
  assert.deepEqual(['canals', 'cities', 'churches', 'boxes', 'gods', 'year', 'years'].map(stem), ['canal', 'city', 'church', 'box', 'god', 'year', 'year']);
  // Words that end in s and are no plurals stay as they are.
  assert.deepEqual(['cross', 'status', 'basis', 'gas', 'his'].map(stem), ['cross', 'status', 'basis', 'gas', 'his']);
  assert.deepEqual(['farmer', 'farming', 'farm'].map(stem), ['farmer', 'farming', 'farm']);
  assert.equal(stem('القاهره'), 'قاهره');
  assert.equal(stem('والقاهره'), 'قاهره');
  assert.deepEqual(wordsOf('The farmers of the Delta sowed clover in 1517.'), ['farmer', 'delta', 'sowed', 'clover', '1517']);
  assert.deepEqual(termsOf('the canals and the canal').map((x) => x.s), ['canal']);
  assert.deepEqual(termsOf('of the'), []);
});

test('the text of a passage is what a reader sees, without the numbers of the notes', () => {
  assert.equal(plainOf('<p>Wheat &amp; barley<sup class="cite"><a href="#src-1" aria-label="Source 1">1</a></sup>.</p><p>Then <bdi lang="ar" dir="rtl">برسيم</bdi>, the farmer&#39;s clover.</p>'),
    "Wheat & barley. Then برسيم, the farmer's clover.");
});

test('each heading of an account has an anchor, and the text is cut there', () => {
  assert.equal(anchorHeadings('<h3>Work &amp; water</h3><h3>Work, water</h3>'), '<h3 id="a-work-water">Work &amp; water</h3><h3 id="a-work-water-2">Work, water</h3>');
  assert.equal(anchorHeadings('<h3>١٢٣</h3>'), '<h3 id="a-part">١٢٣</h3>');
  let taken = '';
  const html = accountSection('---\nby: M\nwritten: 2026-12-24\n---\nThe opening.\n\n## The canal\n\nThey dug.\n\n## The dam\n\nThey built.\n', 'x.md', new Notes(), null, (x) => { taken = x; }).s;
  assert.match(html, /<h3 id="a-the-canal">The canal<\/h3>/);
  assert.deepEqual(partsOf(taken, 'h-account').map((p) => [p.id, p.heading, plainOf(p.html)]),
    [['h-account', '', 'The opening.'], ['a-the-canal', 'The canal', 'They dug.'], ['a-the-dam', 'The dam', 'They built.']]);
  // The line that says who wrote the text is not a part of the text.
  assert.doesNotMatch(taken, /written/);
});

test('a query finds the passages that hold all its words, the best first', async () => {
  const { find, counts, index } = build([
    page('/story/fields/', 'The fields', ['', '', '<p>A story of farming.</p>'], ['s-1', 'Clover and cotton', '<p>Farmers cut the clover before the cotton was sown.</p>'], ['s-2', 'Tax', '<p>The tax on the canals was paid in wheat.</p>']),
    page('/period/ottoman/', 'Ottoman Egypt', ['h-account', '', '<p>A canal and its clover, and a long list of other things: soldiers, ships, coffee, sugar, linen, paper, courts, judges.</p>']),
  ]);
  assert.equal(counts.passages, 4);
  assert.equal(index.pages, 2);
  assert.deepEqual((await find('clover')).urls, ['/story/fields/#s-1', '/period/ottoman/#h-account']);
  assert.deepEqual((await find('clover canal')).urls, ['/period/ottoman/#h-account']);
  // "canal" finds "canals", and a beginning finds the longer word.
  assert.deepEqual((await find('canal tax')).urls, ['/story/fields/#s-2']);
  assert.ok((await find('farm')).urls.includes('/story/fields/#s-1'));
  assert.deepEqual((await find('far')).urls, []);
  // No passage holds all the words: the ones with the most of them, and at least half.
  const some = await find('clover cotton railway');
  assert.equal(some.all, false);
  assert.deepEqual(some.urls, ['/story/fields/#s-1']);
  assert.deepEqual((await find('clover railway aeroplane')).urls, []);
  assert.deepEqual((await find('the of')).urls, []);
  // A word of the page's title and of the heading counts for the passage.
  assert.deepEqual((await find('ottoman')).urls, ['/period/ottoman/#h-account']);
});

test('one page does not fill the list', async () => {
  const many = page('/story/a/', 'A', ...Array.from({ length: 6 }, (_, i): [string, string, string] => [`s-${i + 1}`, 'Bread', '<p>Bread, bread and bread.</p>']));
  const { find } = build([many, page('/story/b/', 'B', ['s-1', 'Food', '<p>There was bread and a great many other things to eat on that day in the town.</p>'])]);
  const { urls } = await find('bread');
  assert.equal(urls.length, 7);
  assert.equal(urls.indexOf('/story/b/#s-1'), 2);
});

test('the formulas of honour are shown and are not looked up', async () => {
  const { find, passage } = build([page('/period/x/', 'X', ['a', 'Conquest', '<p>Amr ibn al-As (may God be pleased with him) led the army. The Prophet <span class="hon" lang="ar">\uFDFA</span> had died.</p>'])]);
  assert.deepEqual((await find('pleased')).urls, []);
  assert.deepEqual((await find('amr army')).urls, ['/period/x/#a']);
  assert.match(passage(0)[4], /\(may God be pleased with him\)/);
  assert.match(passage(0)[4], /\uFDFA/);
});

test('a page that hands in its text twice stops the build, and long lists go into several files', () => {
  assert.throws(() => build([page('/a/', 'A', ['', '', 'x y']), page('/a/', 'A', ['', '', 'x y'])]), /twice/);
  const { files, index } = build(Array.from({ length: PASSAGES_PER_FILE + 1 }, (_, i) => page(`/p${String(i).padStart(3, '0')}/`, 'P', ['', '', '<p>Some words here.</p>'])));
  assert.equal(index.n, PASSAGES_PER_FILE + 1);
  assert.ok(files.has('/search/text/p/1.json'));
});

test('the piece that a result shows holds the words, marked, and says where it was cut', () => {
  const text = `${'word '.repeat(60)}then the farmers’ canals were cleaned ${'word '.repeat(60)}`.trim();
  const parts = snippet(text, termsOf('canal farmers'));
  assert.deepEqual(parts.filter((p) => p[1]).map((p) => p[0]), ['farmers’', 'canals']);
  assert.ok(parts[0][0].startsWith('… '));
  assert.ok(parts[parts.length - 1][0].endsWith(' …'));
  assert.ok(parts.map((p) => p[0]).join('').split(' ').length <= 36);
  // A short text is shown whole.
  assert.deepEqual(snippet('Bread and beer.', termsOf('beer')), [['Bread and ', false], ['beer.', true]]);
});
