// The names of kings (tools/ingest/lib/royal-names.ts). Every code in these tests is a line of the fixture
// tests/fixtures/hiero/wikipedia-royal-names.jsonl; no code is typed here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ENCLOSURE_OPENERS, SEREKH_END, codePoints } from '../site/lib/hiero/chars.ts';
import { mdcToUnicode } from '../site/lib/hiero/mdc.ts';
import {
  byArticle, framedMdc, hasRing, joinArticle, KIND_OF, KINDS, namesOfArticle, prefixStrings, revisionUrl, royalLine,
  royalSrc, TEMPLATE_FRAME, type FixtureRow,
} from '../tools/ingest/lib/royal-names.ts';

const ROWS = readFileSync(new URL('./fixtures/hiero/wikipedia-royal-names.jsonl', import.meta.url), 'utf8')
  .trim().split('\n').map((l) => JSON.parse(l) as FixtureRow);
const ARTICLES = byArticle(ROWS);
const PREFIXES = prefixStrings(ROWS);
const of = (article: string) => namesOfArticle(ARTICLES.get(article)!, PREFIXES);
const row = (article: string, parameter: string) => ROWS.find((r) => r.article === article && r.parameter === parameter)!;
const firstKind = (text: string) => ENCLOSURE_OPENERS.get(codePoints(text)[0]);

test('byArticle keeps every row and the order of the file', () => {
  assert.equal(ARTICLES.size, 373);
  assert.equal([...ARTICLES.values()].reduce((n, l) => n + l.length, 0), ROWS.length);
  assert.deepEqual(ARTICLES.get('Khufu')!.map((r) => r.mdc), ROWS.filter((r) => r.article === 'Khufu').map((r) => r.mdc));
});

test('every name parameter has a kind, and the frames belong to name parameters', () => {
  for (const p of Object.keys(KIND_OF)) assert.ok(KINDS.includes(KIND_OF[p]), p);
  for (const p of Object.keys(TEMPLATE_FRAME)) assert.ok(p in KIND_OF && p.endsWith('_hiero'), p);
  assert.equal(KIND_OF.prenomen, 'throne');
  assert.equal(KIND_OF.nomen_hiero, 'birth');
  assert.equal(KIND_OF.nebty, 'nebty');
  assert.equal(KIND_OF.horus_prefix, undefined);
});

test('hasRing sees the ring that a code brings with it', () => {
  assert.equal(hasRing(row('Khufu', 'prenomen').mdc), true);
  assert.equal(hasRing(row('Hatshepsut', 'prenomen_hiero').mdc), false);
});

test('framedMdc puts the frame of the template around the code and removes the separators at its ends', () => {
  const throne = row('Hatshepsut', 'prenomen_hiero').mdc;
  assert.equal(framedMdc(throne, 'cartouche'), `<-${throne}->`);
  assert.equal(framedMdc(throne, 'serekh'), `<S-${throne}->`);
  assert.equal(framedMdc(throne, undefined), throne);
  assert.equal(framedMdc(`-${throne}- `, 'cartouche'), `<-${throne}->`);
});

test('a name of a "_hiero" parameter gets the frame of the template; the code stays as the source gives it', () => {
  const a = of('Hatshepsut');
  assert.deepEqual(a.names.map((n) => n.kind), ['horus', 'nebty', 'golden', 'throne', 'birth']);
  const throne = a.names.find((n) => n.kind === 'throne')!;
  assert.equal(throne.mdc, row('Hatshepsut', 'prenomen_hiero').mdc);
  assert.equal(throne.frame, 'cartouche');
  assert.equal(throne.text, mdcToUnicode(`<-${throne.mdc}->`).text);
  assert.equal(firstKind(throne.text), 'cartouche');
  const horus = a.names.find((n) => n.kind === 'horus')!;
  assert.equal(horus.frame, 'serekh');
  // A serekh opens as an enclosure does and ends with the palace front.
  assert.ok(firstKind(horus.text) !== undefined);
  assert.equal(codePoints(horus.text).at(-1), SEREKH_END);
  // The Two Ladies name and the Golden Horus name have no frame.
  for (const kind of ['nebty', 'golden'] as const) {
    const n = a.names.find((x) => x.kind === kind)!;
    assert.equal(n.frame, undefined);
    assert.equal(firstKind(n.text), undefined);
  }
  assert.equal(a.article, 'Hatshepsut');
  assert.equal(a.revision, row('Hatshepsut', 'prenomen_hiero').revision);
  assert.match(a.date, /^\d{4}-\d{2}-\d{2}$/);
});

test('a code with its own ring gets no second frame', () => {
  const a = of('Khufu');
  const thrones = a.names.filter((n) => n.kind === 'throne');
  assert.equal(thrones.length, ARTICLES.get('Khufu')!.filter((r) => r.parameter === 'prenomen').length);
  for (const n of thrones) {
    assert.equal(n.frame, undefined);
    assert.equal(n.text, mdcToUnicode(n.mdc).text);
    assert.equal(firstKind(n.text), 'cartouche');
  }
});

test('the sign before a Horus name is not a name', () => {
  assert.ok(PREFIXES.size >= 1);
  const rows = ARTICLES.get('Khufu')!;
  const prefixRows = rows.filter((r) => r.parameter === 'horus' && PREFIXES.has(r.mdc));
  assert.ok(prefixRows.length >= 1);
  const a = of('Khufu');
  assert.equal(a.skipped.filter((s) => s.why === 'the sign before a Horus name, not a name').length, prefixRows.length);
  for (const n of a.names) assert.ok(!(n.param === 'horus' && PREFIXES.has(n.mdc)));
  // The same string in a parameter of another kind stays a name.
  const other = namesOfArticle([{ ...prefixRows[0], parameter: 'golden' }], PREFIXES);
  assert.equal(other.names.length, 1);
});

test('a parameter that holds no name is skipped, and a string that comes twice is kept once', () => {
  const sneferu = of('Sneferu');
  assert.ok(sneferu.skipped.some((s) => s.param === 'horus_prefix' && s.why === 'the parameter does not hold a name'));
  const one = row('Hatshepsut', 'nebty_hiero');
  const twice = namesOfArticle([one, one], PREFIXES);
  assert.equal(twice.names.length, 1);
});

test('a string that the converter refuses is listed with the reason, and no text is made for it', () => {
  const base = row('Hatshepsut', 'nebty_hiero');
  const a = namesOfArticle([{ ...base, mdc: '?' }, base], PREFIXES);
  assert.equal(a.names.length, 1);
  assert.equal(a.refused.length, 1);
  assert.equal(a.refused[0].mdc, '?');
  assert.match(a.refused[0].why, /column 1/);
});

test('namesOfArticle stops when the rows are of two articles or of two revisions', () => {
  assert.throws(() => namesOfArticle([row('Khufu', 'prenomen'), row('Hatshepsut', 'nebty_hiero')], PREFIXES), /two articles/);
  const r = row('Khufu', 'prenomen');
  assert.throws(() => namesOfArticle([r, { ...r, revision: r.revision + 1 }], PREFIXES), /two revisions/);
  assert.throws(() => namesOfArticle([], PREFIXES), /needs the rows/);
});

test('the whole fixture: every name has text, and the counts add up', () => {
  let names = 0, refused = 0, skipped = 0, rows = 0, doubles = 0;
  for (const list of ARTICLES.values()) {
    const a = namesOfArticle(list, PREFIXES);
    names += a.names.length; refused += a.refused.length; skipped += a.skipped.length; rows += list.length;
    const nameRows = list.filter((r) => KIND_OF[r.parameter] && !(r.parameter === 'horus' && PREFIXES.has(r.mdc)));
    doubles += nameRows.length - new Set(nameRows.map((r) => `${r.parameter}|${r.mdc}`)).size;
    for (const n of a.names) {
      assert.ok(n.text.length > 0, `${a.article} ${n.param}`);
      assert.equal(n.kind, KIND_OF[n.param]);
    }
    // The order of the kinds is the order of the plate.
    const ranks = a.names.map((n) => KINDS.indexOf(n.kind));
    assert.deepEqual(ranks, ranks.slice().sort((x, y) => x - y), a.article);
  }
  assert.equal(names + refused + skipped + doubles, rows);
  assert.equal(rows, ROWS.length);
  // docs/engineering/05-hieroglyphs.md, section 7: the converter refuses 16 strings of the fixture.
  assert.equal(refused, 16);
});

test('joinArticle joins only an article that leads to exactly one person record', () => {
  const entities = new Map([['One', ['Q1']], ['Two', ['Q2', 'Q3']], ['Place', ['Q4']], ['Empty', ['Q5']], ['Same', ['Q6', 'Q6b']]]);
  const records = new Map([['Q1', ['person/one']], ['Q2', ['person/two-a']], ['Q3', ['person/two-b']], ['Q4', ['place/four']], ['Q6', ['person/same']], ['Q6b', ['person/same']]]);
  assert.deepEqual(joinArticle('One', entities, records), { id: 'person/one' });
  assert.deepEqual(joinArticle('Same', entities, records), { id: 'person/same' });
  const why = (a: string) => { const j = joinArticle(a, entities, records); return 'why' in j ? j.why : ''; };
  assert.equal(why('Two'), 'more than one record');
  assert.equal(why('Place'), 'not a person');
  assert.equal(why('Empty'), 'no record');
  assert.equal(why('Nothing'), 'no entity');
});

test('the source of a name is the article at its revision, with the permanent address', () => {
  assert.equal(revisionUrl('Ramesses II', 12), 'https://en.wikipedia.org/w/index.php?title=Ramesses_II&oldid=12');
  assert.equal(revisionUrl("Ya'ammu Nubwoserre", 5), "https://en.wikipedia.org/w/index.php?title=Ya'ammu_Nubwoserre&oldid=5");
  assert.equal(revisionUrl('A (pharaoh)', 7), 'https://en.wikipedia.org/w/index.php?title=A_(pharaoh)&oldid=7');
  assert.equal(revisionUrl('Q&A?', 1), 'https://en.wikipedia.org/w/index.php?title=Q%26A%3F&oldid=1');
  const a = of('Hatshepsut');
  assert.deepEqual(royalSrc(a), {
    id: 'source/wikipedia-en-pharaoh-infoboxes',
    loc: `the article "Hatshepsut", revision ${a.revision} of ${a.date}, the infobox`,
    url: `https://en.wikipedia.org/w/index.php?title=Hatshepsut&oldid=${a.revision}`,
  });
});

test('royalLine is the same each time, and reads back as the names', () => {
  const a = of('Khufu');
  const line = royalLine('person/khufu', a);
  assert.equal(line, royalLine('person/khufu', of('Khufu')));
  const back = JSON.parse(line);
  assert.deepEqual(Object.keys(back), ['id', 'article', 'revision', 'date', 'names', 'skipped']);
  assert.deepEqual(back.names.map((n: { mdc: string }) => n.mdc), a.names.map((n) => n.mdc));
  assert.deepEqual(back.names.map((n: { text: string }) => n.text), a.names.map((n) => n.text));
  assert.ok(!line.includes('\n'));
});
