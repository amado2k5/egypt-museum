// The monuments and sites to start with: every age is there, nothing outside Egypt, and no airport.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, type R, type Store } from '../site/lib/store.ts';
import { existsSync, readFileSync } from 'node:fs';
import { ageOf, AGES, PER_AGE, startWith, firstObjects, firstWritings } from '../site/templates/start.ts';
import { crossingLine } from '../site/templates/axes.ts';
import { exhibitOf, exhibitSection } from '../site/templates/exhibit.ts';
import { holdings, keepersLine } from '../site/lib/holdings.ts';
import { cards, saysNothing } from '../site/templates/parts.ts';
import { isGone, isSight, sightsByGovernorate } from '../site/templates/visit.ts';
import { governorateOf, isAbroad } from '../site/lib/where.ts';

const store: Store = load();
const chapters = { chapters: store.chapters };
const rec = (kind: string, extra: Partial<R> = {}): R => ({ id: 'monument/x', cls: 'monument', kind, label: 'x', src: [], inb: [], ...extra }) as unknown as R;

test('the age of a monument: its chapter, else its stated style, else a kind of one age only', () => {
  assert.equal(ageOf(chapters, rec('temple', { chapter: 'period/new-kingdom' })), 'pharaonic');
  assert.equal(ageOf(chapters, rec('temple', { chapter: 'period/ptolemaic' })), 'greek-roman');
  assert.equal(ageOf(chapters, rec('fortress', { chapter: 'period/ayyubid' })), 'islamic');
  assert.equal(ageOf(chapters, rec('mosque', { chapter: 'period/muhammad-ali' })), 'modern');
  // A church from before the modern age stands with the churches, also when its date is after the conquest.
  assert.equal(ageOf(chapters, rec('church', { chapter: 'period/arab-conquest-rashidun' })), 'coptic');
  assert.equal(ageOf(chapters, rec('church', { chapter: 'period/kingdom' })), 'modern');
  assert.equal(ageOf(chapters, rec('monastery')), 'coptic');
  assert.equal(ageOf(chapters, rec('archaeological-site', { facts: [{ k: 'style', v: 'Hellenistic architecture' }] })), 'greek-roman');
  assert.equal(ageOf(chapters, rec('mosque')), 'islamic');
  // A temple without a date can be of the pharaohs or of the Ptolemies: the museum does not guess.
  assert.equal(ageOf(chapters, rec('temple')), undefined);
  for (const [, first] of AGES) assert.ok(store.chapters.some((c) => c.id === first), first);
});

test('the choice covers the five ages, with sights in Egypt only and each once', () => {
  const groups = startWith(store);
  assert.deepEqual(groups.map((g) => g.age), ['pharaonic', 'greek-roman', 'coptic', 'islamic', 'modern', 'undated']);
  const all = groups.flatMap((g) => g.list);
  assert.equal(new Set(all.map((r) => r.id)).size, all.length);
  for (const g of groups) assert.ok(g.list.length > 0 && g.list.length <= PER_AGE, g.age);
  for (const r of all) {
    assert.ok(isSight(r) && governorateOf(store, r), r.id);
    assert.ok(!r.geo || !isAbroad(r.geo[0], r.geo[1]), r.id);
    assert.doesNotMatch(r.kind, /airport|street|square|stadium|port|station/, r.id);
  }
  // One building with two records stands there once.
  assert.equal(all.filter((r) => /muhammad ali/i.test(r.label)).length <= 1, true);
});

test('no list of a governorate holds an airport, a street, a square, a stadium, a shopping centre or a thing abroad', () => {
  const lists = sightsByGovernorate(store);
  assert.equal(lists.size, 27);
  for (const r of [...lists.values()].flat()) {
    assert.ok(!['airport', 'street', 'square', 'stadium', 'port', 'railway-station'].includes(r.kind), r.id);
    if (r.kind === 'building') assert.doesNotMatch(`${r.label} ${r.desc ?? ''}`, /shopping|hotel|residential tower|metro station|airport/i, r.id);
    assert.ok(!isGone(r), r.id);
  }
  const ids = new Set([...lists.values()].flat().map((r) => r.id));
  for (const id of ['monument/dome-of-the-rock', 'monument/luxor-obelisk', 'monument/temple-of-debod', 'monument/temple-of-dendur', 'monument/cairo-international-airport', 'monument/tahrir-square']) {
    assert.ok(store.byId.has(id), id);
    assert.ok(!ids.has(id), id);
  }
  for (const id of ['monument/karnak-temple-complex', 'monument/masjid-ibn-tulun', 'monument/hanging-church']) assert.ok(ids.has(id), id);
});

test('the first objects: five ages, most of them after the pharaohs, no object twice, a picture for most', () => {
  const groups = firstObjects(store);
  assert.deepEqual(groups.map((g) => g.age), ['pharaonic', 'greek-roman', 'coptic', 'islamic', 'modern']);
  const all = groups.flatMap((g) => g.list);
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.filter((r) => (r.start?.y ?? 0) >= -332 || !r.start).length >= all.length * 2 / 3);
  assert.ok(all.filter((r) => r.img).length >= all.length * 3 / 4);
  assert.throws(() => firstObjects(store, { pharaonic: ['object/none'], 'greek-roman': [], coptic: [], islamic: [], modern: [] }), /not in the museum/);
});

test('the hall of writing begins with nine chosen by hand; each has an account, and its line stands on the card', () => {
  const { list, lines } = firstWritings(store);
  assert.equal(list.length, 9);
  for (const r of list) assert.ok(existsSync(new URL(`../content/en/${r.id}.md`, import.meta.url)), `${r.id} has no account`);
  const html = String(cards(store, list, { lines }));
  for (const line of Object.values(lines)) assert.ok(html.includes(line), line);
  assert.throws(() => firstWritings(store, { 'work/nothing': 'x' }), /work\/nothing is not in the museum/);
});

test('the exhibit stands at the head of the page of its subject: every pair is there, and a wrong one stops the build', () => {
  const pairs = (JSON.parse(readFileSync(new URL('../site/config/exhibits.json', import.meta.url), 'utf8')) as { of: Record<string, string> }).of;
  for (const id of Object.keys(pairs)) {
    const r = store.byId.get(id);
    assert.ok(r, `${id} is not in the museum`);
    assert.match(String(exhibitSection(store, r)), /<aside class="exhibit"/, id);
  }
  for (const id of ['topic/islam-in-egypt', 'topic/christianity-in-egypt', 'topic/history-of-the-jews-in-egypt']) {
    const html = String(exhibitSection(store, store.byId.get(id)!));
    assert.match(html, /href="\/story\/the-faiths-of-egypt\/#s-\d+"/);
    assert.match(html, /The whole exhibit: <a href="\/story\/the-faiths-of-egypt\/"/);
    assert.match(html, /<img class="thumb"/);
  }
  const plain = store.byId.get('person/narmer')!;
  assert.equal(exhibitOf('person/narmer'), undefined);
  assert.equal(exhibitSection(store, plain), '');
  assert.throws(() => exhibitSection(store, plain, 'story/the-faiths-of-egypt#99'), /no such exhibit or part/);
  // Beside the name of a prophet stands no picture, also not that of the exhibit.
  assert.doesNotMatch(String(exhibitSection(store, store.byId.get('person/musa')!)), /<img/);
});

test('a line that says only "Building in Egypt" is not shown; the home page has a better one for the house in Cairo', () => {
  assert.ok(saysNothing('House', 'Building in Egypt'));
  assert.ok(saysNothing('Mosque', 'Mosque in Egypt'));
  assert.ok(!saysNothing('Mosque', 'Largest mosque in Egypt'));
  assert.ok(!saysNothing('Mosque', 'Mosque in Cairo, Egypt'));
  const house = store.byId.get('monument/al-suhaymi-house')!;
  assert.doesNotMatch(String(cards(store, [house])), /class="desc"/);
  const lines = store.site.age_lines as Record<string, string>;
  for (const id of Object.keys(lines)) assert.ok((store.site.ages as string[]).includes(id), id);
  assert.ok(String(cards(store, [house], { lines })).includes(lines[house.id]));
});

test('the figures of the hall of the collection add up', () => {
  const s = holdings(store);
  const text = String(keepersLine(store)).replace(/<[^>]*>/g, '');
  const figures = [...text.matchAll(/\d[\d,]*/g)].map((m) => Number(m[0].replace(/,/g, '')));
  assert.equal(figures[0] + figures[3] + figures[4], figures[1], text);
  assert.deepEqual(figures.slice(0, 3), [s.inHolders, s.objects, s.holders]);
});

test('a crossing with no record is a name with a 0, and no link to an empty page', () => {
  assert.match(String(crossingLine('/at/nubia/fatimid/', 'The Fatimids', 1200)), /<a href="\/at\/nubia\/fatimid\/">The Fatimids<\/a> <span class="count">1,200</);
  assert.doesNotMatch(String(crossingLine('/at/nubia/fatimid/', 'The Fatimids', 0)), /<a/);
});
