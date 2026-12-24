// The importance that a person gave to an object by hand: `schema/object-importance.json`.
//
// A tool gives 1 to a highlight of the source museum, 2 to an object with a picture and a place, and 3 to the rest.
// That rule was made for the finds of ancient Egypt. It sees no difference between a potsherd from a monastery and a
// Fatimid ewer of rock crystal whose findspot nobody knows. So the pieces that a hall and a chapter should show
// first are named here, each with one line of reason. The list wins over the rule.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';

export const IMPORTANCE_FILE = 'schema/object-importance.json';
export type Chosen = { id: string; imp: 1 | 2 | 3; why: string };

/** What is wrong with the entries, in words. */
export function importanceProblems(list: Chosen[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const e of list) {
    if (!/^object\/[a-z0-9-]+$/.test(e.id ?? '')) out.push(`"${e.id}" is not the id of an object`);
    if (seen.has(e.id)) out.push(`${e.id} is there twice`);
    seen.add(e.id);
    if (![1, 2, 3].includes(e.imp)) out.push(`${e.id}: "imp" must be 1, 2 or 3`);
    if (typeof e.why !== 'string' || e.why.trim() === '' || e.why !== e.why.trim()) out.push(`${e.id}: "why" must give the reason`);
  }
  return out;
}

/** The rule for an object that nobody has named by hand. */
export function importanceByRule(o: { highlight?: boolean; picture: boolean; spot: boolean; minor?: boolean }): 1 | 2 | 3 {
  if (o.highlight) return 1;
  return o.picture && o.spot && !o.minor ? 2 : 3;
}

export class Importance {
  private map: Map<string, Chosen>;
  private met = new Set<string>();

  constructor(list: Chosen[]) {
    const wrong = importanceProblems(list);
    if (wrong.length) throw new Error(`${IMPORTANCE_FILE}:\n  ${wrong.join('\n  ')}`);
    this.map = new Map(list.map((e) => [e.id, e]));
  }

  static load(): Importance {
    const file = join(ROOT, IMPORTANCE_FILE);
    return new Importance(existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { objects: Chosen[] }).objects : []);
  }

  /** The importance by hand, or nothing. */
  of(id: string): 1 | 2 | 3 | undefined {
    const e = this.map.get(id);
    if (e) this.met.add(id);
    return e?.imp;
  }

  /** The entries of one source (`object/<source>-…`) that no object has asked for. */
  unused(source: string): string[] {
    return [...this.map.keys()].filter((id) => id.startsWith(`object/${source}-`) && !this.met.has(id));
  }
}
