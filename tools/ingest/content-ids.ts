// Puts the present id in the place of a former id in the files that name records by hand: the texts of content/, and
// the lists of schema/ and site/config/. Run it after an ingest or a merge that joined or renamed records. The site sends an old
// address on, but a text must name the record itself: the build stops at a story that names a record that is not there.
// The account of a record (content/en/<class>/<slug>.md with its .cites.json) takes the present slug as its name. Where the
// present record has an account already, nothing is written over it: the tool names both files and ends with an error.
//
//   node tools/ingest/content-ids.ts [--dry-run]
import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadFormer } from '../check/addresses.ts';
import { allRecords } from './lib/jsonl.ts';
import { ROOT } from './lib/paths.ts';

/** The files that keep former ids on purpose, because they say where they lead. */
const KEEP = new Set(['schema/former.json', 'schema/record-fixes.json']);

/** The text with every former id replaced, and the pairs that were found. An id stands alone: no letter, digit or hyphen beside it. */
export function withPresentIds(text: string, heir: Map<string, string>): { text: string; found: [string, string][] } {
  const found: [string, string][] = [];
  const out = text.replace(/(?<![\w/-])\/?([a-z]+\/[a-z0-9][a-z0-9-]*)(?![\w-])/g, (all, id: string) => {
    const to = heir.get(id);
    if (!to) return all;
    found.push([id, to]);
    return all.replace(id, to);
  });
  return { text: out, found };
}

/** The name that the file of an account must have, or undefined when it is right (or the file is no account). */
export function presentAccount(file: string, heir: Map<string, string>): string | undefined {
  const m = /^(content\/[a-z]+)\/([a-z]+\/[a-z0-9-]+)(\.md|\.cites\.json)$/.exec(file);
  const to = m && heir.get(m[2]!);
  return to ? `${m![1]}/${to}${m![3]}` : undefined;
}

if (import.meta.main) {
  const dry = process.argv.includes('--dry-run');
  const heir = new Map<string, string>();
  const ids = new Set<string>();
  for (const r of allRecords()) { ids.add(r.id); for (const a of r.aliases ?? []) heir.set(a, r.id); }
  for (const [from, to] of Object.entries(loadFormer().former)) if (!heir.has(from)) heir.set(from, heir.get(to) ?? to);
  for (const [from, to] of heir) if (ids.has(from) || !ids.has(to)) heir.delete(from);
  let files = 0;
  let n = 0;
  const renames: [string, string][] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(join(ROOT, dir)).sort()) {
      const rel = `${dir}/${name}`;
      if (statSync(join(ROOT, rel)).isDirectory()) { walk(rel); continue; }
      if (!/\.(?:md|json|ya?ml)$/.test(name) || KEEP.has(rel)) continue;
      const name2 = presentAccount(rel, heir);
      if (name2) renames.push([rel, name2]);
      const old = readFileSync(join(ROOT, rel), 'utf8');
      const { text, found } = withPresentIds(old, heir);
      if (!found.length) continue;
      files++;
      n += found.length;
      for (const [from, to] of new Map(found.map((x) => [x.join('>'), x])).values()) console.log(`${rel}: ${from} -> ${to}`);
      if (!dry) writeFileSync(join(ROOT, rel), text);
    }
  };
  for (const dir of ['content', 'schema', 'site/config']) walk(dir);
  let clash = 0;
  for (const [from, to] of renames) {
    if (existsSync(join(ROOT, to))) { clash++; console.log(`NOT RENAMED: ${from}: ${to} is there already`); continue; }
    console.log(`${from} is now ${to}`);
    if (!dry) renameSync(join(ROOT, from), join(ROOT, to));
  }
  if (clash) process.exitCode = 1;
  console.log(`${renames.length - clash} file(s) of an account renamed, ${clash} not renamed; ${n} former id(s) in ${files} file(s)${dry ? ' (dry run: nothing written)' : ''}`);
}
