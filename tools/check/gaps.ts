// The check `gaps`: every well-known subject of schema/gaps.json is a record of the museum, or has a written reason.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gapProblems, gapsFile, type RecordKeys } from '../ingest/lib/gaps.ts';
import { fixesFile } from '../ingest/lib/fixes.ts';
import { typesFile } from '../ingest/lib/leftout.ts';
import { ROOT, type Check } from './lib.ts';

/** The records of today, by their id and by their Wikidata id. */
export function recordKeys(): RecordKeys {
  const keys: RecordKeys = { ids: new Set(), byWikidata: new Map(), joined: new Map() };
  const data = join(ROOT, 'data');
  for (const cls of existsSync(data) ? readdirSync(data).sort() : []) {
    if (cls === 'media' || cls === 'source') continue;
    for (const f of readdirSync(join(data, cls)).sort()) {
      if (!f.endsWith('.jsonl')) continue;
      for (const line of readFileSync(join(data, cls, f), 'utf8').split('\n')) {
        const id = /^\{"id":"([^"]+)"/.exec(line)?.[1];
        if (!id) continue;
        keys.ids.add(id);
        // Few lines are read as a whole: only those that hold a Wikidata id of their own.
        const q = line.includes('"wikidata":"Q') ? (JSON.parse(line) as { ext?: { wikidata?: string } }).ext?.wikidata : undefined;
        if (q && !keys.byWikidata.has(q)) keys.byWikidata.set(q, id);
      }
    }
  }
  // Two entities of one subject, and an entity that a record of another source stands for.
  for (const r of typesFile().same ?? []) keys.joined.set(r[0]!, r[2]!);
  for (const r of fixesFile().wikidataOf) keys.joined.set(r[2]!, r[0]!);
  return keys;
}

export const gapsCheck: Check = {
  name: 'gaps',
  about: 'every well-known subject of the list is a record, or has a written reason (schema/gaps.json)',
  run: () => gapProblems(gapsFile(), recordKeys()).map((message) => ({ file: 'schema/gaps.json', message })),
};
