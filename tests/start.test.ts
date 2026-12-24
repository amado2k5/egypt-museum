// The monuments and sites to start with: every age is there, nothing outside Egypt, and no airport.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, type R, type Store } from '../site/lib/store.ts';
import { ageOf, AGES, PER_AGE, startWith, firstObjects } from '../site/templates/start.ts';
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
