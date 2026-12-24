// The one line that says what a person from another country has to do with Egypt (schema/ties.json). Without it the page of
// the emperor Carinus, or of a scholar of Mecca who had studied in Cairo, does not say why the museum has it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';
import type { Fact, Rec, Src } from './types.ts';

export type TiesFile = {
  about: string;
  offices: { offices: string[]; years: [number, number]; tie: string; src: Src }[];
  books: { im?: string; wikidata?: string; label: string; tie: string; src: Src; says: string }[];
  im: { im: string; label: string; tie: string; says: string }[];
};

/** The key of the fact; the page prints "In Egypt". */
export const TIE = 'in Egypt';

let file: TiesFile | undefined;
export const tiesFile = (): TiesFile => (file ??= JSON.parse(readFileSync(join(ROOT, 'schema', 'ties.json'), 'utf8')) as TiesFile);

/** The same letters for a comparison: no vowel marks, no marks of direction, one space. */
const plain = (s: string): string => s.replace(/[\u064b-\u0652\u0670\u0640\u200e\u200f\u2066-\u2069]/g, '').replace(/\s+/g, ' ');

/**
 * Adds the lines of a record to its facts, first in the list. `own` is the whole record of islam.museum, for a record that
 * comes from there. Returns the rows that were used; a row that no record uses must stop the ingest (`unusedTies`).
 */
export function addTies(rec: { ext?: Rec['ext']; label: string; facts: Fact[]; rel: Rec['rel']; src: Src[]; start?: Rec['start']; end?: Rec['end'] }, key: { im?: string; wikidata?: string; label: string }, own?: unknown, f: TiesFile = tiesFile()): object[] {
  const used: object[] = [];
  const add: Fact[] = [];
  const say = (tie: string, src?: Src) => {
    if (add.some((x) => x.v === tie)) return;
    const s = src ? (rec.src.findIndex((x) => x.id === src.id && x.loc === src.loc) + 1 || rec.src.push({ ...src })) - 1 : 0;
    add.push({ k: TIE, v: tie, s });
  };
  for (const b of f.books) {
    if ((b.im === undefined || b.im !== key.im) && (b.wikidata === undefined || b.wikidata !== key.wikidata)) continue;
    if (b.label !== key.label) throw new Error(`schema/ties.json expects the label "${b.label}" for ${b.im ?? b.wikidata}; the source has "${key.label}"`);
    used.push(b);
    say(b.tie, b.src);
  }
  for (const r of f.im) {
    if (r.im !== key.im) continue;
    if (r.label !== key.label) throw new Error(`schema/ties.json expects the label "${r.label}" for ${r.im}; islam.museum has "${key.label}"`);
    if (!plain(JSON.stringify(own)).includes(plain(r.says))) throw new Error(`schema/ties.json: the record ${r.im} of islam.museum does not hold the words "${r.says}"`);
    used.push(r);
    say(r.tie);
  }
  for (const o of f.offices) {
    const held = [
      ...(rec.rel ?? []).filter((x) => x[0] === 'held_office' && o.offices.includes(x[1])).map((x) => [x[2]?.from ?? x[2]?.at, x[2]?.to ?? x[2]?.at]),
      ...rec.facts.filter((x) => x.k === 'office' && o.offices.includes(String(x.v))).map((x) => (/^(-?\d+)?\/?(-?\d+)?$/.exec(x.at ?? '') ?? []).slice(1).map((y) => (y ? Number(y) : undefined))),
    ] as [number | undefined, number | undefined][];
    // An office with no year: the last fifteen years of the life. Nobody rules in the cradle.
    if (held.some(([a, b]) => {
      const to = b ?? a ?? rec.end?.y;
      const from = a ?? (to === undefined ? undefined : to - 15);
      return from !== undefined && to !== undefined && from < o.years[1] && to > o.years[0];
    })) say(o.tie, o.src);
  }
  rec.facts.unshift(...add);
  return used;
}
