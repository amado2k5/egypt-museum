// "Where to begin": the guides of the search page (site/lib/guides.ts, schema/search-guides.json).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { guideFile, guides, peopleToStartWith, wordFaults, type GuideSource } from '../site/lib/guides.ts';
import { loadStories } from '../site/lib/story.ts';
import type { Store } from '../site/lib/store.ts';
import { guideKey } from '../site/scripts/search-keys.js';

const ROOT = join(import.meta.dirname, '..');
const file = JSON.parse(readFileSync(join(ROOT, 'schema', 'search-guides.json'), 'utf8')) as { guides: GuideSource[]; start: { people: Record<string, number> } };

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
});

test('each word leads to one guide, and a query can reach it', () => {
  assert.deepEqual(wordFaults(file.guides), []);
  assert.equal(wordFaults([{ words: ['cat', 'cats'], title: 'A', to: [] }, { words: ['Cats'], title: 'B', to: [] }]).length, 1);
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

test('a namesake of another age stops the build', () => {
  const people = Object.keys(file.start.people);
  const store = (year?: number) => ({ byId: new Map(people.map((id) => [id, { id, start: { y: year ?? file.start.people[id] } }])) }) as unknown as Store;
  assert.equal(peopleToStartWith(store()).length, people.length);
  assert.throws(() => peopleToStartWith(store(1935)), /the list means a person of the year/);
});
