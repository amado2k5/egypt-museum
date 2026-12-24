// The names index of the built site: every record is found by every one of its names, with the same code that
// the search page runs. A name that only a very common word files ("Muhammad") is found among the best-known.
// A name that very many objects share ("Amulet") leads to the list of all of them, and the list must hold each
// of them; every object is also found by the number that its museum gave to it, and by the short ways to write it.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nameGroups, namesOf } from '../../site/lib/search.ts';
import { museumNumber } from '../../site/templates/parts.ts';
import type { R } from '../../site/lib/store.ts';
import { cut, lookup, MIN, norm, type Index, type IndexFile } from '../../site/scripts/search-keys.js';
import { ROOT, type Check, type Problem } from './lib.ts';

const DIST = join(ROOT, 'dist');
/** A record must be among this many first results for its own name. */
const WITHIN = 200;
/** The entry of a shared name must be among this many first results for that name. */
const GROUP_WITHIN = 10;

/** The addresses of the records on the pages of one list of the built site. */
function listed(base: string): Set<string> {
  const out = new Set<string>();
  for (let p = 1; ; p++) {
    const f = join(DIST, base, p === 1 ? '' : String(p), 'index.html');
    if (!existsSync(f)) break;
    for (const m of readFileSync(f, 'utf8').matchAll(/<li class="card">(?:<img[^>]*>)?<a href="([^"]+)"/g)) out.add(m[1]);
  }
  return out;
}

/**
 * The short ways in which a visitor writes the number of an object: "9.182.7" for "09.182.7a–c", "6043" for
 * "E6043", "A466351" for "A466351-0". The number itself is not among them.
 */
export function typedForms(number: string): string[] {
  const end = number.replace(/(?<=\d)-0$/, '').replace(/(?<=\d)\s?[a-z](?:\s?[-–,]\s?[a-z])*$/i, '');
  const zeros = end.replace(/(?<![\p{L}\d])0+(?=\d)/gu, '');
  const letters = zeros.replace(/^[A-Za-z]{1,3}[.\s]?(?=\d)/, '');
  return [...new Set([zeros, letters])].filter((f) => f !== number);
}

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
  // The names that very many objects share, found with the code of the build.
  const objects: R[] = [];
  const objectDir = join(ROOT, 'data', 'object');
  if (existsSync(objectDir)) {
    for (const shard of readdirSync(objectDir).filter((f) => f.endsWith('.jsonl')).sort()) {
      for (const line of readFileSync(join(objectDir, shard), 'utf8').split('\n')) if (line) objects.push(JSON.parse(line) as R);
    }
  }
  const groups = nameGroups(objects);
  const lists = new Map<string, Set<string>>();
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
        const number = museumNumber(r);
        for (const name of namesOf(r)) {
          names++;
          const group = cls === 'object' && name !== number ? groups.get(cut(name).sq) : undefined;
          if (group) {
            // The name leads to the list of the group, and the list holds this object.
            let found = asked.get(name);
            if (!found) {
              const res = await lookup(name, index, load, { loose: false });
              found = { short: Boolean(res.short), at: new Map(res.hits.map((h, n) => [h.url, n])) };
              asked.set(name, found);
            }
            const at = found.at.get(group.url) ?? -1;
            if (at < 0 || at >= GROUP_WITHIN) problems.push({ file, line: i + 1, message: `the list of the objects named "${group.name}" is ${at < 0 ? 'not found' : `result ${at + 1}`} for the name "${name}" of ${r.id}` });
            let held = lists.get(group.url);
            if (!held) { held = listed(group.url); lists.set(group.url, held); }
            if (!held.has(url)) problems.push({ file, line: i + 1, message: `${r.id} is not on the list ${group.url} of its name "${name}"` });
            continue;
          }
          // Many villages share a name: one lookup answers for all of them.
          let found = asked.get(name);
          if (!found) {
            const res = await lookup(name, index, load, { loose: false });
            found = { short: Boolean(res.short), at: new Map(res.hits.map((h, n) => [h.url, n])) };
            asked.set(name, found);
          }
          if (found.short) {
            // Only a name of one letter or digit is too short to look up.
            if ([...norm(name)].length >= MIN) problems.push({ file, line: i + 1, message: `${r.id} cannot be looked up by its name "${name}"` });
            continue;
          }
          const at = found.at.get(url) ?? -1;
          if (at < 0) problems.push({ file, line: i + 1, message: `${r.id} is not found by its name "${name}"` });
          else if (at >= WITHIN) problems.push({ file, line: i + 1, message: `${r.id} is result ${at + 1} for its own name "${name}"` });
          if (name !== number) continue;
          for (const form of typedForms(name)) {
            const res = await lookup(form, index, load, { loose: false });
            if (res.short) continue;
            const n = res.hits.findIndex((h) => h.url === url);
            if (n < 0 || n >= WITHIN) problems.push({ file, line: i + 1, message: `${r.id} is ${n < 0 ? 'not found' : `result ${n + 1}`} for "${form}", a short way to write its number "${name}"` });
          }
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
