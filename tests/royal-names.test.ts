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

// ---- The generator: the names file, the signs in use and the name plate -------------------------------------
import { ENCLOSURE_CLOSERS } from '../site/lib/hiero/chars.ts';
import { layoutQuadrat } from '../site/lib/hiero/layout.ts';
import { parseHiero } from '../site/lib/hiero/parse.ts';
import { Notes } from '../site/lib/prose.ts';
import { parseRoyal, royalIds, royalOf, usersOf, usersOfSigns, widestUnit } from '../site/lib/royal.ts';
import type { R, Store } from '../site/lib/store.ts';
import { fitClass, recordExtras, royalHead, royalPlate } from '../site/templates/signs.ts';

const STYLES = readFileSync(new URL('../site/styles/signs.css', import.meta.url), 'utf8');
const SOURCE_REC = {
  id: 'source/wikipedia-en-pharaoh-infoboxes', cls: 'source', kind: 'encyclopedia', label: 'English Wikipedia: the infoboxes',
  url: '/source/wikipedia-en-pharaoh-infoboxes/', lic: 'cc-by-sa', x: { terms: 'CC BY-SA 4.0' }, src: [],
} as unknown as R;
const STORE = {
  byId: new Map<string, R>([[SOURCE_REC.id, SOURCE_REC]]), byClass: new Map<string, R[]>(),
  schema: { licences: { 'cc-by-sa': { label: 'CC BY-SA', copy: true, url: 'https://creativecommons.org/licenses/by-sa/4.0/' } } },
} as unknown as Store;
const person = (id: string, label: string, flags?: string[]) => ({ id, cls: 'person', label, flags, src: [] }) as unknown as R;

test('parseRoyal reads one record on each line and fills the lists that a line leaves out', () => {
  const a = of('Hatshepsut');
  const b = of('Khufu');
  const lines = parseRoyal(`${royalLine('person/a', a)}\n\n${royalLine('person/b', b)}\n`);
  assert.deepEqual([...lines.keys()], ['person/a', 'person/b']);
  assert.deepEqual(lines.get('person/a')!.names, a.names);
  assert.deepEqual(lines.get('person/a')!.skipped, []);
  assert.deepEqual(lines.get('person/a')!.refused, []);
  assert.equal(lines.get('person/b')!.skipped.length, b.skipped.length);
  assert.throws(() => parseRoyal(`${royalLine('person/a', a)}\n${royalLine('person/a', b)}`), /has two lines/);
});

test('usersOfSigns lists the records of each sign, and a ring is not a sign of a name', () => {
  const a = { id: 'person/a', ...of('Hatshepsut') };
  const b = { id: 'person/b', ...of('Khufu') };
  const users = usersOfSigns([b, a]);
  const throne = a.names.find((n) => n.kind === 'throne')!;
  const cps = codePoints(throne.text).filter((cp) => cp >= 0x13000 && cp <= 0x1342f);
  const ring = cps.filter((cp) => ENCLOSURE_OPENERS.has(cp) || ENCLOSURE_CLOSERS.has(cp));
  assert.equal(ring.length, 2);
  for (const cp of ring) assert.equal(users.has(cp), false);
  for (const cp of cps.filter((x) => !ring.includes(x))) assert.ok(users.get(cp)!.includes('person/a'));
  // A sign that both rulers use lists both, in the order of the ids; the signs come in the order of the code points.
  const shared = [...users].filter(([, ids]) => ids.length === 2);
  assert.ok(shared.length >= 1);
  for (const [, ids] of shared) assert.deepEqual(ids, ['person/a', 'person/b']);
  const order = [...users.keys()];
  assert.deepEqual(order, order.slice().sort((x, y) => x - y));
});

test('widestUnit measures the widest part that a line can not break', () => {
  const a = of('Hatshepsut');
  const nebty = a.names.find((n) => n.kind === 'nebty')!;
  // With no ring, the widest part is the widest group.
  const groups = parseHiero(nebty.text).items.flatMap((i) => (i.type === 'quadrat' ? [layoutQuadrat(i.group).width + 0.1] : []));
  assert.equal(widestUnit(nebty.text), Math.max(...groups));
  // A cartouche is one part: it is wider than any group in it, and a longer name gives a wider cartouche.
  const throne = a.names.find((n) => n.kind === 'throne')!;
  const birth = a.names.find((n) => n.kind === 'birth')!;
  assert.ok(widestUnit(throne.text) > widestUnit(mdcToUnicode(throne.mdc).text));
  assert.ok(widestUnit(birth.text) > widestUnit(throne.text));
  assert.equal(widestUnit(''), 0);
});

test('fitClass names an even width from 8 to 24, and the stylesheet has a rule for each one above 8', () => {
  const seen = new Set<string>();
  for (const list of ARTICLES.values()) {
    for (const n of namesOfArticle(list, PREFIXES).names) {
      const cls = fitClass(n.text);
      const width = Number(/^fit-(\d+)$/.exec(cls)![1]);
      assert.ok(width >= 8 && width <= 24 && width % 2 === 0, cls);
      // The class is wide enough for the name: no name of the fixture is wider than the largest class.
      assert.ok(width >= widestUnit(n.text), `${cls} for ${n.mdc}`);
      seen.add(cls);
    }
  }
  assert.ok(seen.has('fit-8') && seen.size >= 2);
  for (let w = 10; w <= 24; w += 2) assert.ok(STYLES.includes(`.spellings .fit-${w} {`), `fit-${w}`);
});

test('the names file of the museum agrees with the fixture', () => {
  const ids = royalIds();
  assert.ok(ids.length > 300);
  assert.deepEqual(ids, ids.slice().sort());
  const line = royalOf('person/hatshepsut')!;
  assert.deepEqual(line.names, of('Hatshepsut').names);
  assert.equal(line.revision, row('Hatshepsut', 'prenomen_hiero').revision);
  assert.equal(royalOf('person/nobody'), undefined);
  // Every ruler of a sign is a record of the file.
  const first = codePoints(line.names[1].text)[0];
  assert.ok(usersOf(first).includes('person/hatshepsut'));
  for (const id of usersOf(first)) assert.ok(royalOf(id));
});

test('the name plate says the kind of each name, draws the signs, gives the code and marks the source', () => {
  const notes = new Notes();
  const html = String(royalPlate(STORE, person('person/hatshepsut', 'Hatshepsut'), notes));
  const line = royalOf('person/hatshepsut')!;
  // The kinds in words, in the order of the plate.
  const kinds = [...html.matchAll(/<dt>([^<]+)/g)].map((m) => m[1]);
  assert.deepEqual(kinds, ['Horus name', 'Two Ladies name', 'Golden Horus name', 'Throne name', 'Birth name']);
  // A screen reader hears the kind and whose name it is.
  assert.ok(html.includes('role="img" aria-label="Throne name of Hatshepsut in hieroglyphs"'));
  // The code of the source, unchanged, in a code element; the frame is not written into it.
  for (const n of line.names) assert.ok(html.includes(`<code>${n.mdc}</code>`), n.mdc);
  assert.equal((html.match(/<code>/g) ?? []).length, line.names.length);
  assert.equal((html.match(/class="hiero fit-\d+" lang="egy"/g) ?? []).length, line.names.length);
  // Each name has the mark of the one source: the article at its revision.
  assert.equal((html.match(/<sup class="cite"><a href="#src-1"/g) ?? []).length, line.names.length);
  assert.deepEqual(notes.list, [royalSrc(line)]);
  // The plate credits the source of the codes and its licence, and says that the museum draws the frames.
  assert.ok(html.includes('<a href="/source/wikipedia-en-pharaoh-infoboxes/">'));
  assert.ok(html.includes('<a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="license external">CC BY-SA 4.0</a>'));
  assert.ok(html.includes('The museum draws the cartouche or the serekh'));
  assert.ok(!/\sstyle=/.test(html));
  assert.ok(html.includes('aria-labelledby="h-royal"') && html.includes('<h2 id="h-royal">Names in hieroglyphs</h2>'));
});

test('a kind with several spellings counts them, and each drawing says which one it is', () => {
  const html = String(royalPlate(STORE, person('person/khufu', 'Khufu'), new Notes()));
  const thrones = royalOf('person/khufu')!.names.filter((n) => n.kind === 'throne').length;
  assert.ok(thrones > 1);
  assert.ok(html.includes(`<span class="count">${thrones} spellings</span>`));
  assert.ok(html.includes(`aria-label="Throne name of Khufu in hieroglyphs, spelling 1 of ${thrones}"`));
  assert.ok(html.includes(`aria-label="Throne name of Khufu in hieroglyphs, spelling ${thrones} of ${thrones}"`));
  // No name of this plate has a frame of the template, so the plate does not speak of one.
  assert.ok(!html.includes('The museum draws the cartouche or the serekh'));
});

test('a record with no names, and a record of another class, get no plate', () => {
  assert.equal(royalPlate(STORE, person('person/nobody', 'Nobody'), new Notes()), '');
  assert.equal(royalPlate(STORE, { ...person('person/hatshepsut', 'Hatshepsut'), cls: 'place' } as R, new Notes()), '');
  const extra = recordExtras(STORE, person('person/nobody', 'Nobody'), new Notes());
  assert.deepEqual(extra, { top: '', head: '', names: '', main: '', groups: [] });
});

test('the head of a king shows the throne name and the birth name, once each, with a link to the whole list', () => {
  const html = String(royalHead(person('person/hatshepsut', 'Hatshepsut')));
  assert.equal(html.match(/<li>/g)?.length, 2);
  assert.ok(html.indexOf('Throne name') < html.indexOf('Birth name'));
  assert.ok(html.includes('href="#h-royal"'));
  assert.equal(royalHead(person('person/nobody', 'Nobody')), '');
  assert.equal(royalHead(person('person/hatshepsut', 'Hatshepsut', ['prophet-depiction'])), '', 'no drawn sign of a record that shows no figure');
});

test('a record that must show no figure gets the codes and no drawn sign', () => {
  const notes = new Notes();
  const html = String(royalPlate(STORE, person('person/hatshepsut', 'Hatshepsut', ['prophet-depiction']), notes));
  assert.ok(!html.includes('class="hiero'));
  assert.ok(!/[\u{13000}-\u{1345f}]/u.test(html));
  for (const n of royalOf('person/hatshepsut')!.names) assert.ok(html.includes(`<code>${n.mdc}</code>`));
  assert.ok(html.includes('Each name is given as its code'));
  assert.equal(notes.list.length, 1);
});
