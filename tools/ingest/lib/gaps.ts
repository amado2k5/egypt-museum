// The well-known subjects of Egypt (schema/gaps.json): each is a record of the museum, or a written reason says why it is not.
//
// An entity whose type is in no table was left out without a word, and in this way the museum had no Egyptian pound, no
// khopesh and no Seshat. Two things stop that now. The ingest stops when the stored copy holds a subject of Egypt that many
// languages write about, with no class and no reason. The check `gaps` (tools/check/gaps.ts) fails when a subject of the list
// has lost its record. Decision D266 (docs/engineering/decisions.md).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';
import { ids, type WdEntity } from './wd.ts';

export type Gaps = {
  about: string;
  /** The Wikidata id, the name, and the record. A fourth field says why the record does not carry the Wikidata id. */
  subjects: string[][];
  /** The Wikidata id, the name, and the reason why the museum has no record of it. */
  left: string[][];
};
export const gapsFile = (): Gaps => JSON.parse(readFileSync(join(ROOT, 'schema', 'gaps.json'), 'utf8'));

/** Articles in this many languages, or more: many people know the subject. */
export const WELL_KNOWN = 20;
/** Egypt, ancient Egypt, the Ptolemaic Kingdom. */
const EGYPT = new Set(['Q79', 'Q11768', 'Q2320005']);
/** The country, the country of origin, the culture, the seat: what the source says of a subject of Egypt. */
const TIES = ['P17', 'P495', 'P2596', 'P159'];
export const isWellKnown = (e: WdEntity): boolean => e.nsl >= WELL_KNOWN && TIES.some((p) => ids(e, p).some((q) => EGYPT.has(q)));

/** The well-known subjects that no table gives a class, and that the list does not know. */
export function gapReader(gaps: Pick<Gaps, 'left'>): { meet: (e: WdEntity) => void; unknown: () => string[] } {
  const left = new Set(gaps.left.map((r) => r[0]!));
  const news: string[] = [];
  return {
    meet: (e) => { if (isWellKnown(e) && !left.has(e.q)) news.push(`${e.q} ${e.en ?? ''} (${e.nsl} languages): ${e.den ?? ''}`); },
    unknown: () => news,
  };
}

/** What a record of today is to a Wikidata id: the id that it carries, or the ids that a table joins to it. */
export type RecordKeys = { ids: Set<string>; byWikidata: Map<string, string>; joined: Map<string, string> };

/** The problems of the list. Pure, for the test. */
export function gapProblems(gaps: Gaps, recs: RecordKeys): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of [...gaps.subjects, ...gaps.left]) {
    const [q, name] = r;
    if (!/^Q\d+$/.test(q ?? '') || !name?.trim()) out.push(`${r.join(' | ')}: a row has a Wikidata id and a name`);
    if (seen.has(q!)) out.push(`${q} ${name}: two rows`);
    seen.add(q!);
  }
  for (const [q, name, id, why] of gaps.subjects) {
    if (!recs.ids.has(id ?? '')) { out.push(`${q} ${name}: there is no record ${id}. A well-known subject keeps its record; when it must go, write the reason in "left"`); continue; }
    if (recs.byWikidata.get(q!) !== id && recs.joined.get(q!) !== id && !why?.trim()) out.push(`${q} ${name}: the record ${id} does not carry this Wikidata id, and no table joins the two`);
  }
  for (const [q, name, why] of gaps.left) {
    if ((why ?? '').trim().length < 12) out.push(`${q} ${name}: no reason`);
    const id = recs.byWikidata.get(q!) ?? recs.joined.get(q!);
    if (id) out.push(`${q} ${name}: the list says that it is left out, and ${id} is its record`);
  }
  return out;
}
