// "Where to begin": the guides of the search page (site/lib/guides.ts, schema/search-guides.json).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { firstNames, guideFile, guides, peopleToStartWith, wordFaults, type FirstSource, type GuideSource } from '../site/lib/guides.ts';
import { loadStories } from '../site/lib/story.ts';
import type { Store } from '../site/lib/store.ts';
import { answer, guideKey, norm, type GuideFile, type Index } from '../site/scripts/search-keys.js';

const ROOT = join(import.meta.dirname, '..');
const file = JSON.parse(readFileSync(join(ROOT, 'schema', 'search-guides.json'), 'utf8')) as { guides: GuideSource[]; first: FirstSource[]; start: { people: Record<string, number> } };

test('the words that do not name a subject are left out of a query', () => {
  assert.equal(guideKey('the gods of ancient Egypt'), 'gods');
  assert.equal(guideKey('Egyptian mummies'), 'mummies');
  assert.equal(guideKey('What did they eat in Egypt?'), 'they eat');
  assert.equal(guideKey('Valley of the Kings'), 'valley kings');
  assert.equal(guideKey("women's rights"), 'womens rights');
  // A query of such words only keeps them: it asks for Egypt itself.
  assert.equal(guideKey('Ancient Egypt'), 'ancient egypt');
  assert.equal(guideKey('the history of Egypt'), 'history egypt');
  assert.equal(guideKey('museums'), 'museums');
  assert.equal(guideKey('  '), '');
  // The same in Arabic, and the article of each word goes too.
  assert.equal(guideKey('المرأة في مصر القديمة'), guideKey('مرأة'));
  assert.equal(guideKey('العائلة المقدسة'), guideKey('عائلة مقدسة'));
  assert.equal(guideKey('كيف بنى المصريون الأهرامات'), guideKey('بني اهرامات'));
  assert.equal(guideKey('تاريخ مصر'), 'تاريخ مصر');
});

test('each word leads to one guide, and a query can reach it', () => {
  assert.deepEqual(wordFaults(file.guides), []);
  assert.equal(wordFaults([{ words: ['cat', 'cats'], title: 'A', to: [] }, { words: ['Cats'], title: 'B', to: [] }]).length, 1);
  assert.equal(wordFaults([{ words: ['cat'], ar: ['القط', 'قط'], title: 'A', to: [] }]).length, 1);
  assert.equal(wordFaults([{ words: ['cat'], title: 'A', to: ['a/b', 'a/c'], lead: { 'a/c': ['cat'] } }]).length, 0);
  assert.equal(wordFaults([{ words: ['cat'], title: 'A', to: ['a/b'], lead: { 'a/c': ['dog'] } }]).length, 2);
  assert.ok(file.guides.length >= 50);
  for (const g of file.guides) assert.ok(g.to.length >= 2 && g.to.length <= 7, `${g.title}: ${g.to.length} pages`);
});

test('every page of a guide and every person to start with is in the museum', () => {
  const ids = new Set<string>();
  for (const cls of readdirSync(join(ROOT, 'data'))) {
    if (cls === 'sign' || cls === 'source' || cls.startsWith('.')) continue;
    for (const f of readdirSync(join(ROOT, 'data', cls))) {
      if (!f.endsWith('.jsonl') || f.startsWith('.')) continue;
      for (const m of readFileSync(join(ROOT, 'data', cls, f), 'utf8').matchAll(/^\{"id":"([^"]+)"/gm)) ids.add(m[1]);
    }
  }
  const stories = new Map(loadStories().map((s) => [s.slug, s]));
  const wrong: string[] = [];
  for (const g of file.guides) {
    for (const target of g.to) {
      if (Array.isArray(target)) { assert.match(target[0], /^\/.*\/(#[a-z-]+)?$/); assert.ok(target[1]); continue; }
      const [id, part] = target.split('#');
      if (id.startsWith('story/')) {
        const s = stories.get(id.slice(6));
        if (!s || (part !== undefined && !s.parts[Number(part) - 1])) wrong.push(`${g.title}: ${target}`);
      } else if (part !== undefined || !ids.has(id)) wrong.push(`${g.title}: ${target}`);
    }
  }
  for (const row of file.first) {
    for (const target of row.to) {
      const [id, part] = target.split('#');
      if (id.startsWith('story/') ? !stories.get(id.slice(6))?.parts[Number(part ?? 1) - 1] : !ids.has(id)) wrong.push(`first ${row.words[0]}: ${target}`);
    }
  }
  const people = Object.keys(file.start.people);
  for (const id of people) if (!ids.has(id)) wrong.push(`people: ${id}`);
  assert.deepEqual(wrong, []);
  assert.ok(people.length >= 40);
  // The hall shows them in the order of time.
  const years = Object.values(file.start.people);
  assert.ok(years.every((y, i) => i === 0 || y >= years[i - 1] - 60), 'the people stand in the order of time');
});

test('the guides of the build: names, the parts of a story, and a page that is missing stops the build', () => {
  const rec = (id: string, label: string, cls: string, slug: string) => ({ id, label, cls, slug, kind: cls, url: `/${id}/` });
  const store = {
    byId: new Map([['topic/pasha', rec('topic/pasha', 'Pasha', 'topic', 'pasha')], ['story/war', rec('story/war', 'War', 'story', 'war')]]),
    stories: new Map([['war', { parts: [{ n: 1, title: 'A king' }, { n: 2, title: 'A canal' }] }]]),
    schema: { classes: { topic: { label: 'subject' }, story: { label: 'story' } }, kinds: { topic: {}, story: {} } },
  } as unknown as Store;
  const list = guides(store, [{ words: ['pasha', 'the pashas'], title: 'Pashas', to: ['topic/pasha', 'story/war#2', ['/time/', 'Time']] }]);
  assert.deepEqual(list[0].links.map((l) => [l.url, l.label]), [['/topic/pasha/', 'Pasha'], ['/story/war/#s-2', 'War: A canal'], ['/time/', 'Time']]);
  const f = JSON.parse(guideFile(list));
  assert.deepEqual(f.k, { pasha: 0, pashas: 0 });
  assert.equal(f.g[0][0], 'Pashas: where to begin');
  assert.throws(() => guides(store, [{ words: ['x y'], title: 'X', to: ['topic/none', 'story/war#3'] }]), /topic\/none[^]*story\/war#3/);
});

test('every guide, every exhibit and every hall can be asked for in Arabic', () => {
  const arabic = file.guides.filter((g) => g.ar?.some((w) => /\p{Script=Arabic}/u.test(w)));
  assert.deepEqual(file.guides.filter((g) => !arabic.includes(g)).map((g) => g.title), []);
  const pages = new Set(arabic.flatMap((g) => g.to.map((to) => (Array.isArray(to) ? to[0] : to).split('#')[0])));
  assert.deepEqual(loadStories().map((s) => `story/${s.slug}`).filter((id) => !pages.has(id)), []);
  assert.deepEqual(['/time/', '/places/', '/people/', '/collection/', '/writing/', '/stories/'].filter((hall) => !pages.has(hall)), []);
});

test('the famous names: each query puts its records first, whatever else has the name', async () => {
  const parts = Array.from({ length: 20 }, (_, i) => ({ n: i + 1, title: `Part ${i + 1}` }));
  const ids = [...new Set(file.first.flatMap((row) => row.to.map((to) => to.split('#')[0])))];
  const store = {
    byId: new Map(ids.map((id) => [id, { id, label: id, cls: id.split('/')[0], slug: id.split('/')[1], kind: 'x', url: `/${id}/` }])),
    stories: new Map(ids.filter((id) => id.startsWith('story/')).map((id) => [id.slice(6), { parts }])),
    schema: { classes: Object.fromEntries(ids.map((id) => [id.split('/')[0], { label: 'x' }])), kinds: Object.fromEntries(ids.map((id) => [id.split('/')[0], {}])) },
  } as unknown as Store;
  const f = firstNames(store);
  const index: Index = { v: 1, records: 1, names: 1, split: [], common: [], sk: [], skCommon: [] };
  for (const row of file.first) {
    for (const word of row.words) {
      // A namesake of the first rank, and the file of the guides as the build writes it.
      const load = () => ({ v: 1, r: [['/person/a-namesake/', word, '', 1]] as [string, string, string, number][], n: [0] });
      const { hits } = await answer(word, index, load, { v: 1, k: {}, g: [], f });
      const want = row.to.map((to) => (to.includes('#') ? `/${to.replace('#', '/#s-')}` : `/${to}/`));
      assert.deepEqual(hits.map((h) => h.url), [...want, '/person/a-namesake/'], word);
    }
  }
  assert.throws(() => firstNames(store, [{ words: ['nobody'], to: ['person/nobody'] }]), /person\/nobody/);
  assert.throws(() => firstNames(store, [{ words: ['mary', 'Mary'], to: ['person/maryam'] }]), /stands twice/);
});

test('a word of a guide can put its own page first, and a title before the word does not hide the guide', async () => {
  const index: Index = { v: 1, records: 0, names: 0, split: [], common: [], sk: [], skCommon: [] };
  const page = (n: string): [string, string, string] => [`/person/${n}/`, n, ''];
  const f: GuideFile = { v: 1, k: { president: 0, sadat: [0, 2], [guideKey('السادات')]: [0, 2] }, g: [['Presidents', [page('naguib'), page('nasser'), page('sadat')]]], f: { [norm('الحسين')]: [['/monument/husayn/', 'Al-Husayn', '']] } };
  const ask = async (q: string) => { const r = await answer(q, index, () => null, f); return [r.guide?.[1][0][1], r.hits[0]?.url]; };
  assert.deepEqual(await ask('presidents of Egypt'), [undefined, undefined]);
  assert.deepEqual(await ask('president'), ['naguib', undefined]);
  assert.deepEqual(await ask('Sadat'), ['sadat', undefined]);
  assert.deepEqual(await ask('President Sadat'), ['sadat', undefined]);
  assert.deepEqual(await ask('الرئيس السادات'), ['sadat', undefined]);
  assert.deepEqual(await ask('الحسين'), [undefined, '/monument/husayn/']);
  // Without its file the page still answers with the names.
  assert.equal((await answer('sadat', index, () => null, null)).guide, null);
});

test('a namesake of another age stops the build', () => {
  const people = Object.keys(file.start.people);
  const store = (year?: number) => ({ byId: new Map(people.map((id) => [id, { id, start: { y: year ?? file.start.people[id] } }])) }) as unknown as Store;
  assert.equal(peopleToStartWith(store()).length, people.length);
  assert.throws(() => peopleToStartWith(store(1935)), /the list means a person of the year/);
});
