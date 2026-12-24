// The states of the museum are a list made by hand: schema/states.json. Wikidata types a time of the world, the past of a
// war and a family of chieftains as a state, a dynasty or an era too, so a type alone makes no record here.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';
import type { WdEntity } from './wd.ts';

export type StateFile = {
  about: string;
  /** The states that ruled Egypt, in order: record id, Wikidata id (empty for a record from a book), label. */
  line: string[][];
  dynasties: string[][];
  eras: string[][];
  /** Record id, Wikidata id, label, what ties it to Egypt. */
  others: string[][];
  /** Wikidata id, label, reason. */
  out: string[][];
};

let file: StateFile | undefined;
export const stateFile = (): StateFile => (file ??= JSON.parse(readFileSync(join(ROOT, 'schema', 'states.json'), 'utf8')) as StateFile);

/** Reads the list. `joined` are the entities that another table joins to a record. */
export function stateReader(f: StateFile, joined: Set<string>): { has(e: WdEntity): boolean; unknown(): string[] } {
  const listed = new Set([...f.line, ...f.dynasties, ...f.eras, ...f.others].map((r) => r[1]!).filter(Boolean));
  const out = new Map(f.out.map((r) => [r[0]!, r[1]!]));
  const news: string[] = [];
  return {
    has(e) {
      const label = out.get(e.q);
      if (label !== undefined) {
        if (label.toLowerCase() !== (e.en ?? '').toLowerCase()) throw new Error(`schema/states.json (out) expects the label "${label}" for ${e.q}; the stored file has "${e.en}"`);
        return false;
      }
      if (!listed.has(e.q) && !joined.has(e.q)) news.push(`${e.q} "${e.en}"${e.den ? `: ${e.den}` : ''}`);
      return true;
    },
    unknown: () => news,
  };
}
