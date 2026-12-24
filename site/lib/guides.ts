// Where to begin: for the words that visitors search most, a short list of pages that a person would name first.
// The list is schema/search-guides.json. The search page shows a guide above its results, and /search/subjects/ shows
// all of them without a script. Design: docs/engineering/11-search.md, section 9.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { guideKey, type GuideFile } from '../scripts/search-keys.js';
import { kindLabel } from '../templates/parts.ts';
import { t } from './strings.ts';
import type { R, Store } from './store.ts';

/** A page of a guide in the file: the id of a record, a story with the number of its part, or an address and its name. */
export type Target = string | [url: string, name: string];
export type GuideSource = { words: string[]; title: string; to: Target[] };
export type GuideLink = { url: string; label: string; hint: string };
export type Guide = { title: string; words: string[]; slug: string; links: GuideLink[] };
/** Each person with a year in which that person lived. */
export type StartLists = { people: Record<string, number> };

type File = { guides: GuideSource[]; start: StartLists };
const file = (): File => JSON.parse(readFileSync(join(ROOT, 'schema', 'search-guides.json'), 'utf8')) as File;

/** What is wrong with the words of the guides: a word that two guides claim, or a word that no query can reach. */
export function wordFaults(guides: GuideSource[]): string[] {
  const seen = new Map<string, string>();
  const faults: string[] = [];
  for (const g of guides) {
    for (const w of g.words) {
      const key = guideKey(w);
      if (!key) faults.push(`"${w}" of "${g.title}" has no word that counts`);
      else if (seen.has(key)) faults.push(`"${w}" of "${g.title}" is already a word of "${seen.get(key)}"`);
      seen.set(key, g.title);
    }
  }
  return faults;
}

function resolve(store: Store, target: Target): GuideLink | undefined {
  if (Array.isArray(target)) return { url: target[0], label: target[1], hint: '' };
  const [id, part] = target.split('#');
  const r: R | undefined = store.byId.get(id);
  if (!r?.url || store.schema.classes[r.cls]?.page === false) return undefined;
  const hint = kindLabel(store, r);
  const kind = hint.charAt(0).toUpperCase() + hint.slice(1);
  if (part === undefined) return { url: r.url, label: r.label, hint: kind };
  const p = store.stories.get(r.slug)?.parts[Number(part) - 1];
  return p ? { url: `${r.url}#s-${p.n}`, label: `${r.label}: ${p.title}`, hint: kind } : undefined;
}

/** Every guide with its pages. A guide that names a page that is not in the museum stops the build. */
export function guides(store: Store, source: GuideSource[] = file().guides): Guide[] {
  const faults = wordFaults(source);
  const out = source.map((g) => {
    const links: GuideLink[] = [];
    for (const target of g.to) {
      const l = resolve(store, target);
      if (l) links.push(l);
      else faults.push(`"${g.title}" names ${String(target)}, and the museum has no such page`);
    }
    return { title: g.title, words: g.words, slug: guideKey(g.words[0]).replace(/ /g, '-'), links };
  });
  if (faults.length) throw new Error(`schema/search-guides.json:\n  ${faults.join('\n  ')}`);
  return out;
}

/** The people that the hall of the people shows first, in the order of time. */
export function peopleToStartWith(store: Store): R[] {
  return Object.entries(file().start.people).map(([id, year]) => {
    const r = store.byId.get(id);
    if (!r) throw new Error(`schema/search-guides.json: the list of people names ${id}, and the museum has no such record`);
    // Many people share a name: a bishop of our time is also called Pachomius. The year says who is meant.
    const [from, to] = [r.start?.y ?? r.end?.y ?? year, r.end?.y ?? r.start?.y ?? year];
    if (year < from - 100 || year > to + 100) throw new Error(`schema/search-guides.json: ${id} lived about ${from} to ${to}, and the list means a person of the year ${year}`);
    return r;
  });
}

/** The file of the search page. */
export function guideFile(list: Guide[]): string {
  const k: Record<string, number> = {};
  list.forEach((g, i) => { for (const w of g.words) k[guideKey(w)] = i; });
  const body: GuideFile = { v: 1, k, g: list.map((g) => [t('guide.for', g.title), g.links.map((l) => [l.url, l.label, l.hint])]) };
  return JSON.stringify(body);
}
