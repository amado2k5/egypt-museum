// The rulers of Egypt: who must stand on /time/rulers/ and who must not, the years that a source gives for a reign, and
// the ruler before and after each ruler.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ruleYears, rulersByChapter, type Reign, type RulerRules } from '../site/lib/calendar.ts';
import { load } from '../site/lib/store.ts';
import { succession, type Person } from '../site/lib/succession.ts';
import { rulersOf, saysMore } from '../site/templates/calendar.ts';
import { chapterInOffice, ruleReader, type ReignRow, type RuleFile } from '../tools/ingest/lib/rule.ts';
import type { Rel, Src } from '../tools/ingest/lib/types.ts';

/** At least one ruler for every chapter from the Early Dynastic Period to today. Each stands there with years and a source. */
const MUST: Record<string, string[]> = {
  'early-dynastic': ['den'],
  'old-kingdom': ['djoser', 'sneferu', 'khufu', 'khafra', 'menkaure', 'sahure', 'unas', 'pepi-ii'],
  'first-intermediate': ['intef-ii'],
  'middle-kingdom': ['mentuhotep-ii', 'senusret-iii', 'amenemhat-iii'],
  'second-intermediate': ['khyan', 'apepi'],
  'new-kingdom': ['hatshepsut', 'thutmose-iii', 'akhenaten', 'tutankhamun', 'ramesses-ii'],
  'third-intermediate': ['psusennes-i', 'shabaka'],
  'late-period': ['psamtik-i', 'cambyses-ii', 'nectanebo-ii'],
  ptolemaic: ['alexander-the-great', 'ptolemy-i-soter', 'cleopatra'],
  roman: ['augustus', 'hadrian', 'diocletian'],
  'byzantine-coptic': ['justinian-i', 'heraclius'],
  'arab-conquest-rashidun': ['amr-ibn-al-as'],
  umayyad: ['abd-al-aziz-ibn-marwan'],
  abbasid: ['salih-ibn-ali'],
  tulunid: ['ahmad-ibn-tulun'],
  ikhshidid: ['muhammad-ibn-tughj-al-ikhshid'],
  fatimid: ['al-muizz-li-din-allah', 'al-hakim-bi-amr-allah'],
  ayyubid: ['al-malik-al-kamil'],
  'bahri-mamluk': ['qutuz', 'baybars', 'al-nasir-muhammad-ibn-qalawun'],
  'burji-mamluk': ['barquq', 'qaitbay', 'tuman-bay-ii'],
  ottoman: ['selim-i', 'suleiman-the-magnificent'],
  'french-expedition': ['napoleon'],
  'muhammad-ali': ['muhammad-ali'],
  khedivate: ['ismail-pasha', 'muhammad-tawfiq-pasha'],
  'british-occupation': ['abbas-hilmi-ii', 'hussein-kamel-of-egypt'],
  kingdom: ['fuad-i-of-egypt', 'farouk-of-egypt'],
  'republic-nasser': ['mohamed-naguib', 'gamal-abdel-nasser'],
  'republic-sadat-mubarak': ['anwar-sadat', 'hosni-mubarak'],
  'egypt-today': ['mohamed-morsi', 'adly-mansour', 'abdel-fattah-el-sisi'],
};
/** People who are close to the rule of Egypt in the sources and did not rule it. */
const MUST_NOT = ['zakaria-mohieddin', 'tusun-pasha'];

const store = load();
const { got, reigns } = rulersOf(store);

test('every chapter from the Early Dynastic Period to today has the rulers that must be there, with years and a source', () => {
  const bare = (id: string) => id.slice(id.indexOf('/') + 1);
  const chapters = got.chapters.filter((c) => bare(c.id) !== 'before-writing');
  assert.deepEqual(chapters.map((c) => bare(c.id)).sort(), Object.keys(MUST).sort());
  for (const c of chapters) {
    const here = new Set(c.rows.flatMap((r) => (r.reign ? [r.reign.person] : [])));
    for (const slug of MUST[bare(c.id)]!) {
      const id = `person/${slug}`;
      assert.ok(here.has(id), `${id} does not stand with years under ${c.id}`);
      const r = store.byId.get(id)!;
      const said = [...(r.rel ?? []).filter((e) => e[0] === 'held_office' || e[0] === 'ruler_of').map((e) => e[2]?.s), ...(r.facts ?? []).filter((f) => f.k === 'office').map((f) => f.s)];
      assert.ok(said.some((s) => typeof s === 'number' && r.src?.[s]), `${id}: no office has a source`);
    }
  }
});

test('nobody stands among the rulers who did not rule', () => {
  for (const slug of MUST_NOT) {
    assert.ok(store.byId.has(`person/${slug}`), `there is no record person/${slug}`);
    assert.ok(!reigns.some((x) => x.person === `person/${slug}`), `person/${slug} stands among the rulers`);
  }
});

test('a page of a ruler leads to the ruler before and to the ruler after', () => {
  const nb = (slug: string) => { const r = store.byId.get(`person/${slug}`)!; return [r.nb?.e, r.nb?.l]; };
  assert.deepEqual(nb('gamal-abdel-nasser'), ['person/mohamed-naguib', 'person/anwar-sadat']);
  assert.equal(nb('ramesses-ii')[0], 'person/seti-i');
  assert.deepEqual(nb('fuad-i-of-egypt'), ['person/hussein-kamel-of-egypt', 'person/farouk-of-egypt']);
});

test('the steps of the rulers follow the page of the rulers, and "later" and then "earlier" leads back', () => {
  const ruled = new Set(reigns.map((x) => x.person));
  let steps = 0;
  for (const id of ruled) {
    const r = store.byId.get(id)!;
    const dated = reigns.some((x) => x.person === id && x.kind === 'office' && ruleYears(x));
    if (!dated) continue;
    if (r.nb?.l) { steps++; assert.equal(store.byId.get(r.nb.l)!.nb?.e, id, `${id} -> ${r.nb.l} does not lead back`); }
    if (r.nb?.e) assert.equal(store.byId.get(r.nb.e)!.nb?.l, id, `${r.nb.e} -> ${id} does not lead on`);
  }
  assert.ok(steps > 250, `only ${steps} rulers have a ruler after them`);
  const nb = (slug: string) => store.byId.get(`person/${slug}`)!.nb!;
  assert.deepEqual([nb('hatshepsut').e, nb('hatshepsut').l, nb('thutmose-iii').l], ['person/thutmose-ii', 'person/thutmose-iii', 'person/amenhotep-ii']);
  // No king stands on the page between a king and the one that his page leads to.
  const rows = got.chapters.find((c) => c.id === 'period/new-kingdom')!.rows.flatMap((x) => (x.reign ? [x.reign.person] : []));
  for (let i = 1; i < rows.length; i++) assert.equal(store.byId.get(rows[i - 1]!)!.nb?.l, rows[i], `after ${rows[i - 1]}`);
});

const RULES = {
  offices: [{ id: 'topic/king', label: 'King' }, { id: 'topic/governor', label: 'Governor', under: true }],
  office_facts: [], generic_offices: [], words: [], consort: [], ruler_of: [], houses: [], exclude: [], doubt: [],
} as unknown as RulerRules;
const ruler = (id: string, office: string, from: number, to: number, more: Rel[] = []): Person =>
  ({ id: `person/${id}`, cls: 'person', label: id, rel: [['held_office', office, { s: 0, from, to }], ...more] });

test('among rulers of one year the source says who came after whom', () => {
  const after = (id: string): Rel => ['successor_of', `person/${id}`, { s: 0, office: 'topic/king' }];
  const people = [ruler('d', 'topic/king', 193, 193, [after('p')]), ruler('p', 'topic/king', 193, 193, [after('c')]), ruler('c', 'topic/king', 180, 192)];
  const s = succession(people, RULES, () => false);
  assert.deepEqual([s.get('person/c')?.l, s.get('person/p')?.l, s.get('person/d')?.l], ['person/p', 'person/d', undefined]);
});

test('a governor with no ruler above stands in the line of the rulers', () => {
  const s = succession([ruler('e', 'topic/king', 610, 641), ruler('w', 'topic/governor', 640, 664), ruler('t', 'topic/king', 700, 720)], RULES, () => false);
  assert.deepEqual([s.get('person/e')?.l, s.get('person/w')?.l, s.get('person/t')?.e], ['person/w', 'person/t', 'person/w']);
});

test('succession: the same office comes first, then a rule whose years touch; a hundred years apart is no neighbour', () => {
  const people = [
    ruler('a', 'topic/king', 100, 110), ruler('b', 'topic/king', 110, 120), ruler('g', 'topic/governor', 105, 112),
    ruler('h', 'topic/governor', 112, 125), ruler('far', 'topic/king', 400, 410),
  ];
  const s = succession(people, RULES, () => false);
  assert.deepEqual(s.get('person/b'), { e: 'person/a' });
  // The governor of the same years is no neighbour of the king while a king stands beside him.
  assert.equal(s.get('person/a')?.l, 'person/b');
  assert.equal(s.get('person/g')?.l, 'person/h');
  assert.equal(s.get('person/far'), undefined);
});

const row = (more: Partial<ReignRow> = {}): ReignRow => ({ wikidata: 'Q90000020', label: 'X', office: 'topic/king', from: 100, to: 110, src: 'source/book', loc: 'p. 1', says: 'from 100 to 110', ...more });
const file = (...rows: ReignRow[]): RuleFile => ({
  offices: [{ id: 'topic/king', wikidata: 'Q90000021', label: 'King' }], jurisdictions: [], about_dates: { qualifier: 'P1480', values: [] }, reigns: rows,
});

test('a reign from a book or an object: it takes the place of the same office with no date, and brings its source', () => {
  const rel: Rel[] = [['held_office', 'topic/king', { s: 0 }], ['born_in', 'place/x', { s: 0 }]];
  const src: Src[] = [{ id: 'source/wikidata', loc: 'Q90000020' }];
  assert.equal(ruleReader(file(row({ circa: true }))).addReigns('Q90000020', rel, src, '2026-12'), 1);
  assert.deepEqual(rel, [['born_in', 'place/x', { s: 0 }], ['held_office', 'topic/king', { s: 1, from: 100, to: 110, circa: true }]]);
  assert.deepEqual(src[1], { id: 'source/book', loc: 'p. 1', at: '2026-12' });
  // A person with no row keeps what the record has.
  assert.equal(ruleReader(file(row())).addReigns('Q90000022', rel, src, '2026-12'), 0);
});

test('a reign from a book does not go over the years of the first source without the word "instead"', () => {
  const dated = (): Rel[] => [['held_office', 'topic/king', { s: 0, from: 90, to: 95 }]];
  assert.throws(() => ruleReader(file(row())).addReigns('Q90000020', dated(), [], '2026-12'), /gives years/);
  const rel = dated();
  ruleReader(file(row({ instead: true }))).addReigns('Q90000020', rel, [], '2026-12');
  assert.deepEqual(rel, [['held_office', 'topic/king', { s: 0, from: 100, to: 110 }]]);
  // "instead" is an error when there is nothing to replace.
  assert.throws(() => ruleReader(file(row({ instead: true }))).addReigns('Q90000020', [['held_office', 'topic/king', { s: 0 }]], [], '2026-12'), /not needed/);
});

test('the chapter of a person is the one with the most years in office', () => {
  assert.equal(chapterInOffice([{ from: 1956, to: 1970 }]), 'period/republic-nasser');
  assert.equal(chapterInOffice([{ from: 1917, to: 1936 }]), 'period/kingdom');
  assert.equal(chapterInOffice([]), undefined);
});

test('a reign of a numbered dynasty stands under the chapter of the dynasty, whatever its years say', () => {
  const chapters = [{ id: 'one', start: -300, end: -200 }, { id: 'two', start: -200, end: -100 }];
  const chapterOf = (y: number) => chapters.find((c) => y >= c.start && y < c.end)?.id;
  const x: Reign = { person: 'person/early', kind: 'office', via: 'held_office', office: 'King', from: -230, to: -220, house: 'state/h', dynasty: 1 } as Reign;
  const out = rulersByChapter([x], chapters, chapterOf, () => undefined, 2026, (r) => (r.dynasty === 1 ? 'two' : undefined));
  assert.deepEqual(out.chapters.map((c) => c.rows.filter((r) => r.reign).length), [0, 1]);
  assert.deepEqual(ruleYears(x), [-230, -220]);
});

test('a description that repeats the row is not printed again', () => {
  for (const d of ['Pharaoh of ancient Egypt', 'Egyptian pharaoh (1600–1600)', 'Monarch']) assert.equal(saysMore(d), false, d);
  for (const d of ['Usurper of the throne', 'Predynastic pharaoh of Upper Egypt']) assert.equal(saysMore(d), true, d);
});
