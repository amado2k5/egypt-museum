// The repairs of single records (schema/record-fixes.json), each with its evidence.
//
// A fault that many records share is repaired by a rule in the ingest tools. What is left is a statement of the
// stored Wikidata that a source of the museum shows to be wrong, a label that takes a side in a dispute of today, two
// records of two sources that are one thing, and a date that only a book gives. Every row names its entity and the
// label that the stored file has. A row that finds nothing stops the run: a repair that no longer applies must be
// looked at, and not carried along (lesson `identifiers-from-tools`).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';
import type { DateV, Src } from './types.ts';

export type FixFile = {
  about: string;
  /** Wikidata id, label, property or 'desc', value in the stored file, evidence. */
  leftOut: string[][];
  /** Wikidata id, label of the source, label of the record, reason. */
  labels: string[][];
  /** Wikidata id, label of the source, the words that a statement with this value prints, reason. */
  words: string[][];
  /** Wikidata id, label, description of the source, description of the record, evidence. */
  descs: string[][];
  /** Dates that the stored Wikidata does not have, or has wrong (then `leftOut` names the wrong one), from a book; or the right date for a record of islam.museum (`im`), or `null` where that record has the date of a namesake. */
  dates: { wikidata?: string; im?: string; label: string; start?: DateV | null; end?: DateV | null; src: Src; says: string }[];
  /** Relations that the stored Wikidata does not have, from a page of a book. `target` is a Wikidata id or a record. */
  rels: { wikidata: string; label: string; pred: string; target: string; targetLabel: string; alone?: boolean; src: Src; says: string }[];
  /** Names that the stored Wikidata does not have, from a page of a book or from another language of Wikidata: the owner of a numbered tomb. */
  names: { wikidata: string; label: string; name: string; src: Src; says: string }[];
  /** Another year (or, with `day`, another day of the same year) for a date of a record of islam.museum (`im`) or of Wikidata: it stands in the note of the date. */
  notes: { im?: string; wikidata?: string; label: string; at: 'start' | 'end'; year: number; day?: string; note: string; src: Src; says: string }[];
  /** Id at islam.museum (or "*" for every record), words of the text there, words here, reason, and a source that goes with the words. */
  texts: string[][];
  /** Id at islam.museum, label there, Wikidata id, label there, evidence. */
  wikidataOf: string[][];
  /** Id at islam.museum, label there, id at islam.museum of the record that stays, evidence: two records there for one thing. */
  imSame: string[][];
  /** Id at islam.museum, Wikidata id, label there, evidence: one person, though the years of life of the two differ widely. */
  onePerson: string[][];
  /** Wikidata id, label, Pleiades id, title there, evidence. */
  pleiadesOf: string[][];
  /** Former id, id today. */
  former: string[][];
};

let file: FixFile | undefined;
export function fixesFile(): FixFile {
  return file ??= JSON.parse(readFileSync(join(ROOT, 'schema', 'record-fixes.json'), 'utf8')) as FixFile;
}

type Entity = { ar?: string; aar?: string[]; aen?: string[]; q: string; en?: string; den?: string; dar?: string; c: Record<string, unknown[]> };

const plain = (item: unknown): unknown => {
  const v = item && typeof item === 'object' && !Array.isArray(item) && 'v' in item ? (item as { v: unknown }).v : item;
  if (Array.isArray(v)) return v.join(',');
  return v && typeof v === 'object' && 't' in v ? (v as { t: string }).t : v;
};
const count = (text: string, re: RegExp): number => (text.match(re) ?? []).length;

/** True for a description that is written in Arabic letters: the English field of the source sometimes holds one. */
export const isArabicText = (text: string): boolean => count(text, /\p{Script=Arabic}/gu) > count(text, /\p{Script=Latin}/gu);

/**
 * The first sentence of the other record's description, when it says more than the one that the record has: none at all, or
 * a few words with no name of its own ("Temple", "Archaeological site in Egypt"). "An ancient place, cited: BAtlas …" says nothing.
 */
export function betterLine(own: string | undefined, other: string | undefined): string | undefined {
  if (!other || /^An ancient place, cited/.test(other)) return undefined;
  const line = other.replace(/\bpharoah/g, 'pharaoh').split(/(?<=[\p{L}\d]\.)\s+(?=\p{Lu})/u)[0]!.trim();
  return (own ?? '').split(/\s+/).filter(Boolean).length <= 5 && line.split(/\s+/).length > 5 ? line : undefined;
}

/** A description that says only what kind of thing it is and on which continent: "building in Africa". */
export const SAYS_ONLY_A_CONTINENT = /^[\p{L} -]{2,40} in (?:north |northern |north-?east(?:ern)? )?africa$/iu;

/**
 * The statements that no tool reads. `apply` changes an entity as it is read; `done` stops the run when a row found
 * nothing. The label of the row must be the label of the stored file.
 */
export function leftOutReader(rows: string[][] = fixesFile().leftOut) {
  const byQ = new Map<string, string[][]>();
  for (const r of rows) byQ.set(r[0]!, [...(byQ.get(r[0]!) ?? []), r]);
  const used = new Set<string[]>();
  return {
    apply(e: Entity): void {
      for (const row of byQ.get(e.q) ?? []) {
        const [q, label, prop, value] = row as [string, string, string, string];
        if (e.en !== label) throw new Error(`schema/record-fixes.json (leftOut) expects the label "${label}" for ${q}; the stored file has "${e.en}"`);
        if (prop === 'desc') {
          if (e.den !== value) continue;
          delete e.den;
        } else if (prop === 'name') {
          // A name of somebody else among the names of the entity.
          const all = () => [e.ar, ...(e.aar ?? []), ...(e.aen ?? [])].filter((x) => x !== undefined).length;
          const before = all();
          if (e.ar === value) delete e.ar;
          if (e.aar) e.aar = e.aar.filter((x) => x !== value);
          if (e.aen) e.aen = e.aen.filter((x) => x !== value);
          if (all() === before) continue;
        } else {
          const all = e.c[prop] ?? [];
          const rest = all.filter((x) => plain(x) !== value);
          if (rest.length === all.length) continue;
          if (rest.length) e.c[prop] = rest; else delete e.c[prop];
        }
        used.add(row);
      }
    },
    done(): void {
      for (const row of rows) if (!used.has(row)) throw new Error(`schema/record-fixes.json (leftOut): ${row[0]} "${row[1]}" has no ${row[2]} with the value "${row[3]}" in the stored file`);
    },
  };
}

/**
 * The words of islam.museum that this museum does not say in its own voice (`texts`). `apply` changes the English
 * label, the English summary and the state of a building today; `done` stops the run when a row found nothing.
 */
export function textReader(rows: string[][] = fixesFile().texts) {
  const used = new Map<string[], string[]>();
  return {
    apply(id: string, text: string): string {
      for (const row of rows) {
        const [who, from, to] = row as [string, string, string];
        if ((who !== '*' && who !== id) || !text.includes(from)) continue;
        text = text.split(from).join(to);
        used.set(row, [...new Set([...(used.get(row) ?? []), id])]);
      }
      return text;
    },
    done(): Map<string[], string[]> {
      for (const row of rows) if (!used.has(row)) throw new Error(`schema/record-fixes.json (texts): no text of ${row[0] === '*' ? 'islam.museum' : row[0]} has the words "${row[1]}"`);
      return used;
    },
  };
}

/** The ids that a join took away, and the id that each leads to. */
export function formerTable(rows: string[][] = fixesFile().former): Map<string, string> {
  const to = new Map<string, string>();
  for (const [was, now] of rows as [string, string][]) {
    if (to.has(was)) throw new Error(`schema/record-fixes.json (former) names ${was} twice`);
    if (was === now) throw new Error(`schema/record-fixes.json (former): ${was} leads to itself`);
    to.set(was, now);
  }
  for (const [was, now] of to) if (to.has(now)) throw new Error(`schema/record-fixes.json (former): ${was} leads to ${now}, and that is a former id too`);
  return to;
}

let former: Map<string, string> | undefined;
export const formerIdsOfFixes = (): Map<string, string> => former ??= formerTable();

/** The aliases of a record with the former ids that lead to it. */
export function withFormer(id: string, aliases: string[] | undefined, table: Map<string, string> = formerIdsOfFixes()): string[] | undefined {
  const more: string[] = [];
  for (const [was, now] of table) if (now === id) more.push(was);
  // An address leads to one page: a row that sends it to another record takes it from this one.
  const kept = aliases?.filter((x) => (table.get(x) ?? id) === id);
  if (!more.length) return kept?.length === aliases?.length ? aliases : kept?.length ? kept : undefined;
  return [...new Set([...(kept ?? []), ...more])].sort();
}
