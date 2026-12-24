// The list of places by Arabic name: every name is in it once, the common first words have lists of their own, and
// the order is that of the Arabic alphabet.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arabicGroups, arabicIndex, arabicSortKey, FIRST_WORDS, GROUP_FROM, SPLIT_FROM } from '../site/templates/arabic.ts';
import { arabicName } from '../site/templates/parts.ts';
import { load, type R } from '../site/lib/store.ts';

const store = load();
const named = (store.byClass.get('place') ?? []).filter((p) => p.names?.some((n) => n.lang === 'ar'));
const place = (n: number, ar: string): R => ({ id: `place/p${n}`, cls: 'place', kind: 'village', label: `P${n}`, url: `/place/p${n}/`, names: [{ t: ar, lang: 'ar' }], src: [], inb: [], sort: `p${n}` }) as unknown as R;

test('the key of an Arabic name: no article, one form of alif, digits of both kinds', () => {
  assert.equal(arabicSortKey('الأقصر'), 'اقصر');
  assert.equal(arabicSortKey('عزبة ٦٤'), arabicSortKey('عزبة 64'));
  assert.equal(arabicSortKey('6 أكتوبر'), 'اكتوبر');
});

test('a word has a list of its own only when many names begin with it; "أبو", "بني" and "كوم" never have one', () => {
  const many = Array.from({ length: GROUP_FROM + 1 }, (_x, i) => place(i, i % 2 ? `عزبة ياسر ${i}` : `عزبة البحر ${i}`));
  const g = arabicGroups([...many, place(900, 'كفر الدوار'), place(901, 'أبو تيج'), place(902, 'العزبة'), place(903, 'عزبة 7')]);
  assert.deepEqual(g.words.map((w) => w.slug), ['izba']);
  const izba = g.words[0]!;
  // The next word gives the order, without its article: ب before ي. What has no second word stands at the end.
  assert.deepEqual([...izba.letters.keys()].sort(), ['ب', 'ي']);
  assert.match(arabicName(izba.items[0]!.r)!.replace('ال', ''), /بحر/);
  assert.deepEqual(izba.rest.map((x) => arabicName(x.r)), ['العزبة', 'عزبة 7']);
  // Two names of a word are not enough for a list: they stand under their letter.
  assert.deepEqual(g.letters.get('ك')!.map((x) => x.r.id), ['place/p900']);
  assert.deepEqual(g.letters.get('ا')!.map((x) => x.r.id), ['place/p901']);
  for (const word of ['أبو', 'بني', 'كوم']) assert.ok(!FIRST_WORDS.some(([w]) => w === word), word);
  assert.equal(new Set(FIRST_WORDS.map(([, slug]) => slug)).size, FIRST_WORDS.length);
  // An address of a word can never be the number of a page.
  for (const [, slug] of FIRST_WORDS) assert.match(slug, /^[a-z]+$/);
});

test('every place with an Arabic name is in the lists once, and no letter is crowded by one word', () => {
  const g = arabicGroups(named);
  const ids = [...[...g.letters.values()].flat().map((x) => x.r.id), ...g.words.flatMap((w) => w.items.map((x) => x.r.id))];
  assert.equal(ids.length, g.total);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(g.total, named.filter((p) => arabicSortKey(arabicName(p) ?? '')).length);
  for (const slug of ['izba', 'kafr', 'naga', 'mit', 'munshaa']) assert.ok(g.words.some((w) => w.slug === slug), slug);
  for (const [l, list] of g.letters) assert.ok(list.length <= 1000, `${l}: ${list.length}`);
  for (const w of g.words) {
    assert.equal(w.items.length, [...w.letters.values()].reduce((n, x) => n + x.length, 0) + w.rest.length, w.slug);
    for (const list of w.letters.values()) for (let i = 1; i < list.length; i++) assert.ok(list[i - 1]!.k <= list[i]!.k);
  }
});

test('the pages: a letter leads to its common words, and to the names whose second word begins with it', () => {
  const items = [...Array.from({ length: SPLIT_FROM + 1 }, (_x, i) => place(i, `عزبة بدر ${i}`)), place(900, 'عمار'), place(901, 'بدر')];
  const files = new Map<string, string>();
  const out = { page: (url: string, html: string) => { assert.ok(!files.has(url), url); files.set(url, html); } } as never;
  const n = arabicIndex(store, out, { base: '/x/', title: 'T', items, crumbs: [] });
  assert.equal(n, files.size);
  assert.ok(files.has('/x/18/') && files.has('/x/2/') && files.has('/x/izba/') && files.has('/x/izba/2/') && files.has('/x/izba/2/4/'));
  // The letter ع leads to the list of the word; the letter ب leads to the names with ب after the word.
  assert.match(files.get('/x/18/')!, /href="\/x\/izba\/"/);
  assert.match(files.get('/x/2/')!, /href="\/x\/izba\/2\/"/);
  assert.match(files.get('/x/18/')!, /href="\/place\/p900\/"/);
  assert.doesNotMatch(files.get('/x/18/')!, /href="\/place\/p0\/"/);
  assert.match(files.get('/x/izba/2/')!, /href="\/place\/p0\/"/);
});
