// Where to begin: for the words that visitors search most, a short list of pages that a person would name first.
// The list is schema/search-guides.json. The search page shows a guide above its results, and /search/subjects/ shows
// all of them without a script. Design: docs/engineering/11-search.md, section 9.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { guideKey, norm, type GuideFile, type Shown } from '../scripts/search-keys.js';
import { kindLabel } from '../templates/parts.ts';
import { hintOf } from './search.ts';
import { t } from './strings.ts';
import type { R, Store } from './store.ts';

/** A page of a guide in the file: the id of a record, a story with the number of its part, or an address and its name. */
export type Target = string | [url: string, name: string];
export type GuideSource = {
  words: string[];
  /** The same words in Arabic. */
  ar?: string[];
  title: string;
  to: Target[];
  /** For some of the words, the page of `to` that stands first: "sadat" asks for Sadat and not for Naguib. */
  lead?: Record<string, string[]>;
};
/** The records that stand before all other results for a famous name, as a visitor types it. */
export type FirstSource = { words: string[]; to: string[] };
export type GuideLink = { url: string; label: string; hint: string };
export type Guide = { title: string; words: string[]; slug: string; links: GuideLink[]; lead: Map<string, number> };
/** Each person with a year in which that person lived. */
export type StartLists = { people: Record<string, number> };

type File = { guides: GuideSource[]; first: FirstSource[]; start: StartLists };
const file = (): File => JSON.parse(readFileSync(join(ROOT, 'schema', 'search-guides.json'), 'utf8')) as File;

/** What is wrong with the words of the guides: a word that two guides claim, or a word that no query can reach. */
export function wordFaults(guides: GuideSource[]): string[] {
  const seen = new Map<string, string>();
  const faults: string[] = [];
  for (const g of guides) {
    for (const w of [...g.words, ...(g.ar ?? [])]) {
      const key = guideKey(w);
      if (key.length < 2) faults.push(`"${w}" of "${g.title}" has no word that counts`);
      else if (seen.has(key)) faults.push(`"${w}" of "${g.title}" is already a word of "${seen.get(key)}"`);
      seen.set(key, g.title);
    }
    for (const [to, list] of Object.entries(g.lead ?? {})) {
      if (!g.to.includes(to)) faults.push(`"${g.title}" leads with ${to}, which is not one of its pages`);
      for (const w of list) if (!g.words.includes(w) && !g.ar?.includes(w)) faults.push(`"${g.title}" leads with ${to} for "${w}", which is not one of its words`);
    }
  }
  return faults;
}

export function resolve(store: Store, target: Target): GuideLink | undefined {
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
    const lead = new Map(Object.entries(g.lead ?? {}).flatMap(([to, list]) => list.map((w) => [guideKey(w), g.to.indexOf(to)] as [string, number])));
    return { title: g.title, words: [...g.words, ...(g.ar ?? [])], slug: guideKey(g.words[0]).replace(/ /g, '-'), links, lead };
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

/** The records of the famous names, by the plain form of each name. A record that is not in the museum stops the build. */
export function firstNames(store: Store, source: FirstSource[] = file().first): Record<string, Shown[]> {
  const out: Record<string, Shown[]> = {};
  const faults: string[] = [];
  for (const row of source) {
    const links = row.to.map((id) => {
      const l = resolve(store, id);
      if (!l) faults.push(`the famous name "${row.words[0]}" names ${id}, and the museum has no such page`);
      // The line of a result of the search: "Mosque · Cairo Governorate".
      return l ? [l.url, l.label, id.includes('#') ? l.hint : hintOf(store, store.byId.get(id)!)] as Shown : undefined;
    }).filter((l): l is Shown => Boolean(l));
    for (const w of row.words) {
      if (out[norm(w)]) faults.push(`the famous name "${w}" stands twice`);
      out[norm(w)] = links;
    }
  }
  if (faults.length) throw new Error(`schema/search-guides.json, first:\n  ${faults.join('\n  ')}`);
  return out;
}

/** The file of the search page. */
export function guideFile(list: Guide[], f: Record<string, Shown[]> = {}): string {
  const k: GuideFile['k'] = {};
  list.forEach((g, i) => { for (const w of g.words) { const at = g.lead.get(guideKey(w)); k[guideKey(w)] = at ? [i, at] : i; } });
  const body: GuideFile = { v: 1, k, g: list.map((g) => [t('guide.for', g.title), g.links.map((l) => [l.url, l.label, l.hint])]), f };
  return JSON.stringify(body);
}
