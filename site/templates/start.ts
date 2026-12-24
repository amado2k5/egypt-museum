// The monuments and sites to start with, for the hall "Places": a few of the best known of each age of Egypt.
// The choice is a rule and not a list, so it follows the records. See docs/engineering/08-places.md, section 13.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { byName, type R, type Store } from '../lib/store.ts';
import { governorateOf } from '../lib/where.ts';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { isGone, isSight } from './visit.ts';

/** The five ages, each with its first chapter. An age ends where the next one begins. */
export const AGES = [
  ['pharaonic', 'period/before-writing'],
  ['greek-roman', 'period/ptolemaic'],
  ['coptic', 'period/byzantine-coptic'],
  ['islamic', 'period/arab-conquest-rashidun'],
  ['modern', 'period/french-expedition'],
] as const;
export type Age = (typeof AGES)[number][0];

const CHRISTIAN = new Set(['church', 'monastery']);
const MUSLIM = new Set(['mosque', 'madrasa', 'sufi-lodge']);
const FACTS: [RegExp, Age][] = [[/hellenistic|ptolemaic|ancient rom/i, 'greek-roman'], [/islamic/i, 'islamic']];

/**
 * The age of a monument, or undefined when its record does not say. The chapter decides. A church or a monastery
 * from before the modern age stands with the Christian ones, whatever its chapter: the Hanging Church has a date
 * after the conquest. For a record with no chapter, its stated style or culture decides, then a kind that belongs to
 * one age. A temple with no date has no age: many a temple in the old style was built under the Ptolemies.
 */
export function ageOf(store: Pick<Store, 'chapters'>, r: R): Age | undefined {
  const n = (id: string) => store.chapters.findIndex((c) => c.id === id);
  const at = r.chapter ? n(r.chapter) : -1;
  let age: Age | undefined;
  if (at >= 0) for (const [name, first] of AGES) if (at >= n(first)) age = name;
  if (CHRISTIAN.has(r.kind) && age !== 'modern') return 'coptic';
  if (age) return age;
  for (const f of r.facts ?? []) {
    if (f.k !== 'style' && f.k !== 'culture') continue;
    for (const [words, name] of FACTS) if (words.test(String(f.v))) return name;
  }
  return MUSLIM.has(r.kind) ? 'islamic' : r.kind === 'pyramid' ? 'pharaonic' : undefined;
}

/** The words of a name that tell buildings apart: "Mosque of Muhammad Ali, Cairo Citadel" is the "Muhammad Ali Mosque". */
const words = (r: R) => new Set(r.label.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').split(/[ -]+/).filter((w) => w && !['the', 'of', 'al', 'el', 'in', 'cairo'].includes(w)));
/** True when every word of the shorter name is in the longer one: then the two records are taken for one building. */
function sameName(a: R, b: R): boolean {
  const [x, y] = [words(a), words(b)].sort((p, q) => p.size - q.size) as [Set<string>, Set<string>];
  return x.size > 1 && a.kind === b.kind && [...x].every((w) => y.has(w));
}

/** How many sites each age shows, and how many the group of the undated ones shows. */
export const PER_AGE = 6;

/**
 * The best-known sights of each age: first by importance, then by the number of records and open books that lead to
 * them. What is gone may be here (the Lighthouse of Alexandria is a site to read about), but after its equals. The
 * last group holds the sites of the first rank whose records give no age.
 */
export function startWith(store: Store): { age: Age | 'undated'; list: R[] }[] {
  const known = (r: R) => r.inb.length + (store.library.get(r.id)?.length ?? 0);
  const rank = (a: R, b: R) => (a.imp ?? 3) - (b.imp ?? 3) || Number(isGone(a)) - Number(isGone(b)) || known(b) - known(a) || byName(a, b);
  const sights = (store.byClass.get('monument') ?? []).filter((r) => isSight(r) && governorateOf(store, r)).sort(rank);
  const groups = new Map<Age | 'undated', R[]>([...AGES.map(([a]) => [a, []] as [Age, R[]]), ['undated', []]]);
  for (const r of sights) {
    const age = ageOf(store, r) ?? 'undated';
    const l = groups.get(age)!;
    if (l.length < PER_AGE && (age !== 'undated' || r.imp === 1) && !l.some((x) => sameName(x, r))) l.push(r);
  }
  return [...groups].filter(([, l]) => l.length).map(([age, list]) => ({ age, list }));
}

/** The objects that the hall "Collection" shows first, by age: a list made by hand, schema/start-objects.json. */
export function firstObjects(store: Pick<Store, 'byId'>, lists = JSON.parse(readFileSync(join(ROOT, 'schema', 'start-objects.json'), 'utf8')) as Record<Age, string[]>): { age: Age; list: R[] }[] {
  return AGES.map(([age]) => ({ age, list: lists[age].map((id) => {
    const r = store.byId.get(id);
    if (!r) throw new Error(`schema/start-objects.json: ${id} is not in the museum`);
    return r;
  }) }));
}

/** The works and writers that the hall "Writing" shows first, each with a line from its own account: site/config/writing.json. */
export function firstWritings(store: Pick<Store, 'byId'>, lines = (JSON.parse(readFileSync(join(ROOT, 'site', 'config', 'writing.json'), 'utf8')) as { first: Record<string, string> }).first): { list: R[]; lines: Record<string, string> } {
  const list = Object.keys(lines).map((id) => {
    const r = store.byId.get(id);
    if (!r) throw new Error(`site/config/writing.json: ${id} is not in the museum`);
    return r;
  });
  return { list, lines };
}
