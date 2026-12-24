// Why a record is in a museum of Egypt. The harvest of Wikidata is wide: it holds every event that names the Mediterranean
// Sea and every person who died on it. An event, a person or a subject has a record only when one line can say what it has
// to do with Egypt: a word of its name or its description, a statement that names an Egyptian place, state or office, or
// a close link to a record that has such a line. The words and the properties are in schema/belong.json, with the
// entities that a person looked at and kept, or left out, against the rule. docs/engineering/04-architecture.md, section 5b.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dateFromWikidata } from './chronology.ts';
import { DATA, ROOT } from './paths.ts';
import { officeStatements } from './rule.ts';
import { first, ids, type WdEntity, type WdTime } from './wd.ts';

export type BelongFile = {
  about: string;
  /** Parts of regular expressions; each stands for a whole word. */
  words: string[];
  /** The words in Arabic, without the article, for the records of islam.museum; and its ids for the places of Egypt (lib/names-egypt.ts). */
  words_ar: string[];
  places_im: string[];
  /** Words that are also names of people: in the name of a person they say nothing. */
  names: string[];
  /** Labels of places and states that are wider than Egypt: a statement that names one says nothing. */
  wide: string[];
  /** Wikidata id and label: Egypt and what the harvest calls Egypt. */
  egypt: string[][];
  /** The properties whose values count, by class. */
  statements: Record<string, string[]>;
  /** The properties for which a value counts that is itself of Egypt by its country (a club, a university). */
  through: string[];
  /** A country counts as one of a list no longer than this. */
  many: number;
  /**
   * States of Egypt that a source gives to the people of another country too: the citizenship says nothing about a person
   * of the `other` one. The United Arab Republic was also Syria, and the source calls a poet of Omdurman a citizen of the
   * Kingdom of Egypt, because the two crowns ruled the Sudan together.
   */
  union: { states: string[]; other: string }[];
  /** The properties that make a person one of Egypt, whose family, teachers and pupils belong here too. */
  root: string[];
  /** The relations between two entities of one class that carry a reason over: family and teacher, whole and part. */
  kin: Record<string, string[]>;
  /** The properties by which a person names an event, and how many people of Egypt an event needs. */
  took_part: { properties: string[]; people: number };
  /** Offices whose holders were sovereigns of Egypt in some years: id, label, years, reason. */
  offices: { wikidata: string; label: string; years: [number, number][]; why: string }[];
  /** Wikidata id, label, reason: kept against the rule. */
  keep: string[][];
  /** Wikidata id, label, reason: left out against the rule. */
  out: string[][];
  /** Id and label at islam.museum, reason: a record that names Egypt by the letter only, and is left out. */
  out_im: string[][];
  /** Wikidata id, label, reason: a record that is not of the first importance. */
  lower: string[][];
  /** Wikidata id, label, reason: a record that is of the first importance against the rule. */
  first: string[][];
};

let file: BelongFile | undefined;
export const belongFile = (): BelongFile => (file ??= JSON.parse(readFileSync(join(ROOT, 'schema', 'belong.json'), 'utf8')) as BelongFile);

const COUNTRY = ['P17', 'P27', 'P495'];
/** A person has citizenships one after the other; a language or a people has countries side by side. */
const LISTED = ['P17', 'P495'];
/** A statement of one of these properties puts the thing itself in Egypt. */
const CENTRAL = ['P17', 'P276', 'P131', 'P495', 'P159', 'P2596'];
const NO_MARKS = new Set<string>();

/**
 * Reads the rule. `entities` is every stored entity, `labelOf` the label and the
 * description of an id that is not stored, `places` the ids of the places and the
 * monuments of Egypt that have a record, `offices` the offices of rule. The result gives the reason of an entity, or undefined.
 */
export function belonging(f: BelongFile, entities: Iterable<WdEntity>, labelOf: (q: string) => { en?: string; den?: string } | undefined,
  places: { has(q: string): boolean }, offices: { has(q: string): boolean }): { why(e: WdEntity, cls: string): string | undefined; central(e: WdEntity, cls: string): boolean; unused(): string[] } {
  const words = new RegExp(`\\b(?:${f.words.join('|')})\\b`, 'iu');
  const wordsNoNames = new RegExp(`\\b(?:${f.words.filter((w) => !f.names.includes(w)).join('|')})\\b`, 'iu');
  const wide = new Set(f.wide.map((x) => x.toLowerCase()));
  const egypt = new Set(f.egypt.map((r) => r[0]!));
  const keep = new Map(f.keep.map((r) => [r[0]!, r]));
  const out = new Map(f.out.map((r) => [r[0]!, r]));
  const lower = new Map(f.lower.map((r) => [r[0]!, r]));
  const firstOnes = new Map(f.first.map((r) => [r[0]!, r]));
  const unions = f.union.map((u) => ({ states: new Set(u.states), other: new RegExp(`\\b(?:${u.other})\\b`, 'iu') }));
  const seen = new Set<string>();

  const wordOf = (e: WdEntity, human: boolean): string | undefined => {
    for (const t of [e.en, ...(e.aen ?? [])]) { const m = t ? (human ? wordsNoNames : words).exec(t) : null; if (m) return m[0]; }
    return e.den ? words.exec(e.den)?.[0] : undefined;
  };
  // What is of Egypt by its country: a club, a university, a film.
  const national = new Set<string>();
  const list: WdEntity[] = [];
  const named = new Map<string, { en?: string; den?: string }>();
  const nameOf = (q: string) => named.get(q) ?? labelOf(q);
  const used = [...new Set(['P31', 'P39', 'P97', 'P569', 'P570', ...COUNTRY, ...CENTRAL, ...Object.values(f.statements).flat(), ...Object.values(f.kin).flat(), ...f.took_part.properties])];
  for (const e of entities) {
    // Only what the rule reads: the stored file is large.
    const c: Record<string, unknown[]> = {};
    for (const p of used) if (e.c[p]) c[p] = e.c[p];
    named.set(e.q, { en: e.en, den: e.den });
    list.push({ q: e.q, en: e.en, den: e.den, aen: e.aen, sl: {}, nsl: 0, c });
  }
  const target = (p: string, q: string): string | undefined => {
    const { en: l, den } = nameOf(q) ?? {};
    if (l && wide.has(l.toLowerCase())) return undefined;
    if (egypt.has(q) || places.has(q) || offices.has(q) || (l && words.test(l)) || (den && words.test(den))) return l ?? q;
    return f.through.includes(p) && national.has(q) ? l ?? q : undefined;
  };
  const sovereign = (e: WdEntity): string | undefined => {
    if (!f.offices.length) return undefined;
    const life = [dateFromWikidata(first<WdTime>(e, 'P569'))?.y, dateFromWikidata(first<WdTime>(e, 'P570'))?.y];
    for (const st of officeStatements(e, NO_MARKS)) {
      const o = f.offices.find((x) => x.wikidata === st.office);
      const from = st.from ?? st.at ?? life[0];
      const to = st.to ?? st.at ?? life[1];
      if (o && from !== undefined && to !== undefined && o.years.some(([a, b]) => from <= b && to >= a)) return `${o.label}: ${o.why}`;
    }
    return undefined;
  };
  const classOf = (e: WdEntity): string => (ids(e, 'P31').includes('Q5') ? 'person' : 'event');
  /** The countries of a person without the states of a union, when the person is of its other part. */
  const countries = (e: WdEntity, p: string): string[] => {
    const all = ids(e, p);
    if (LISTED.includes(p) && all.length > f.many) return [];
    if (!['P27', 'P19', 'P20'].includes(p)) return all;
    let left = all;
    for (const u of unions) {
      if (!all.some((q) => u.states.has(q))) continue;
      if (u.other.test(e.den ?? '') || ids(e, 'P27').some((q) => u.other.test(nameOf(q)?.en ?? ''))) left = left.filter((q) => !u.states.has(q));
    }
    return left;
  };
  for (const e of list) if (COUNTRY.some((p) => countries(e, p).some((q) => egypt.has(q)))) national.add(e.q);
  const own = (e: WdEntity, cls: string): string | undefined => {
    const w = wordOf(e, cls === 'person');
    if (w) return `the word "${w}"`;
    for (const p of f.statements[cls] ?? []) for (const q of COUNTRY.includes(p) || cls === 'person' ? countries(e, p) : ids(e, p)) { const t = target(p, q); if (t) return `${p}: ${t}`; }
    return cls === 'person' ? sovereign(e) : undefined;
  };
  // One step from an entity that has its own reason, in both directions of the statement.
  const relations = [...new Set(Object.entries(f.kin).filter(([cls]) => cls !== 'person').flatMap(([, ps]) => ps))];
  const strong = new Map<string, string>();
  for (const e of list) if (own(e, classOf(e))) strong.set(e.q, e.en ?? e.q);
  // Family and teachers carry a reason over only from a person who is of Egypt by name, birth, death, home, state or office.
  // A Syrian linguist who once studied in Cairo does not bring his own pupils of Aleppo into the museum.
  const rooted = new Set<string>();
  for (const e of list) {
    if (classOf(e) !== 'person' || !strong.has(e.q)) continue;
    if (wordOf(e, true) || f.root.some((p) => (COUNTRY.includes(p) ? countries(e, p) : ids(e, p)).some((q) => target(p, q)))) rooted.add(e.q);
  }
  const gives = (q: string, person: boolean): boolean => strong.has(q) && (!person || rooted.has(q));
  const near = new Map<string, string>();
  for (const e of list) {
    const person = classOf(e) === 'person';
    for (const p of (person ? f.kin.person ?? [] : relations)) {
      for (const q of ids(e, p)) {
        if (gives(e.q, person) && !near.has(q)) near.set(q, `${p} of ${strong.get(e.q)}`);
        const l = nameOf(q)?.en;
        if (gives(q, person) && !near.has(e.q) && !(l && wide.has(l.toLowerCase()))) near.set(e.q, `${p}: ${strong.get(q)}`);
      }
    }
  }
  // An event in which several people of Egypt took part (the conference of Bandung).
  const people = new Map<string, string[]>();
  for (const e of list) {
    if (!strong.has(e.q) || classOf(e) !== 'person') continue;
    for (const q of new Set(f.took_part.properties.flatMap((p) => ids(e, p)))) people.set(q, [...(people.get(q) ?? []), strong.get(e.q)!]);
  }
  const partOf = (e: WdEntity): string | undefined => {
    const who = people.get(e.q) ?? [];
    return who.length >= f.took_part.people ? `took part: ${who.slice(0, 3).join(', ')}` : undefined;
  };
  const row = (table: Map<string, string[]>, e: WdEntity, what: string): string[] | undefined => {
    const r = table.get(e.q);
    if (r && r[1] !== e.en) throw new Error(`schema/belong.json (${what}) expects the label "${r[1]}" for ${e.q}; the stored file has "${e.en}"`);
    if (r) seen.add(e.q);
    return r;
  };
  return {
    why(e, cls) {
      if (!f.statements[cls]) throw new Error(`schema/belong.json has no properties for the class ${cls}`);
      if (row(out, e, 'out')) return undefined;
      const reason = own(e, cls) ?? near.get(e.q) ?? (cls === 'event' ? partOf(e) : undefined);
      const kept = row(keep, e, 'keep');
      if (kept && reason) throw new Error(`schema/belong.json (keep): ${e.q} "${e.en}" has a reason by the rule now (${reason}); take the row out`);
      return kept?.[2] ?? reason;
    },
    // Of the first importance is a record whose own name or description names Egypt, or that Wikidata puts in Egypt.
    central(e, cls) {
      if (row(lower, e, 'lower')) return false;
      if (row(firstOnes, e, 'first')) return true;
      return Boolean(wordOf(e, cls === 'person') || CENTRAL.some((p) => (LISTED.includes(p) ? countries(e, p) : ids(e, p)).some((q) => target(p, q))));
    },
    unused: () => [...keep.keys(), ...out.keys(), ...lower.keys(), ...firstOnes.keys()].filter((q) => !seen.has(q)),
  };
}

/** The Wikidata ids of the places and the monuments of Egypt that have a record: all shards but those of the world outside. */
export function egyptianPlaces(): Set<string> {
  const out = new Set<string>();
  for (const cls of ['place', 'monument']) {
    const dir = join(DATA, cls);
    for (const f of existsSync(dir) ? readdirSync(dir) : []) {
      // Places abroad have shards of their own, and islam.museum describes buildings of many countries.
      if (!f.endsWith('.jsonl') || /^(?:world|im)-/.test(f)) continue;
      for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/"ext":\{[^}]*"wikidata":"(Q\d+)"/g)) out.add(m[1]!);
    }
  }
  return out;
}
