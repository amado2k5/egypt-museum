// The gallery of early pictures: which picture is early, its title, what it shows, the order, the pages of the book,
// the pair "then and now", the notice before human remains, and the names that the search gets.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  bookParts, cutPages, earlyDate, gallery, isView, lastYearOf, pairChoices, pictureHint, pictureNames, pictureSlug, pieces, riverSteps, shortTitle, storiesOf, thenAndNow, yearsOf,
  type Chapter, type EarlySet,
} from '../site/lib/early.ts';
import { namedIn, plainTitle, wholeTitle, type NameEntry } from '../site/lib/early-names.ts';
import { load, type R, type Store } from '../site/lib/store.ts';
import { EARLY_CAP, earlyOf, earlySection, pairSection, tile } from '../site/templates/early.ts';
import { picturePage } from '../site/templates/pictures.ts';
import { recordPage } from '../site/templates/record.ts';
import { readJsonl } from '../tools/ingest/lib/jsonl.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';

const TABLES = join(ROOT, 'schema', 'early-pictures');
const { sets, strip } = JSON.parse(readFileSync(join(TABLES, 'sets.json'), 'utf8')) as { sets: EarlySet[]; strip: string[] };
const set = (id: string) => sets.find((s) => s.id === id)!;

// ---- a small museum in memory -----------------------------------------------------------------------------------

type Edge = [string, string];
const LICENCES = { pd: { label: 'Public domain' } };
const rec = (id: string, x: Record<string, unknown> = {}): R => {
  const cls = id.split('/')[0];
  return { id, cls, slug: id.split('/')[1], url: `/${id}/`, kind: cls, label: id, rel: [], inb: [], src: [], imp: 3, ...x } as unknown as R;
};
const FILE = { w: [400, 960, 1920], ow: 4000, oh: 3000, fmt: 'avif' };
let rank = 0;
const plate = (n: number, fr: string, shows: string[], x: Record<string, unknown> = {}, own: Record<string, unknown> = {}): R => rec(`media/description-${n}`, {
  kind: 'plate', label: `Plate ${n}`, desc: `Engraving. Plate ${n}`, names: [{ t: fr, lang: 'fr', type: 'native', s: 0 }], lic: 'pd', credit: 'New York Public Library',
  file: { ...FILE, base: `description/${n}` }, rel: shows.map((s): Edge => ['depicts', s]),
  facts: [{ k: 'place in the book', v: `Antiquities, volume 1, plate ${n}`, s: 0 }, { k: 'date that the library gives', v: '1809', s: 0 }],
  x: { set: 'description-de-l-egypte', chapter: 'philae', part: 'antiquities', vol: 1, plate: String(n), rank: ++rank, ...x }, ...own,
});
const photo = (n: number, label: string, date: string, own: Record<string, unknown> = {}): R => rec(`media/commons-${n}`, {
  kind: 'photograph', label, desc: label, lic: 'pd', file: { ...FILE, base: `commons/${n}` }, facts: [{ k: 'date', v: date, s: 0 }], x: { set: 'frith-egypt' }, ...own,
});
function museum(records: R[]): Store {
  const byClass = new Map<string, R[]>();
  for (const r of records) byClass.set(r.cls, [...(byClass.get(r.cls) ?? []), r]);
  const page = { page: true };
  return { byClass, byId: new Map(records.map((r) => [r.id, r])), schema: { licences: LICENCES, classes: { media: {}, monument: page, place: page, person: page, story: page } } } as unknown as Store;
}

// ---- the date ---------------------------------------------------------------------------------------------------

test('the last year of a date in words', () => {
  assert.equal(lastYearOf('1857'), 1857);
  assert.equal(lastYearOf('ca. 1870 - ca. 1898'), 1898);
  assert.equal(lastYearOf('1860s'), 1869);
  assert.equal(lastYearOf('19th century'), 1900);
  assert.equal(lastYearOf('1857-01-01 00:00:00'), 1857);
  // The clock of a camera or a scanner is not the date of an old picture.
  assert.equal(lastYearOf('2017-11-14 14:14:38'), undefined);
  assert.equal(lastYearOf('Unknown date'), undefined);
});

test('a picture is early by its date field or by the words of its source, and never by the day of its scan', () => {
  const frith = set('frith-egypt');
  const m = (label: string, date?: string) => ({ label, desc: label, facts: date ? [{ k: 'date', v: date, s: 0 }] : [] }) as unknown as R;
  assert.deepEqual(earlyDate(m('Karnak', '1857-01-01 00:00:00'), frith), { when: '1857', year: 1857 });
  assert.equal(earlyDate(m('Karnak', '2008-12-15'), frith), undefined);
  assert.equal(earlyDate(m('Karnak'), frith), undefined);
  assert.deepEqual(earlyDate(m('Frith, Francis (1822-1898) - Karnak', '2008-12-15'), frith), { when: 'not later than 1898', year: 1898, fromWords: true });
  assert.deepEqual(earlyDate(m('Karnak, c. 1858'), frith), { when: 'about 1858', year: 1858, fromWords: true });
  // "c. 1858" in the title does not date a file whose date field says something else.
  assert.equal(earlyDate(m('After a picture of c. 1858', '2015'), frith), undefined);
});

// ---- the title --------------------------------------------------------------------------------------------------

test('a title loses the parts of a file name and nothing else', () => {
  assert.equal(shortTitle('Pyramids_of_Giza LCCN2004666823', strip), 'Pyramids of Giza');
  assert.equal(shortTitle('Frith, Francis (1822-1898) - Views in Egypt and Nubia - n. 412 - Karnak', strip), 'Karnak');
  assert.equal(shortTitle('Pylon&Obelisk', strip), 'Pylon & Obelisk');
  // A title that is nothing but a pattern stays: a picture without a title helps nobody.
  assert.ok(shortTitle(' LCCN2004666823', strip).length > 0);
});

test('a label that is cut gives way to the text that begins with the same words', () => {
  assert.equal(wholeTitle('The Great Temple of Ramesses the Sec…', 'The Great Temple of Ramesses the Second at Abu Simbel'), 'The Great Temple of Ramesses the Second at Abu Simbel');
  assert.equal(wholeTitle('The Great Temple of Ramesses the Sec…', 'Another text of the source'), 'The Great Temple of Ramesses the Sec…');
  assert.equal(wholeTitle('The Great Temple', 'The Great Temple of Ramesses'), 'The Great Temple');
  assert.equal(plainTitle('Médinet-Abou'), 'medinet-abou');
});

test('the address of a picture is the number of its library or of its page', () => {
  assert.equal(pictureSlug('media/description-1268116'), '1268116');
  assert.equal(pictureSlug('media/description-w87134163'), 'w87134163');
  assert.equal(pictureSlug('media/commons-1768041'), '1768041');
});

// ---- what a photograph shows ------------------------------------------------------------------------------------

test('the table of names: sets, exceptions, "about", and the wide names that count only when nothing else does', () => {
  const names: NameEntry[] = [
    { find: ['\\bsphinx\\b'], not: ['avenue of'], to: ['monument/the-great-sphinx'], why: 'x' },
    { find: ['\\bthebes\\b'], to: ['place/thebes'], as: 'about', why: 'x' },
    { find: ['\\bcairo\\b'], rest: true, to: ['place/cairo'], why: 'x' },
    { find: ['\\btemple\\b'], sets: ['bonfils'], to: ['monument/a-temple'], why: 'x' },
  ];
  assert.deepEqual(namedIn('The Sphinx near Cairo', undefined, 'frith-egypt', names), { shows: ['monument/the-great-sphinx'], about: [] });
  assert.deepEqual(namedIn('Avenue of Sphinx', undefined, 'frith-egypt', names), { shows: [], about: [] });
  assert.deepEqual(namedIn('A street in Cairo', undefined, 'frith-egypt', names), { shows: ['place/cairo'], about: [] });
  assert.deepEqual(namedIn('Temple at Thebes', undefined, 'frith-egypt', names), { shows: [], about: ['place/thebes'] });
  assert.deepEqual(namedIn('Temple at Thebes', undefined, 'bonfils', names), { shows: ['monument/a-temple'], about: ['place/thebes'] });
});

test('the real table: tombs beside a pyramid are not the pyramid, and every record that it names exists', () => {
  const pyramid = 'monument/great-pyramid-of-giza';
  assert.ok(namedIn('The Great Pyramid', undefined, 'frith-egypt').shows.includes(pyramid));
  assert.ok(!namedIn('Tombs east of the Great Pyramid', undefined, 'frith-egypt').shows.includes(pyramid));
  const table = JSON.parse(readFileSync(join(TABLES, 'photograph-names.json'), 'utf8')).names as NameEntry[];
  const wanted = new Set(table.flatMap((e) => e.to));
  assert.ok(table.every((e) => e.why && e.find.length));
  for (const e of table) for (const s of e.sets ?? []) assert.ok(set(s), `photograph-names.json names the set "${s}", which does not exist`);
  const classes = [...new Set([...wanted].map((id) => id.split('/')[0]))];
  const manifest = new Set<string>();
  for (const cls of classes) for (const f of filesOf(cls)) for (const r of readJsonl<{ id: string }>(f)) if (wanted.has(r.id)) manifest.add(r.id);
  assert.deepEqual([...wanted].filter((id) => !manifest.has(id)), []);
});

// ---- lists ------------------------------------------------------------------------------------------------------

test('a last page with few pictures joins the page before it', () => {
  const list = Array.from({ length: 205 }, (_x, i) => i);
  assert.deepEqual(cutPages(list, 100).map((p) => p.length), [100, 105]);
  assert.deepEqual(cutPages(list.concat([1, 2, 3, 4, 5, 6]), 100).map((p) => p.length), [100, 100, 11]);
  assert.deepEqual(cutPages([1, 2], 100).map((p) => p.length), [2]);
  assert.deepEqual(cutPages([], 100), []);
});

test('a long title is cut into names at its sentences, and no word is lost', () => {
  const text = 'Philæ. 1. Vue générale prise du nord-ouest; 2. Plan du temple; 3. Détails des chapiteaux du portique.';
  const cut = pieces(text, 50);
  assert.ok(cut.every((p) => p.length <= 50));
  assert.equal(cut.join(' '), text);
  assert.deepEqual(pieces('short', 50), ['short']);
});

// ---- the gallery ------------------------------------------------------------------------------------------------

test('the gallery: the order, the two counts of what is left out, and who is never linked', () => {
  const store = museum([
    rec('monument/philae', { label: 'Philae' }), rec('person/companion', { flags: ['no-depiction'] }), rec('story/s', { img: ['media/description-12'] }),
    plate(12, 'Vue générale.', ['monument/philae']), plate(11, 'Plan du temple.', ['monument/philae', 'person/companion']),
    photo(1, 'A temple', '1857'), photo(2, 'A temple today', '2015-01-01'), photo(3, 'A figure', '1857', { flags: ['prophet-depiction'] }),
  ]);
  const g = gallery(store);
  assert.deepEqual(g.sets.map((s) => [s.set.id, s.list.length, s.out, s.hidden]), [['description-de-l-egypte', 2, 0, 0], ['frith-egypt', 1, 1, 1]]);
  assert.equal(g.byId.get('media/description-12')!.url, '/collection/pictures/description-de-l-egypte/12/');
  assert.deepEqual(g.byId.get('media/description-11')!.shows.map((x) => x.id), ['monument/philae']);
  assert.ok(!g.of.has('person/companion'));
  assert.ok(!g.of.has('story/s'), 'a story uses a picture; the picture does not show the story');
  // The view comes before the plan on the page of the monument, whatever the order in the book.
  assert.deepEqual(g.of.get('monument/philae')!.map((p) => p.r.id), ['media/description-12', 'media/description-11']);
  assert.deepEqual(yearsOf(g.sets[1].list), [1857, 1857]);
});

test('a plate of a chapter that does not exist stops the build', () => {
  assert.throws(() => gallery(museum([plate(1, 'Vue.', [], { chapter: 'atlantis' })])), /atlantis/);
});

test('upstream and downstream lead to the first plate of the next place; a plate of an animal has neither', () => {
  const store = museum([
    plate(1, 'Vue.', [], { chapter: 'philae' }), plate(2, 'Vue.', [], { chapter: 'philae' }), plate(3, 'Vue.', [], { chapter: 'aswan' }), plate(4, 'Vue.', [], { chapter: 'aswan' }),
    plate(5, 'Vue.', [], { chapter: 'kom-ombo' }), plate(6, 'Oiseaux.', [], { chapter: 'mammals-and-birds', part: 'natural-history', vol: undefined, group: 'Birds' }),
  ]);
  const g = gallery(store);
  const at = (n: number) => g.byId.get(`media/description-${n}`)!;
  const steps = (n: number) => { const s = riverSteps(g, at(n)); return [s.up?.r.id.slice(18), s.down?.r.id.slice(18)]; };
  assert.deepEqual(steps(2), [undefined, '3']);
  assert.deepEqual(steps(4), ['1', '5']);
  assert.deepEqual(steps(5), ['3', undefined]);
  assert.deepEqual(steps(6), [undefined, undefined]);
  assert.deepEqual(bookParts(g.sets[0].list).map((b) => [b.slug, b.label, b.list.length]), [['antiquities-1', 'Antiquities, volume 1', 5], ['natural-history', 'Natural History', 1]]);
});

test('the parts of the book stand by plate number, not by the river', () => {
  const g = gallery(museum([plate(20, 'Vue.', []), plate(3, 'Vue.', []), plate(100, 'Vue.', [])]));
  assert.deepEqual(bookParts(g.sets[0].list)[0].list.map((p) => p.r.x!.plate), ['3', '20', '100']);
});

test('every story that a chapter names exists', () => {
  const { chapters } = JSON.parse(readFileSync(join(TABLES, 'chapters.json'), 'utf8')) as { chapters: Chapter[] };
  const named = chapters.flatMap((c) => c.read ?? []);
  assert.ok(named.length > 0);
  for (const id of named) assert.ok(existsSync(join(ROOT, 'content', 'en', 'story', `${id.slice('story/'.length)}.md`)), id);
  assert.throws(() => storiesOf(museum([]), { id: 'x', label: 'X', group: 'life', intro: '', read: ['story/none'] }), /story\/none/);
});

// ---- the page of a record ---------------------------------------------------------------------------------------

test('a page shows at most six early pictures, never its own pictures again, and links to the rest', () => {
  const plates = Array.from({ length: 9 }, (_x, i) => plate(100 + i, 'Vue.', ['monument/philae']));
  const philae = rec('monument/philae', { label: 'Philae', img: ['media/description-100'] });
  const store = museum([philae, ...plates]);
  const { all, shown } = earlyOf(store, philae);
  assert.equal(all.length, 9);
  assert.equal(shown.length, EARLY_CAP);
  assert.ok(!shown.some((p) => p.r.id === 'media/description-100'));
  const html = earlySection(store, philae);
  assert.match(String((html as { s: string }).s), /href="\/monument\/philae\/early-pictures\/">See all 9 early pictures</);
  assert.equal(earlySection(store, rec('monument/other')), '');
});

test('a picture of human remains is named in a list and not shown', () => {
  const store = museum([plate(1, 'Momies.', []), plate(2, 'Momies.', [], {}, { flags: ['human-remains'] })]);
  const g = gallery(store);
  assert.match(tile(g.byId.get('media/description-1')!).s, /<img src="\/media\/description\/1-400\.avif" width="400" height="300" alt=""/);
  const veiled = tile(g.byId.get('media/description-2')!).s;
  assert.ok(!veiled.includes('<img'));
  assert.match(veiled, /behind a notice/);
});

// The first version of the page gave the address of the sharp picture twice outside the notice: in the data for
// search engines and in the list of the sources.
test('the page of a picture of human remains gives no address that passes by the notice', () => {
  const real = load();
  const holder = 'https://commons.wikimedia.org/wiki/File:Bras.jpg';
  const file = 'https://upload.wikimedia.org/wikipedia/commons/e/ef/Bras.jpg';
  const own = (flags: string[]) => ({ flags, page: holder, src: [{ id: 'source/wikimedia-commons', loc: 'File:Bras.jpg', url: file }] });
  const store = { ...real, ...museum([real.byId.get('source/wikimedia-commons')!, plate(1, 'Bras.', [], {}, own(['human-remains'])), plate(2, 'Bras.', [], {}, own([]))]), schema: real.schema } as Store;
  const g = gallery(store);
  const html = (n: number) => String(picturePage(store, g, g.sets[0], g.byId.get(`media/description-${n}`)!)).replace(/<figure class="[^"]*\bveil\b[^"]*">[\s\S]*?<\/figure>/g, '');
  assert.ok(html(2).includes(file) && html(2).includes('/media/description/2-1920.avif'));
  assert.ok(html(1).includes(holder));
  assert.ok(!html(1).includes(file) && !html(1).includes('/media/description/1-'));
});

// ---- then and now -----------------------------------------------------------------------------------------------

test('then and now: a plate that is a view, and a dated photograph of our time of the same record', () => {
  const modern = (n: number, date: string, own = {}) => rec(`media/commons-${n}`, {
    kind: 'photograph', label: `Philae ${n}`, desc: `Philae ${n}`, lic: 'pd', file: { ...FILE, base: `commons/${n}` }, facts: [{ k: 'date', v: date, s: 0 }], ...own,
  });
  const build = (fr: string, now: R) => {
    // The first picture leads the page. A page does not show one picture twice, so the pair takes a later one first.
    const philae = rec('monument/philae', { img: ['media/commons-6', now.id] });
    const store = museum([philae, plate(1, fr, ['monument/philae']), modern(6, 'Unknown date'), now]);
    return { store, pair: thenAndNow(store, philae) };
  };
  const { store, pair } = build('Vue générale.', modern(7, '2015-03-04'));
  assert.deepEqual([pair?.then.r.id, pair?.now.id, pair?.nowWhen], ['media/description-1', 'media/commons-7', '2015']);
  const html = (pairSection(store, pair) as { s: string }).s;
  assert.match(html, /Then: a plate dated 1809[\s\S]*Now: a photograph of 2015/);
  assert.equal(html.match(/<figure/g)?.length, 2);
  // A plan shows no change beside a photograph. An undated, an old and a veiled photograph make no pair.
  assert.equal(build('Plan du temple.', modern(7, '2015')).pair, undefined);
  assert.equal(build('Vue générale.', modern(7, 'Unknown date')).pair, undefined);
  assert.equal(build('Vue générale.', modern(7, '1905')).pair, undefined);
  assert.equal(build('Vue générale.', modern(7, 'scan of 2010 of a photograph of 1880')).pair, undefined);
  assert.equal(build('Vue générale.', modern(7, '2015', { flags: ['human-remains'] })).pair, undefined);
  assert.equal(pairSection(store, undefined), '');
  // When the one photograph leads the page, a sentence points to it and the picture is not there a second time.
  const only = thenAndNow(store, { id: 'monument/philae', img: ['media/commons-7'] });
  assert.equal(only?.now.id, 'media/commons-7');
  const words = (pairSection(store, only, 'media/commons-7') as { s: string }).s;
  assert.equal(words.match(/<figure/g)?.length, 1);
  assert.match(words, /Now: a photograph of 2015<\/h3><p>It is the photograph at the top of this page/);
  // The plate of the pair does not stand a second time under "Early pictures".
  assert.deepEqual(earlyOf(store, store.byId.get('monument/philae')!).shown, []);
});

// The rule paired the tombs of Damietta with a road of today, and Memphis with a map that was scanned in 2013.
test('every pair of "Then and now" was looked at, and the page shows the pair that the look chose', () => {
  const store = load();
  const choices = pairChoices();
  const records = [...(store.byClass.get('monument') ?? []), ...(store.byClass.get('place') ?? [])];
  const open = records.filter((r) => !choices.has(r.id)).map((r) => ({ id: r.id, pair: thenAndNow(store, r) })).filter((x) => x.pair);
  assert.deepEqual(open.map((x) => `${x.id}: ${x.pair!.then.r.id} and ${x.pair!.now.id}`), [], 'look at these pictures and write each pair into schema/early-pictures/pairs.json, under "pairs" or "none"');
  for (const [id, choice] of choices) {
    const r = store.byId.get(id);
    assert.ok(r, `${id} is no record`);
    const pair = thenAndNow(store, r);
    assert.deepEqual(pair && { then: pair.then.r.id, now: pair.now.id }, choice === 'none' ? undefined : choice, id);
  }
});

// The "Now" photograph was the lead picture of the same page on 15 pages, and stood there a second time.
test('no page shows one picture twice', () => {
  const store = load();
  const twice: string[] = [];
  for (const cls of ['monument', 'place', 'person', 'event', 'state', 'work']) {
    for (const r of store.byClass.get(cls) ?? []) {
      if ((r.img?.length ?? 0) < 2 || r.own === 'im') continue;
      const html = recordPage(store, r).html;
      const early = /<section class="early"[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
      const shown = [...html.matchAll(/<figure[^>]*>[\s\S]*?<\/figure>/g)].map((m) => m[0]).concat(early.split('<li '))
        .flatMap((x) => /<img src="\/media\/([\w/-]+)-\d+\./.exec(x)?.[1] ?? []);
      if (new Set(shown).size !== shown.length) twice.push(r.id);
    }
  }
  assert.deepEqual(twice, []);
});

test('the look at the pairs can refuse a pair and can choose other pictures than the rule', () => {
  const now = (n: number) => rec(`media/commons-${n}`, { kind: 'photograph', label: `Philae ${n}`, lic: 'pd', file: { ...FILE, base: `commons/${n}` }, facts: [{ k: 'date', v: '2015', s: 0 }] });
  const philae = rec('monument/philae', { img: ['media/commons-6', 'media/commons-7', 'media/commons-8'] });
  const store = museum([philae, plate(1, 'Vue générale.', ['monument/philae']), plate(2, 'Vue du temple.', ['monument/philae']), now(6), now(7), now(8)]);
  const pair = (c?: Parameters<typeof thenAndNow>[2]) => { const p = thenAndNow(store, philae, c); return p && [p.then.r.id, p.now.id]; };
  assert.deepEqual(pair(new Map()), ['media/description-1', 'media/commons-7']);
  assert.equal(pair(new Map([['monument/philae', 'none' as const]])), undefined);
  assert.deepEqual(pair(new Map([['monument/philae', { then: 'media/description-2', now: 'media/commons-8' }]])), ['media/description-2', 'media/commons-8']);
});

test('a view is known by the word "vue" and not by a part of a word', () => {
  const g = gallery(museum([plate(1, 'Vues perspectives.', []), plate(2, 'Entrevue.', [])]));
  assert.deepEqual([1, 2].map((n) => isView(g.byId.get(`media/description-${n}`)!)), [true, false]);
});

// ---- the search -------------------------------------------------------------------------------------------------

test('the search finds a plate by its French title and by the name of what it shows', () => {
  const store = museum([rec('monument/temple-of-khnum', { label: 'Temple of Khnum' }), plate(1, 'Esné. Élévation du portique.', ['monument/temple-of-khnum'], {}, { label: 'Esna: elevation of the portico' })]);
  const p = gallery(store).byId.get('media/description-1')!;
  assert.deepEqual(pictureNames(p, 80), [{ t: 'Esné. Élévation du portique.', lang: 'fr' }, { t: 'Temple of Khnum: plate', lang: 'en' }]);
  assert.equal(pictureHint(p), "Plate · Description de l'Égypte · Antiquities, volume 1, plate 1");
});

function filesOf(cls: string): string[] {
  const dir = join(ROOT, 'data', cls);
  return readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => join(dir, f));
}
