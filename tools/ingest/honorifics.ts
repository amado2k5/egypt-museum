// The names that take an honorific, read from islam.museum's records (its main branch, read-only).
// No text of this museum holds a typed honorific: the builder adds them (site/lib/honorific.ts). To do that for a
// Companion who has no record in this museum (Uthman ibn Affan in a chapter about the conquest of Egypt), the
// builder needs the names of all Companions. islam.museum owns that list: a person record there has
// `roles: [companion, …]`. This tool copies three fields of each such record (the id, the English label, the
// gender) into derived/names/honorifics.json. Nothing is changed in islam.museum, and nothing is typed by hand.
//
//   IM_REPO=/path/to/islam-museum node tools/ingest/honorifics.ts
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../safety/blocked.ts';
import { ROOT } from './lib/paths.ts';

const IM = process.env.IM_REPO ?? '/Users/ahmedabdelaal/islam-museum';
const REF = 'origin/main'; // the local checkout is stale (lesson islam-museum-read-origin-main)
const git = (...args: string[]) => execFileSync('git', ['-C', IM, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });

/** A YAML scalar as islam.museum's records write one: in double quotes, in single quotes, or plain. */
function scalar(token: string): string {
  const t = token.trim();
  if (t.startsWith('"')) return JSON.parse(t) as string;
  if (t.startsWith("'")) return t.slice(1, -1).replace(/''/g, "'");
  return t.replace(/\s+#.*$/, '');
}
const SCALAR = `("(?:[^"\\\\]|\\\\.)*"|'(?:[^']|'')*'|[^,}\\n]+)`;
/** The English label of a record: `label: { en: "…", ar: "…" }` on one line, or `label:` with a line `  en: …` under it. */
export function enLabel(text: string): string | undefined {
  const flow = /^label: \{(.*)\}\s*$/m.exec(text);
  const m = flow ? new RegExp(`(?:^|,)\\s*en: ${SCALAR}`).exec(flow[1])
    : new RegExp(`^ +en: ${SCALAR}`, 'm').exec(/^label:\s*\n((?: +.*\n)+)/m.exec(text)?.[1] ?? '');
  return m ? scalar(m[1]).replace(/[\u2066-\u2069]/g, '').trim() || undefined : undefined;
}
/** The roles of a person record: `roles: [a, b]` on one line, or `roles:` with lines `  - a` under it. */
export function rolesOf(text: string): string[] {
  const flow = /^roles: \[(.*)\]\s*$/m.exec(text);
  if (flow) return flow[1].split(',').map((x) => scalar(x)).filter(Boolean);
  const block = /^roles:\s*\n((?: *- .*\n)+)/m.exec(text);
  return block ? [...block[1].matchAll(/^ *- (.*)$/gm)].map((x) => scalar(x[1])) : [];
}

type Fields = { label?: string; gender?: string };
const people = new Map<string, Fields>();
// Every record that holds the word, then each file read whole (one git process for all of them).
const files = git('grep', '-l', '-w', 'companion', REF, '--', 'data/person').split('\n').filter(Boolean);
const blobs = execFileSync('git', ['-C', IM, 'cat-file', '--batch'], { input: files.join('\n') + '\n', maxBuffer: 1 << 29 });
let at = 0;
for (const name of files) {
  const nl = blobs.indexOf(10, at);
  const head = blobs.subarray(at, nl).toString('utf8').split(' ');
  if (head[1] !== 'blob') throw new Error(`git cat-file did not find ${name}`);
  const size = Number(head[2]);
  const text = blobs.subarray(nl + 1, nl + 1 + size).toString('utf8');
  at = nl + 1 + size + 1;
  if (!rolesOf(text).includes('companion')) continue;
  const slug = /data\/person\/(.+)\.yaml$/.exec(name)![1];
  people.set(slug, { label: enLabel(text), gender: /^gender: *(\S+)/m.exec(text)?.[1] });
}

let noLabel = 0, blocked = 0;
const companions: [string, 'm' | 'f', string][] = [];
for (const [slug, f] of [...people].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
  if (!f.label) { noLabel++; continue; }
  if (findBlocked(f.label).length) { blocked++; continue; }
  companions.push([f.label, f.gender === 'female' ? 'f' : 'm', `person/${slug}`]);
}

// The prophets other than Muhammad, by the English forms of their names. The sign ﷺ belongs to Muhammad alone, so
// "the Prophet Joseph" must not take it. The list is the English list of islam.museum's interface
// (site/src/lib/markdown.ts, MIT licence, © 2026 islam.museum contributors), read from the file and not typed here.
const source = git('show', `${REF}:site/src/lib/markdown.ts`);
const block = /const OTHER_PROPHETS[\s\S]*?\n {2}en: \[([\s\S]*?)\n {2}\],/.exec(source);
if (!block) throw new Error("The English list of prophets was not found in islam.museum's site/src/lib/markdown.ts");
const prophets = [...block[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
if (prophets.length < 40 || !prophets.includes('Moses') || !prophets.includes('Joseph')) throw new Error(`The list of prophets looks wrong: ${prophets.length} names`);

const out = {
  note: "Made by tools/ingest/honorifics.ts from islam.museum's records. Do not edit by hand.",
  from: 'https://islam.museum',
  commit: git('rev-parse', '--short=11', REF).trim(),
  companions,
  prophets,
};
writeFileSync(join(ROOT, 'derived', 'names', 'honorifics.json'), JSON.stringify(out, null, 0).replace(/\],\[/g, '],\n[') + '\n');
console.log(`${files.length} person records hold the word; ${people.size} have the role; ${companions.length} Companions written (${companions.filter((c) => c[1] === 'f').length} women); ${noLabel} without an English label; ${blocked} left out by the content-safety rule; ${prophets.length} names of prophets`);
