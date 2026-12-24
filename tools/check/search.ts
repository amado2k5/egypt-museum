// The names index of the built site: every record is found by every one of its names, with the same code that
// the search page runs. A name that only a very common word files ("Muhammad") is found among the best-known.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { namesOf } from '../../site/lib/search.ts';
import type { R } from '../../site/lib/store.ts';
import { lookup, type Index, type IndexFile } from '../../site/scripts/search-keys.js';
import { ROOT, type Check, type Problem } from './lib.ts';

const DIST = join(ROOT, 'dist');
/** A record must be among this many first results for its own name. */
const WITHIN = 200;

export async function searchProblems(): Promise<Problem[]> {
  const indexFile = join(DIST, 'search', 'index.json');
  if (!existsSync(indexFile)) return [{ file: 'dist/search/index.json', message: 'the site is not built: run `npm run build` first' }];
  const index = JSON.parse(readFileSync(indexFile, 'utf8')) as Index;
  const files = new Map<string, IndexFile | null>();
  const load = (url: string): IndexFile | null => {
    if (!files.has(url)) {
      const f = join(DIST, url);
      files.set(url, existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as IndexFile : null);
    }
    return files.get(url)!;
  };
  const classes = JSON.parse(readFileSync(join(ROOT, 'schema', 'classes.json'), 'utf8')).classes as Record<string, { page: boolean }>;
  const problems: Problem[] = [];
  let records = 0;
  let names = 0;
  const asked = new Map<string, { short: boolean; at: Map<string, number> }>();
  for (const cls of readdirSync(join(ROOT, 'data')).sort()) {
    if (classes[cls]?.page === false) continue;
    for (const shard of readdirSync(join(ROOT, 'data', cls)).filter((f) => f.endsWith('.jsonl')).sort()) {
      const file = `data/${cls}/${shard}`;
      const lines = readFileSync(join(ROOT, file), 'utf8').split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (!lines[i]) continue;
        const r = JSON.parse(lines[i]) as R;
        records++;
        const url = `/${r.id}/`;
        for (const name of namesOf(r)) {
          names++;
          // Many villages share a name: one lookup answers for all of them.
          let found = asked.get(name);
          if (!found) {
            const res = await lookup(name, index, load, { loose: false });
            found = { short: Boolean(res.short), at: new Map(res.hits.map((h, n) => [h.url, n])) };
            asked.set(name, found);
          }
          if (found.short) continue;
          const at = found.at.get(url) ?? -1;
          if (at < 0) problems.push({ file, line: i + 1, message: `${r.id} is not found by its name "${name}"` });
          else if (at >= WITHIN) problems.push({ file, line: i + 1, message: `${r.id} is result ${at + 1} for its own name "${name}"` });
        }
      }
    }
  }
  if (records !== index.records || names !== index.names) {
    problems.push({ file: 'dist/search/index.json', message: `the index was built from ${index.records} records and ${index.names} names; the data has ${records} and ${names}: build again` });
  }
  return problems;
}

export const searchCheck: Check = { name: 'search', about: 'every record is found by each of its names, in English, in Arabic and in the other spellings', run: searchProblems };
